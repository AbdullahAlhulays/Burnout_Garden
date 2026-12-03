import { useEffect, useMemo, useRef } from "react";
import { getBranchTipPosition, drawTree } from "../utils/treeDrawing";
import { scoresToArray } from "../data/scoring";
import { QUESTION_INDEX } from "../data/questions";
import GardenRewardsLayer from "./GardenRewardsLayer";

function MainTree({
  scores,
  ribbonBranchId = null,
  breatheMode = false,
  className = "",
  totalPoints = null,
  gardenSettings = null,
  onUpdateGardenSettings = null,
  showRewards = false,
}) {
  const canvasRef = useRef(null);
  const scoreArray = useMemo(() => scoresToArray(scores ?? {}), [scores]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext("2d");
    if (!canvas || !context) return undefined;

    let frameId = 0;
    let visible = true;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");

    const render = (time) => {
      if (document.hidden || !visible) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;

      if (!width || !height) return;
      if (canvas.width !== Math.round(width * dpr)) canvas.width = Math.round(width * dpr);
      if (canvas.height !== Math.round(height * dpr)) canvas.height = Math.round(height * dpr);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, width, height);

      if (motion.matches) time = 0;
      const sway = motion.matches ? 0 : breatheMode ? Math.sin(time / 1300) * 8 : Math.sin(time / 1700) * 3;
      const boost = breatheMode && !motion.matches ? (Math.sin(time / 1000) + 1) / 2 : 0;

      context.save();
      context.translate(sway, 0);
      drawTree(context, width / 2, height - 8, width - 12, scoreArray, time, -1, boost);
      context.restore();

      if (!motion.matches) frameId = window.requestAnimationFrame(render);
    };

    const restart = () => { window.cancelAnimationFrame(frameId); frameId = window.requestAnimationFrame(render); };
    const resize = new ResizeObserver(restart);
    resize.observe(canvas);
    const intersection = new IntersectionObserver(entries => { visible = entries[0].isIntersecting; restart(); });
    intersection.observe(canvas);
    document.addEventListener("visibilitychange", restart);
    motion.addEventListener("change", restart);
    restart();

    return () => {
      window.cancelAnimationFrame(frameId);
      resize.disconnect();
      intersection.disconnect();
      document.removeEventListener("visibilitychange", restart);
      motion.removeEventListener("change", restart);
    };
  }, [scoreArray, breatheMode]);

  const ribbonStyle = useMemo(() => {
    if (!ribbonBranchId) return null;

    const index = QUESTION_INDEX[ribbonBranchId];
    if (typeof index !== "number") return null;

    const tip = getBranchTipPosition(index, scoreArray, 480, 360);

    return {
      left: `${(tip.x / 480) * 100}%`,
      top: `${(tip.y / 360) * 100}%`,
    };
  }, [ribbonBranchId, scoreArray]);

  return (
    <div className={`tree-stage ${className} ${breatheMode ? "tree-stage-breathe" : ""}`}>
      {showRewards ? (
        <GardenRewardsLayer
          totalPoints={totalPoints ?? 0}
          settings={gardenSettings}
          onUpdateSettings={onUpdateGardenSettings}
        />
      ) : null}
      <canvas ref={canvasRef} className="tree-canvas" role="img" aria-label="A garden tree shaped by your check-in responses. The same scores are available in the garden cards." />
      {ribbonStyle ? (
        <div className="branch-ribbon" style={ribbonStyle}>
          <span />
        </div>
      ) : null}
    </div>
  );
}

export default MainTree;
