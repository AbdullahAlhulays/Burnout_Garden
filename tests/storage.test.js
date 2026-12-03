import test from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS } from "../src/data/questions.js";
let sequence = 0;
const key = "burnout_garden_storage_v2";
function store(value, failingWrites = false) {
  const data = new Map(value === undefined ? [] : [[key, typeof value === "string" ? value : JSON.stringify(value)]]);
  globalThis.localStorage = {
    getItem: name => data.get(name) ?? null,
    setItem: (name, value) => { if (failingWrites) throw new Error("Storage full"); data.set(name, value); },
  };
  return data;
}
const fresh = () => import(`../src/utils/localStorage.js?test=${sequence++}`);
const entry = date => ({ date, answers: {}, scores: { emotionallyDrained: 40 }, overall: 40 });

test("opening existing storage never resets puzzle rewards", async () => {
  const data = store({ entries: [entry("2026-12-03")], wordle: { totalPoints: 19, history: [] } });
  const before = data.get(key);
  const api = await fresh();
  assert.equal(api.getGardenProgress().totalPoints, 19);
  assert.equal(data.get(key), before);
});
test("weekly view excludes old entries and future dates, rather than taking seven rows", async () => {
  store({ entries: [entry("2026-11-01"), entry("2026-11-26"), entry("2026-11-27"), entry("2026-12-03"), entry("2026-12-04")] });
  const api = await fresh();
  assert.deepEqual(api.getLastSevenDays(new Date(2026, 11, 3, 0, 15)).map(x => x.date), ["2026-11-27", "2026-12-03"]);
});
test("local date keys use calendar components, including late evening and midnight", async () => {
  store(); const api = await fresh();
  assert.equal(api.getLocalDateKey(new Date(2026, 11, 3, 0, 1)), "2026-12-03");
  assert.equal(api.getLocalDateKey(new Date(2026, 11, 3, 23, 59)), "2026-12-03");
});
test("corrupt JSON is preserved and a session-only journal remains exportable", async () => {
  const data = store("{damaged"); const api = await fresh();
  assert.deepEqual(api.getAllEntries(), []);
  api.saveEntry({}, { emotionallyDrained: 60 }, {});
  assert.equal(api.isMemoryOnly(), true);
  assert.equal(data.get(key), "{damaged");
  assert.equal(JSON.parse(api.exportJournal()).entries.length, 1);
});
test("quota failure preserves the prior durable journal and new session data", async () => {
  const data = store({ entries: [entry("2026-11-30")] }, true); const before = data.get(key); const api = await fresh();
  api.saveEntry({}, { emotionallyDrained: 80 }, {});
  assert.equal(data.get(key), before);
  assert.equal(api.isMemoryOnly(), true);
  assert.equal(api.getAllEntries().length, 2);
});
test("legacy entries migrate once without presentation-related data resets", async () => {
  const data = store(); data.set("burnout_garden_entries", JSON.stringify([entry("2026-12-02")])); const api = await fresh();
  assert.equal(api.getAllEntries().length, 1);
  assert.equal(JSON.parse(data.get(key)).entries[0].date, "2026-12-02");
  assert.ok(data.has("burnout_garden_entries"));
});
test("malformed stored records and puzzle shapes cannot crash rendering", async () => {
  store({ entries: [null, {}, entry("2026-02-31"), { ...entry("2026-12-03"), answers: null }], commitments: [null],
    wordle: { currentGame: { date: "2026-12-03", guesses: [null] }, history: [null], totalPoints: "invalid" } });
  const api = await fresh();
  assert.equal(api.getAllEntries().length, 1);
  assert.deepEqual(api.getAllEntries()[0].answers, {});
  assert.equal(api.getCurrentWordleGame(), null);
  assert.equal(api.getGardenProgress().totalPoints, 0);
});
test("re-saving a check-in replaces today without duplicating it", async () => {
  store(); const api = await fresh();
  for (const value of [20, 60]) api.saveEntry({}, Object.fromEntries(QUESTIONS.map(q => [q.id, value])), {});
  assert.equal(api.getAllEntries().length, 1);
  assert.equal(api.getTodayEntry().overall, 60);
});
test("a completed daily puzzle cannot award points twice", async () => {
  store(); const api = await fresh();
  const result = { date: api.getToday(), mode: 4, answer: "tree", solved: true, pointsEarned: 2, guesses: [], status: "won" };
  api.finishWordleGame(result); api.finishWordleGame(result);
  assert.equal(api.getGardenProgress().totalPoints, 2);
});
