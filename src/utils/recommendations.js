import { QUESTIONS } from "../data/questions.js";

export const FALLBACK_RECOMMENDATIONS = [
  "Make a little room for something you enjoy today.",
  "Choose one manageable task and let the rest wait.",
  "Notice one small thing that helped you feel more settled.",
];

export function getLocalRecommendations(scores = {}) {
  const suggestions = QUESTIONS
    .filter(({ id }) => Number.isFinite(scores[id]) && scores[id] >= 40)
    .sort((a, b) => scores[b.id] - scores[a.id])
    .map(question => question.staticRecommendation);
  return [...new Set([...suggestions, ...FALLBACK_RECOMMENDATIONS])].slice(0, 3);
}

