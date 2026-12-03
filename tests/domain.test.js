import test from "node:test";
import assert from "node:assert/strict";
import { QUESTIONS } from "../src/data/questions.js";
import { computeScores, computeTreeScores, calculateBurnoutResult, getOverallScore } from "../src/data/scoring.js";
import { evaluateWordGuess, getDailyWordAnswer, normalizeWordGuess, calculateWordlePoints } from "../src/utils/wordle.js";
import { getLocalRecommendations } from "../src/utils/recommendations.js";

const answers = value => Object.fromEntries(QUESTIONS.map(question => [question.id, value]));
test("reflection and category boundaries stay in range", () => {
  for (const [value, expected] of [[0, 0], [5, 100], [-5, 0], [20, 100], [NaN, 0], [Infinity, 0]]) {
    const result = calculateBurnoutResult(answers(value));
    assert.equal(result.burnoutRate, expected);
    for (const category of Object.values(result.categories)) assert.equal(category.percentage, expected);
    assert.deepEqual(new Set(Object.values(computeScores(answers(value)))), new Set([expected]));
  }
});
test("tree health is the bounded inverse of reflection intensity", () => {
  assert.deepEqual(computeTreeScores({ a: 100, b: 40, c: -20, d: Infinity }), { a: 0, b: 60, c: 100, d: 100 });
  assert.equal(getOverallScore({ a: 20, b: 80, corrupt: NaN }), 50);
});
test("duplicate letters cannot claim the same answer letter twice", () => {
  assert.deepEqual(evaluateWordGuess("allee", "apple"), ["hit", "near", "miss", "miss", "hit"]);
  assert.deepEqual(evaluateWordGuess("apple", "apple"), Array(5).fill("hit"));
});
test("daily puzzle is deterministic and valid for either supported length", () => {
  for (const mode of [4, 5]) {
    const word = getDailyWordAnswer("2026-12-03", mode);
    assert.equal(word.length, mode);
    assert.equal(word, getDailyWordAnswer("2026-12-03", mode));
  }
  assert.equal(normalizeWordGuess(" A-pPLe! "), "apple");
});
test("puzzle scoring awards only the intended mode and early-win bonus", () => {
  assert.equal(calculateWordlePoints({ solved: false, mode: 5, attemptsUsed: 1 }), 0);
  assert.equal(calculateWordlePoints({ solved: true, mode: 5, attemptsUsed: 3 }), 3);
  assert.equal(calculateWordlePoints({ solved: true, mode: 4, attemptsUsed: 5 }), 1);
});
test("local suggestions prioritize recorded responses without network access", () => {
  const scores = { [QUESTIONS[2].id]: 100, [QUESTIONS[0].id]: 60 };
  assert.deepEqual(getLocalRecommendations(scores).slice(0, 2), [QUESTIONS[2].staticRecommendation, QUESTIONS[0].staticRecommendation]);
  assert.equal(new Set(getLocalRecommendations({})).size, 3);
});
