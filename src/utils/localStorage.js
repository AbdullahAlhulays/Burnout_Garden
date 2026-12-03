import { computeTreeScores, getOverallScore } from "../data/scoring.js";
import { getGardenTier } from "../data/gardenTiers.js";

const STORAGE_KEY = "burnout_garden_storage_v2";
const LEGACY_KEY = "burnout_garden_entries";
let memoryOnly = false;
let memoryStore = null;

export function isMemoryOnly() { return memoryOnly; }

function setMemoryOnly() {
  if (memoryOnly) return;
  memoryOnly = true;
  if (typeof window !== "undefined") queueMicrotask(() => window.dispatchEvent(new Event("garden:storage")));
}

function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

const DEFAULT_GARDEN_SETTINGS = {
  environmentVariant: "meadow",
  showSun: true,
  showClouds: true,
};

function createEmptyStore() {
  return {
    entries: [],
    commitments: [],
    wordle: {
      totalPoints: 0,
      currentGame: null,
      history: [],
      settings: { ...DEFAULT_GARDEN_SETTINGS },
    },
  };
}

function getLocalDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function getToday() {
  return getLocalDateKey();
}

function getDateOffsetKey(offset, now = new Date()) {
  const date = new Date(now);
  date.setDate(date.getDate() + offset);
  return getLocalDateKey(date);
}

function normalizeEntry(entry) {
  if (!entry || typeof entry !== "object" || !validDate(entry.date)) return null;

  const scores = Object.fromEntries(Object.entries(entry.scores ?? {}).map(([key, value]) => [key, Number.isFinite(value) ? Math.max(0, Math.min(100, value)) : 0]));
  const treeScores = computeTreeScores(scores);

  return {
    ...entry,
    answers: entry.answers && typeof entry.answers === "object" && !Array.isArray(entry.answers) ? entry.answers : {},
    scores,
    treeScores,
    overall:
      Number.isFinite(entry.overall) ? Math.max(0, Math.min(100, entry.overall)) : getOverallScore(scores),
  };
}

function normalizeStore(raw) {
  if (!raw || typeof raw !== "object") return createEmptyStore();

  if (Array.isArray(raw)) {
    return {
      entries: raw.map(normalizeEntry).filter(Boolean),
      commitments: [],
      wordle: {
        totalPoints: 0,
        currentGame: null,
        history: [],
        settings: { ...DEFAULT_GARDEN_SETTINGS },
      },
    };
  }

  return {
    entries: (Array.isArray(raw.entries) ? raw.entries : [])
      .map(normalizeEntry)
      .filter(Boolean),
    commitments: Array.isArray(raw.commitments) ? raw.commitments.filter(item => item && validDate(item.date) && typeof item.action === "string") : [],
    wordle: {
      totalPoints: Number.isFinite(raw.wordle?.totalPoints) ? Math.max(0, Math.floor(raw.wordle.totalPoints)) : 0,
      currentGame: normalizeGame(raw.wordle?.currentGame),
      history: Array.isArray(raw.wordle?.history) ? raw.wordle.history.filter(item => item && validDate(item.date) && typeof item.answer === "string" && typeof item.solved === "boolean" && Number.isFinite(item.pointsEarned)) : [],
      settings: {
        ...DEFAULT_GARDEN_SETTINGS,
        ...(raw.wordle?.settings ?? {}),
      },
    },
  };
}

function normalizeGame(game) {
  if (!game || !validDate(game.date) || ![4, 5].includes(game.mode) || typeof game.answer !== "string" ||
      !/^[a-z]+$/.test(game.answer) || game.answer.length !== game.mode || !Array.isArray(game.guesses) || game.guesses.length > 6 ||
      game.guesses.some(item => !item || typeof item.guess !== "string" || item.guess.length !== game.mode ||
        !Array.isArray(item.statuses) || item.statuses.length !== game.mode || item.statuses.some(value => !["hit", "near", "miss"].includes(value)))) return null;
  return game;
}

function readStore() {
  if (memoryOnly) return memoryStore ?? createEmptyStore();
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved) { memoryStore = normalizeStore(JSON.parse(saved)); return memoryStore; }
    const legacy = localStorage.getItem(LEGACY_KEY);
    memoryStore = legacy ? normalizeStore(JSON.parse(legacy)) : createEmptyStore();
    if (legacy) writeStore(memoryStore);
    return memoryStore;
  } catch {
    // Preserve corrupt/blocked stored data; never overwrite it during rendering.
    setMemoryOnly();
    return memoryStore ?? createEmptyStore();
  }
}

function writeStore(store) {
  memoryStore = store;
  if (memoryOnly) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(store)); }
  catch { setMemoryOnly(); }
}

export function exportJournal() {
  return JSON.stringify({ version: 2, exportedAt: new Date().toISOString(), ...readStore() }, null, 2);
}

function sortByDate(items) {
  return [...items].sort((a, b) => a.date.localeCompare(b.date));
}

function getAllEntries() {
  return sortByDate(readStore().entries);
}

