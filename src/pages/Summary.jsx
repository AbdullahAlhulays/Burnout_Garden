import { lazy, Suspense } from "react";
const WeeklySummary = lazy(() => import("../components/WeeklySummary"));

function SummaryPage({ weatherMood }) {
  return (
    <div className={`page-shell pt-14 weather-${weatherMood}`}>
      <div className="max-w-3xl mx-auto px-5 py-10">
        <div className="mb-8 text-center">
          <h2 className="text-3xl font-bold text-green-900">Your week, gently reflected</h2>
          <p className="mt-1 text-sm text-green-700">Check-ins recorded within the last seven calendar days</p>
        </div>
        <Suspense fallback={<p role="status">Opening your weekly reflections…</p>}><WeeklySummary /></Suspense>
      </div>
    </div>
  );
}

export default SummaryPage;
