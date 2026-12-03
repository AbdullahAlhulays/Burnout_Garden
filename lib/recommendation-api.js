import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import { QUESTIONS } from "../src/data/questions.js";
import { getLocalRecommendations } from "../src/utils/recommendations.js";

const MAX_BODY_BYTES = 4096;
const WINDOW_SECONDS = 600;
const BUDGET_SCRIPT = `
local user = tonumber(redis.call('GET', KEYS[1]) or '0')
local total = tonumber(redis.call('GET', KEYS[2]) or '0')
if user >= 3 then return {0, tonumber(ARGV[1])} end
if total >= 50 then return {0, tonumber(ARGV[2])} end
redis.call('INCR', KEYS[1]); redis.call('EXPIRE', KEYS[1], ARGV[1])
redis.call('INCR', KEYS[2]); redis.call('EXPIRE', KEYS[2], ARGV[2])
return {1, 0}`;

function limiterUrl(env) {
  try {
    const url = new URL(env.UPSTASH_REDIS_REST_URL);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".upstash.io") ||
        url.username || url.password || url.search || url.hash || url.pathname !== "/") return null;
    return url.origin;
  } catch { return null; }
}

function aiConfigured(env) {
  return env.AI_RECOMMENDATIONS_ENABLED === "true" &&
    Boolean(env.GEMINI_API_KEY && env.UPSTASH_REDIS_REST_TOKEN && limiterUrl(env));
}

function validScores(body) {
  if (!body || Array.isArray(body) || typeof body !== "object" ||
      Object.keys(body).length !== 1 || !Object.hasOwn(body, "scores")) return false;
  const scores = body.scores;
  if (!scores || Array.isArray(scores) || typeof scores !== "object" ||
      Object.keys(scores).length !== QUESTIONS.length) return false;
  return QUESTIONS.every(({ id }) => Object.hasOwn(scores, id) &&
    Number.isInteger(scores[id]) && scores[id] >= 0 && scores[id] <= 100);
}

async function readBody(req) {
  const length = req.headers?.["content-length"];
  if (length !== undefined && (!/^\d+$/.test(String(length)) || Number(length) > MAX_BODY_BYTES)) {
    throw Object.assign(new Error("Request too large."), { status: 413 });
  }
  let raw = req.body;
  if (raw === undefined && req[Symbol.asyncIterator]) {
    let size = 0;
    const chunks = [];
    for await (const chunk of req) {
      const buffer = Buffer.from(chunk);
      size += buffer.length;
      if (size > MAX_BODY_BYTES) throw Object.assign(new Error("Request too large."), { status: 413 });
      chunks.push(buffer);
    }
    raw = Buffer.concat(chunks).toString("utf8");
  }
  const serialized = typeof raw === "string" ? raw : JSON.stringify(raw ?? null);
  if (Buffer.byteLength(serialized) > MAX_BODY_BYTES) {
    throw Object.assign(new Error("Request too large."), { status: 413 });
  }
  try { return typeof raw === "string" ? JSON.parse(raw) : raw; }
  catch { throw Object.assign(new Error("Invalid JSON."), { status: 400 }); }
}

function allowedOrigin(req, env) {
  const configured = (env.APP_ORIGINS || "https://burnout-garden-5sl5.vercel.app,https://burnout-garden-yz57.vercel.app")
    .split(",").map(value => value.trim()).filter(Boolean);
  return typeof req.headers?.origin === "string" && configured.includes(req.headers.origin);
}