function saveEntry(answers, scores, treeScores) {
  const store = readStore();
  const today = getToday();

  const nextEntry = {
    date: today,
    answers,
    scores,
    treeScores,
    overall: getOverallScore(scores),
  };

  const entries = sortByDate([
    ...store.entries.filter((entry) => entry.date !== today),
    nextEntry,
  ]).slice(-30);

  writeStore({
    ...store,
    entries,
  });

  return nextEntry;
}

function getTodayEntry() {
  return getAllEntries().find((entry) => entry.date === getToday()) || null;
}

function getLatestEntry() {
  const entries = getAllEntries();
  return entries.length ? entries[entries.length - 1] : null;
}

function getLastSevenDays(now = new Date()) {
  const start = getDateOffsetKey(-6, now);
  const end = getLocalDateKey(now);
  return getAllEntries().filter(entry => entry.date >= start && entry.date <= end);
}

function saveCommitment({ branchId, action, status = "committed" }) {
  const store = readStore();
  const today = getToday();

  const nextCommitment = {
    date: today,
    branchId,
    action,
    status,
    outcome: null,
    outcomeLabel: null,
    reflectionDate: null,
  };

  const commitments = sortByDate([
    ...store.commitments.filter((item) => item.date !== today),
    nextCommitment,
  ]).slice(-30);

  writeStore({
    ...store,
    commitments,
  });

  return nextCommitment;
}

function getCommitmentByDate(date) {
  return readStore().commitments.find((item) => item.date === date) || null;
}

function getTodayCommitment() {
  return getCommitmentByDate(getToday());
}

function getYesterdayCommitment() {
  return getCommitmentByDate(getDateOffsetKey(-1));
}

function getLatestCommitment() {
  const commitments = sortByDate(readStore().commitments);
  return commitments.length ? commitments[commitments.length - 1] : null;
}

function updateCommitmentOutcome(commitmentDate, outcome, outcomeLabel) {
  const store = readStore();

  const commitments = store.commitments.map((item) =>
    item.date === commitmentDate
      ? {
          ...item,
          outcome,
          outcomeLabel,
          reflectionDate: getToday(),
        }
      : item
  );

  writeStore({
    ...store,
    commitments,
  });
}

function getWordleData() {
  return readStore().wordle;
}

function getCurrentWordleGame() {
  const wordle = getWordleData();
  const currentGame = wordle.currentGame;

  if (!currentGame || currentGame.date !== getToday()) return null;

  return currentGame;
}

function getTodayWordleHistory() {
  const wordle = getWordleData();
  return wordle.history.find((entry) => entry.date === getToday()) || null;
}

function startWordleGame(game) {
  const store = readStore();

  writeStore({
    ...store,
    wordle: {
      ...store.wordle,
      currentGame: game,
    },
  });

  return game;
}

function updateWordleGame(game) {
  const store = readStore();

  writeStore({
    ...store,
    wordle: {
      ...store.wordle,
      currentGame: game,
    },
  });

  return game;
}

function finishWordleGame(result) {
  const store = readStore();
  const existingResult = store.wordle.history.find((entry) => entry.date === result.date);

  if (existingResult) {
    writeStore({
      ...store,
      wordle: {
        ...store.wordle,
        currentGame: null,
      },
    });

    return existingResult;
  }

  const nextHistory = [
    ...store.wordle.history.filter((entry) => entry.date !== result.date),
    result,
  ].sort((a, b) => a.date.localeCompare(b.date));

  writeStore({
    ...store,
    wordle: {
      ...store.wordle,
      totalPoints: store.wordle.totalPoints + (result.pointsEarned ?? 0),
      currentGame: null,
      history: nextHistory,
    },
  });

  return result;
}

function updateGardenSettings(patch) {
  const store = readStore();

  const nextSettings = {
    ...DEFAULT_GARDEN_SETTINGS,
    ...store.wordle.settings,
    ...patch,
  };

  writeStore({
    ...store,
    wordle: {
      ...store.wordle,
      settings: nextSettings,
    },
  });

  return nextSettings;
}

function getGardenProgress() {
  const wordle = getWordleData();
  const todayResult = getTodayWordleHistory();
  const currentGame = getCurrentWordleGame();
  const totalPoints = wordle.totalPoints;

  return {
    totalPoints,
    tier: getGardenTier(totalPoints),
    currentGame,
    playedToday: !!todayResult,
    todayResult,
    settings: {
      ...DEFAULT_GARDEN_SETTINGS,
      ...wordle.settings,
    },
  };
}

export {
  getGardenProgress,
  getCurrentWordleGame,
  getTodayWordleHistory,
  getToday,
  getLocalDateKey,
  getAllEntries,
  getTodayEntry,
  getLatestEntry,
  getLastSevenDays,
  saveEntry,
  saveCommitment,
  getCommitmentByDate,
  getTodayCommitment,
  getYesterdayCommitment,
  getLatestCommitment,
  updateCommitmentOutcome,
  startWordleGame,
  updateWordleGame,
  finishWordleGame,
  updateGardenSettings,
};
