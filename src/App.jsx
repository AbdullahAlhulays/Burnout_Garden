import { useCallback, useEffect, useRef, useState } from "react";
import Navbar from "./components/Navbar";
import WateringCanOverlay from "./components/WateringCan";
import BreatheOverlay from "./components/BreatheOverlay";
import MicroChallengePrompt from "./components/MicroChallengePrompt";
import WordleGameModal from "./components/WordleGameModal";
import HomePage from "./pages/Home";
import CheckInPage from "./pages/CheckIn";
import DashboardPage from "./pages/Dashboard";
import SummaryPage from "./pages/Summary";
import {
  getGardenProgress,
  getLatestEntry,
  updateGardenSettings,
  exportJournal,
  isMemoryOnly,
} from "./utils/localStorage";
import { getWeatherMood, needsChallengeForScores } from "./utils/insights";

export default function App() {
  const pages = ["home", "checkin", "dashboard", "weekly"];
  const [currentPage, setCurrentPage] = useState(() => pages.includes(window.location.hash.slice(1)) ? window.location.hash.slice(1) : "home");
  const [showWatering, setShowWatering] = useState(false);
  const [latestEntryResult, setLatestEntryResult] = useState(null);
  const [showChallengePrompt, setShowChallengePrompt] = useState(false);
  const [showBreathe, setShowBreathe] = useState(false);
  const [showWordle, setShowWordle] = useState(false);
  const [wordleVersion, setWordleVersion] = useState(0);

  const latestEntry = getLatestEntry();
  const weatherMood = getWeatherMood(latestEntry?.overall ?? 35);
  const gardenProgress = getGardenProgress(wordleVersion);

  const mainRef = useRef(null);
  const [storageWarning, setStorageWarning] = useState(isMemoryOnly);
  const closeBreathe = useCallback(() => setShowBreathe(false), []);
  const closeWordle = useCallback(() => setShowWordle(false), []);
  useEffect(() => {
    const syncPage = () => {
      const page = window.location.hash.slice(1) || "home";
      if (pages.includes(page)) setCurrentPage(page);
    };
    window.addEventListener("hashchange", syncPage);
    window.addEventListener("popstate", syncPage);
    return () => { window.removeEventListener("hashchange", syncPage); window.removeEventListener("popstate", syncPage); };
  }, []);
  useEffect(() => {
    const update = () => setStorageWarning(isMemoryOnly());
    update();
    window.addEventListener("garden:storage", update);
    return () => window.removeEventListener("garden:storage", update);
  }, []);
  useEffect(() => {
    const page = { home: "Home", checkin: "Daily check-in", dashboard: "My garden", weekly: "Weekly reflections" }[currentPage];
    document.title = page + " · Burnout Garden";
  }, [currentPage]);
  function downloadJournal() {
    const url = URL.createObjectURL(new Blob([exportJournal()], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url; link.download = "burnout-garden-journal.json"; link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function navigate(page) {
    setCurrentPage(page);
    if (window.location.hash !== "#" + page) window.history.pushState(null, "", "#" + page);
    window.scrollTo({ top: 0, behavior: "instant" });
    requestAnimationFrame(() => mainRef.current?.focus({ preventScroll: true }));
  }

  function handleCheckInDone(entry) {
    setLatestEntryResult(entry);
    setShowWatering(true);
  }

  function handleWateringDone() {
    setShowWatering(false);

    if (latestEntryResult?.scores && needsChallengeForScores(latestEntryResult.scores)) {
      setShowChallengePrompt(true);
      return;
    }

    navigate("dashboard");
  }

  function handleChallengeDone() {
    setShowChallengePrompt(false);
    navigate("dashboard");
  }

  function handleWordleProgressChange() {
    setWordleVersion((value) => value + 1);
  }

  function handleGardenSettingsUpdate(patch) {
    updateGardenSettings(patch);
    handleWordleProgressChange();
  }

  return (
    <div className="garden-app">
      <Navbar
        currentPage={currentPage}
        onNavigate={navigate}
        onOpenBreathe={() => setShowBreathe(true)}
      />

      {storageWarning ? <div className="storage-warning" role="status">Browser storage is unavailable. New changes last only for this session. Download your journal below to keep a copy.</div> : null}
      <main id="main-content" ref={mainRef} tabIndex={-1}>
      {currentPage === "home" ? (
        <HomePage
          onNavigate={navigate}
          weatherMood={weatherMood}
          totalPoints={gardenProgress.totalPoints}
          gardenSettings={gardenProgress.settings}
          onUpdateGardenSettings={handleGardenSettingsUpdate}
        />
      ) : null}

      {currentPage === "checkin" ? (
        <CheckInPage onDone={handleCheckInDone} />
      ) : null}

      {currentPage === "dashboard" ? (
        <DashboardPage
          onNavigate={navigate}
          weatherMood={weatherMood}
          totalPoints={gardenProgress.totalPoints}
          gardenSettings={gardenProgress.settings}
          onUpdateGardenSettings={handleGardenSettingsUpdate}
        />
      ) : null}

      {currentPage === "weekly" ? (
        <SummaryPage weatherMood={weatherMood} />
      ) : null}

      </main>
      <footer className="garden-footer"><div><strong>Small steps. A little more room.</strong><p>A personal reflection tool, not a medical assessment. Scores summarize your own responses.</p><details><summary>Your data & privacy</summary><p>Entries, commitments and puzzle progress are stored in this browser. No account or analytics. Optional AI sends only the weekly averages after you choose to share them. AI rate limiting uses a temporary keyed hash of your network address. This device’s other users may be able to read its browser data.</p></details></div><div className="footer-actions"><button type="button" onClick={downloadJournal}>Download my journal ↓</button><a href="https://github.com/AbdullahAlhulays/Burnout_Garden" target="_blank" rel="noreferrer">View source ↗</a></div></footer>
      <button
        type="button"
        onClick={() => setShowWordle(true)}
        className="wordle-entry-button"
      >
        <span className="wordle-entry-icon">🍃</span>
        <span className="wordle-entry-copy">
          <strong>Daily Puzzle</strong>
          <small>{gardenProgress.playedToday ? "Played today" : "Play once for points"}</small>
        </span>
        <span className="wordle-entry-badge">Tier {gardenProgress.tier}</span>
      </button>

      {showWatering && latestEntryResult?.treeScores ? (
        <WateringCanOverlay
          treeScores={latestEntryResult.treeScores}
          onFinish={handleWateringDone}
        />
      ) : null}

      {showChallengePrompt && latestEntryResult?.scores ? (
        <MicroChallengePrompt
          scores={latestEntryResult.scores}
          onDone={handleChallengeDone}
        />
      ) : null}

      <WordleGameModal
        open={showWordle}
        onClose={closeWordle}
        onProgressChange={handleWordleProgressChange}
      />

      <BreatheOverlay
        open={showBreathe}
        onClose={closeBreathe}
        weatherMood={weatherMood}
      />
    </div>
  );
}