async function reserveBudget(req, env, fetchFn, now) {
  // Only trust proxy headers at the supported Vercel hosting boundary.
  const ip = env.VERCEL === "1" ? req.headers?.["x-forwarded-for"] : null;
  if (typeof ip !== "string" || !isIP(ip.trim())) throw new Error("Untrusted client address.");
  const epoch = Math.floor(now() / 1000);
  const day = Math.floor(epoch / 86400);
  const bucket = Math.floor(epoch / WINDOW_SECONDS);
  const digest = createHmac("sha256", env.GEMINI_API_KEY).update(`${day}:${ip.trim()}`).digest("hex");
  const ttl = WINDOW_SECONDS - epoch % WINDOW_SECONDS;
  const dayTtl = 86400 - epoch % 86400;
  const response = await fetchFn(limiterUrl(env), {
    method: "POST",
    headers: { Authorization: `Bearer ${env.UPSTASH_REDIS_REST_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", BUDGET_SCRIPT, "2", `burnout-garden:ip:${bucket}:${digest}`,
      `burnout-garden:global:${day}`, String(ttl), String(dayTtl)]),
    signal: AbortSignal.timeout(2000),
  });
  if (!response.ok) throw new Error("Limiter unavailable.");
  const data = await response.json();
  if (!Array.isArray(data.result) || data.result.length !== 2 ||
      ![0, 1].includes(data.result[0]) || !Number.isInteger(data.result[1]) || data.result[1] < 0) {
    throw new Error("Invalid limiter response.");
  }
  return { allowed: data.result[0] === 1, retryAfter: Math.max(1, data.result[1]) };
}

export function createHandler({ env = process.env, fetchFn = globalThis.fetch, now = Date.now } = {}) {
  return async function handler(req, res) {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    if (req.method === "GET") return res.status(200).json({ aiAvailable: aiConfigured(env) });
    if (req.method !== "POST") {
      res.setHeader("Allow", "GET, POST");
      return res.status(405).json({ error: "Method not allowed." });
    }
    if (!allowedOrigin(req, env)) return res.status(403).json({ error: "Origin not allowed." });
    if (!/^application\/json(?:\s*;|$)/i.test(req.headers?.["content-type"] || "")) {
      return res.status(415).json({ error: "Use application/json." });
    }
    let body;
    try { body = await readBody(req); }
    catch (error) { return res.status(error.status || 400).json({ error: error.status === 413 ? "Request too large." : "Invalid JSON." }); }
    if (!validScores(body)) return res.status(400).json({ error: "Supply the twelve known check-in scores as integers from 0 to 100." });
    const fallback = { source: "local", recommendations: getLocalRecommendations(body.scores) };
    if (!aiConfigured(env)) return res.status(200).json({ ...fallback, message: "AI suggestions are not enabled. Your local suggestions are ready." });
    try {
      const budget = await reserveBudget(req, env, fetchFn, now);
      if (!budget.allowed) {
        res.setHeader("Retry-After", String(budget.retryAfter));
        return res.status(429).json({ ...fallback, message: "AI suggestions have reached their request limit. Local suggestions are still available." });
      }
      const response = await fetchFn("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-lite:generateContent", {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
        signal: AbortSignal.timeout(8000),
        body: JSON.stringify({
          system_instruction: { parts: [{ text: "Offer three gentle practical reflection suggestions. Each is one sentence of at most 120 characters. These are self-reported feelings, not a medical assessment. Never diagnose, predict illness, give treatment advice, or assign clinical risk. Respond with the requested JSON only." }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(QUESTIONS.map(({ id, name }) => ({ area: name, responseIntensity: body.scores[id] }))) }] }],
          generationConfig: { maxOutputTokens: 256, temperature: 0.3, responseMimeType: "application/json",
            responseJsonSchema: { type: "object", additionalProperties: false, properties: { recommendations: { type: "array", minItems: 3, maxItems: 3, items: { type: "string", maxLength: 120 } } }, required: ["recommendations"] } },
        }),
      });
      if (!response.ok) throw new Error("Provider unavailable.");
      const result = await response.json();
      const candidate = result.candidates?.find(item => item.finishReason === "STOP");
      const text = candidate?.content?.parts?.filter(part => typeof part.text === "string").map(part => part.text).join("");
      const recommendations = JSON.parse(text || "null")?.recommendations;
      if (!Array.isArray(recommendations) || recommendations.length !== 3 ||
          recommendations.some(item => typeof item !== "string" || !item.trim() || item.length > 120 || /[<>\u0000-\u001f]/.test(item))) throw new Error("Invalid output.");
      return res.status(200).json({ source: "ai", recommendations: recommendations.map(item => item.trim()) });
    } catch {
      // Never return/log provider text, keys, scores, IPs or infrastructure details.
      // Failed attempts consume the budget; no automatic paid retries.
      return res.status(503).json({ ...fallback, message: "AI suggestions are temporarily unavailable. Your local suggestions are ready." });
    }
  };
}
