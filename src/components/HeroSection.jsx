import MainTree from "./MainTree";
import { getGardenTier, getNextTierUnlock } from "../data/gardenTiers";
import { QUESTIONS } from "../data/questions";
import { getLatestEntry } from "../utils/localStorage";

export default function HeroSection({ onStartCheckin, onViewGarden, totalPoints = 0, gardenSettings, onUpdateGardenSettings }) {
  const latest = getLatestEntry();
  const scores = latest?.treeScores ?? Object.fromEntries(QUESTIONS.map(question => [question.id, 70]));
  const nextUnlock = getNextTierUnlock(totalPoints);
  return <section className="garden-hero" aria-labelledby="hero-title">
    <div className="hero-copy">
      <p className="hero-eyebrow"><span aria-hidden="true">✦</span> A small daily ritual</p>
      <h1 id="hero-title">A little space<br />to <em>grow.</em></h1>
      <p className="hero-description">Check in with yourself, then let your garden take shape. Small reflections, a daily word puzzle, and a moment to breathe.</p>
      <div className="hero-actions">
        <button className="primary-action" onClick={onStartCheckin}>{latest ? "Check in again" : "Plant your first check-in"}<span aria-hidden="true">↗</span></button>
        <button className="secondary-action" onClick={onViewGarden}>Explore my garden <span aria-hidden="true">→</span></button>
      </div>
      <p className="hero-privacy"><span aria-hidden="true">◈</span> No account. Your journal stays on this device.</p>
      <blockquote className="hero-quote" lang="ar" dir="rtl">﴿ إِنَّ اللَّهَ لَا يُغَيِّرُ مَا بِقَوْمٍ حَتَّىٰ يُغَيِّرُوا مَا بِأَنْفُسِهِمْ ﴾<cite>الرعد: ١١</cite></blockquote>
    </div>
    <div className="hero-garden">
      <div className="garden-frame">
        <div className="garden-frame-top"><span><i aria-hidden="true" /> Your quiet corner</span><span>GARDEN / 01</span></div>
        <div className="garden-orbit" aria-hidden="true" />
        <MainTree scores={scores} totalPoints={totalPoints} gardenSettings={gardenSettings}
          onUpdateGardenSettings={onUpdateGardenSettings} showRewards />
        <div className="garden-frame-bottom"><span>{latest ? "Shaped by your latest reflection" : "Every day is a fresh beginning"}</span><span aria-hidden="true">✳</span></div>
      </div>
      <div className="garden-progress-strip"><span><strong>{totalPoints}</strong> garden points</span><span>Tier <strong>{getGardenTier(totalPoints)}</strong></span><span>{nextUnlock ? "Next: " + nextUnlock.label : "Your garden is flourishing"}</span></div>
    </div>
  </section>;
}
