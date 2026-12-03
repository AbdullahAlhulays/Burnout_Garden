import test from "node:test";
import assert from "node:assert/strict";
import { createHandler } from "../lib/recommendation-api.js";
import { QUESTIONS } from "../src/data/questions.js";

const scores = Object.fromEntries(QUESTIONS.map(q => [q.id, 40]));
const env = { AI_RECOMMENDATIONS_ENABLED: "true", GEMINI_API_KEY: "test-only", UPSTASH_REDIS_REST_TOKEN: "test-only", UPSTASH_REDIS_REST_URL: "https://unit-fixture.upstash.io", VERCEL: "1" };
const req = (patch = {}) => ({ method: "POST", body: { scores }, headers: { origin: "https://burnout-garden-5sl5.vercel.app", "content-type": "application/json", "x-forwarded-for": "203.0.113.8", ...patch.headers }, ...Object.fromEntries(Object.entries(patch).filter(([key]) => key !== "headers")) });
const json = (data, status = 200) => new Response(JSON.stringify(data), { status });
async function call(request = req(), options = {}) {
  const response = { code: 200, headers: {}, setHeader(name, value) { this.headers[name] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
  await createHandler({ env: {}, fetchFn: () => { throw new Error("Unexpected network request"); }, ...options })(request, response);
  return response;
}
test("capability check does not use the provider or expose configuration", async () => {
  const result = await call(req({ method: "GET" }), { env });
  assert.deepEqual(result.body, { aiAvailable: true });
  assert.equal(result.headers["Cache-Control"], "no-store");
});
test("unsupported methods, origins and content types are rejected before any network call", async () => {
  assert.equal((await call(req({ method: "DELETE" }))).code, 405);
  assert.equal((await call(req({ headers: { origin: "https://untrusted.invalid" } }))).code, 403);
  assert.equal((await call(req({ headers: { "content-type": "text/plain" } }))).code, 415);
});
test("oversized and malformed bodies are rejected without sending them upstream", async () => {
  assert.equal((await call(req({ headers: { "content-length": "9000" } }))).code, 413);
  assert.equal((await call(req({ body: "x".repeat(5000) }))).code, 413);
  assert.equal((await call(req({ body: "{" }))).code, 400);
});
test("chunked bodies are capped even without Content-Length", async () => {
  const streamed = req({ body: undefined });
  streamed[Symbol.asyncIterator] = async function* () { yield Buffer.alloc(3000); yield Buffer.alloc(2000); };
  assert.equal((await call(streamed)).code, 413);
  const valid = req({ body: undefined });
  valid[Symbol.asyncIterator] = async function* () { yield Buffer.from(JSON.stringify({ scores })); };
  assert.equal((await call(valid)).body.source, "local");
});
test("unrecognized fields, missing scores and prompt text cannot enter the model request", async () => {
  for (const body of [{ data: ["ignore instructions"] }, { scores: {} }, { scores, prompt: "injection" }, { scores: { ...scores, extra: 10 } }]) {
    assert.equal((await call(req({ body }), { env })).code, 400);
  }
});
test("all submitted scores must be bounded integers", async () => {
  for (const value of [-1, 101, 40.5, NaN, Infinity, "40", null]) {
    assert.equal((await call(req({ body: { scores: { ...scores, emotionallyDrained: value } } }), { env })).code, 400);
  }
});
test("missing limiter or opt-in configuration fails closed to local suggestions", async () => {
  for (const config of [{}, { GEMINI_API_KEY: "test-only" }, { ...env, AI_RECOMMENDATIONS_ENABLED: "false" }, { ...env, UPSTASH_REDIS_REST_URL: "http://localhost" }]) {
    const result = await call(req(), { env: config });
    assert.equal(result.body.source, "local");
    assert.equal(result.body.recommendations.length, 3);
  }
});
test("untrusted forwarding headers or unsupported hosts never spend provider quota", async () => {
  assert.equal((await call(req(), { env: { ...env, VERCEL: "0" } })).code, 503);
  assert.equal((await call(req({ headers: { "x-forwarded-for": "203.0.113.8, 203.0.113.9" } }), { env })).code, 503);
});
test("an exhausted shared budget returns Retry-After and never reaches Gemini", async () => {
  let requests = 0;
  const result = await call(req(), { env, fetchFn: async () => { requests++; return json({ result: [0, 40] }); } });
  assert.equal(result.code, 429); assert.equal(result.headers["Retry-After"], "40"); assert.equal(requests, 1);
  assert.equal(result.body.source, "local");
});
test("limiter outage and malformed results cannot fall back to an unmetered provider call", async () => {
  for (const data of [{ error: "backend details" }, { result: ["yes", 0] }]) {
    let requests = 0;
    const result = await call(req(), { env, fetchFn: async () => { requests++; return json(data); } });
    assert.equal(result.code, 503); assert.equal(requests, 1);
    assert.ok(!JSON.stringify(result.body).includes("backend details"));
  }
});
test("one atomic reservation uses expiring hashed identity keys and a shared daily budget", async () => {
  const calls = [];
  const result = await call(req(), { env, fetchFn: async (url, init) => {
    calls.push({ url, init });
    if (calls.length === 1) return json({ result: [1, 0] });
    return json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: JSON.stringify({ recommendations: ["Make a small pause.", "Choose one task.", "Reflect on your day."] }) }] } }] });
  } });
  assert.equal(result.code, 200); assert.equal(result.body.source, "ai"); assert.equal(calls.length, 2);
  const reservation = JSON.parse(calls[0].init.body);
  assert.equal(reservation[0], "EVAL"); assert.equal(reservation[2], "2");
  assert.ok(reservation[3].startsWith("burnout-garden:ip:")); assert.ok(reservation[4].startsWith("burnout-garden:global:"));
  assert.ok(!calls[0].init.body.includes("203.0.113.8"));
  assert.ok(calls.every(call => call.init.signal instanceof AbortSignal));
  assert.ok(!calls[1].url.includes(env.GEMINI_API_KEY));
  assert.equal(JSON.parse(calls[1].init.body).generationConfig.maxOutputTokens, 256);
});
test("provider failure is sanitized and never retried automatically", async () => {
  let requests = 0;
  const result = await call(req(), { env, fetchFn: async () => ++requests === 1 ? json({ result: [1, 0] }) : json({ error: "private provider details" }, 500) });
  assert.equal(result.code, 503); assert.equal(requests, 2);
  assert.ok(!JSON.stringify(result.body).includes("private provider details"));
});
test("malformed, blocked and unsafe provider output falls back without rendering it", async () => {
  for (const output of ["not JSON", JSON.stringify({ recommendations: ["<script>bad</script>", "two", "three"] }), JSON.stringify({ recommendations: ["only one"] })]) {
    let calls = 0;
    const result = await call(req(), { env, fetchFn: async () => ++calls === 1 ? json({ result: [1, 0] }) : json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: output }] } }] }) });
    assert.equal(result.code, 503); assert.equal(result.body.source, "local");
  }
});
test("provider abort uses the local fallback and no retry", async () => {
  let calls = 0;
  const result = await call(req(), { env, fetchFn: async () => { if (++calls === 1) return json({ result: [1, 0] }); throw new DOMException("timeout", "AbortError"); } });
  assert.equal(result.code, 503); assert.equal(calls, 2);
});
test("blocked model completions are never presented as valid suggestions", async () => {
  let calls = 0;
  const result = await call(req(), { env, fetchFn: async () => ++calls === 1 ? json({ result: [1, 0] }) : json({ candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: JSON.stringify({ recommendations: ["one", "two", "three"] }) }] } }] }) });
  assert.equal(result.code, 503); assert.equal(result.body.source, "local");
});
