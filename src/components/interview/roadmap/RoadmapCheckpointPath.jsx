// Winding roadmap path: one round checkpoint per roadmap item along an S-curve, stage labels where a stage starts.
// Done part of the path is solid teal, the rest dashed. Clicking a checkpoint selects it (details are shown elsewhere).
import { FiCheck, FiMapPin } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { cx } from "../../ui";

const VIEW_W = 600; // SVG user units; x positions below are in this space
const ROW_H = 170; // px between two checkpoints
const TOP = 80; // px above the first checkpoint (room for its stage label)
const X_PATTERN = [300, 470, 300, 130]; // S-curve: centre, right, centre, left, ...

const pointAt = (index) => ({ x: X_PATTERN[index % X_PATTERN.length], y: TOP + index * ROW_H });

/** Cubic segments from point a to b, leaving and entering vertically so the line reads as one smooth road. */
const segment = (a, b) => `C ${a.x} ${a.y + ROW_H / 2} ${b.x} ${b.y - ROW_H / 2} ${b.x} ${b.y}`;

const pathThrough = (points) =>
  points.length ? `M ${points[0].x} ${points[0].y} ` + points.slice(1).map((p, i) => segment(points[i], p)).join(" ") : "";

const RoadmapCheckpointPath = ({ checkpoints, currentIndex, selectedIndex, onSelect }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  const points = checkpoints.map((_, i) => pointAt(i));
  const height = TOP + (checkpoints.length - 1) * ROW_H + 70;
  // Solid part: up to the current checkpoint (everything when all are done)
  const reached = currentIndex < 0 ? points.length : currentIndex + 1;
  // (solid line = checkpoints up to where the candidate is)

  return (
    <div className="relative w-full" style={{ height }} data-testid="interview-roadmap-path">
      <svg
        className="absolute inset-0 h-full w-full"
        viewBox={`0 0 ${VIEW_W} ${height}`}
        preserveAspectRatio="none"
        aria-hidden="true"
      >
        <path
          d={pathThrough(points)}
          fill="none"
          className="stroke-primary-300 dark:stroke-primary-700"
          strokeWidth="5"
          strokeDasharray="1 13"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
        {reached > 1 && (
          <path
            d={pathThrough(points.slice(0, reached))}
            fill="none"
            className="stroke-primary"
            strokeWidth="6"
            strokeLinecap="round"
            vectorEffect="non-scaling-stroke"
          />
        )}
      </svg>

      {checkpoints.map((cp, i) => {
        const { x, y } = points[i];
        const pct = (x / VIEW_W) * 100;
        const labelOnRight = x <= VIEW_W / 2;
        const selected = i === selectedIndex;
        return (
          <div key={cp.key}>
            {cp.firstOfStage && cp.stageTitle && (
              <p
                className="absolute left-0 right-0 text-center"
                style={{ top: y - 70 }}
              >
                <span className="inline-block rounded-full border border-tint-line bg-surface px-4 py-1 text-sm font-bold uppercase tracking-wide text-primary-text">
                  {t("roadmap.stage", { n: cp.stageIndex + 1 })} · {cp.stageTitle}
                </span>
              </p>
            )}
            <button
              type="button"
              onClick={() => onSelect(i)}
              aria-pressed={selected}
              aria-label={t("roadmap.checkpointAria", { n: i + 1, topic: cp.item.topic })}
              className={cx(
                "absolute flex h-[72px] w-[72px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full text-xl font-extrabold transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 hover:scale-110",
                cp.status === "done" ? "bg-primary text-white" : "bg-surface",
                cp.status === "almost" && "text-primary-text",
                cp.status === "upcoming" && (cp.isCurrent ? "text-primary-text" : "text-muted"),
                cp.isCurrent && "shadow-lg",
                selected && "ring-4 ring-primary/30 ring-offset-2"
              )}
              style={{ left: `${pct}%`, top: y }}
              data-testid="interview-roadmap-checkpoint"
            >
              {cp.isCurrent && (
                <span className="absolute inset-0 -z-10 rounded-full bg-primary/25 motion-safe:animate-ping" aria-hidden="true" />
              )}
              {/* progress ring: latest interview score of this topic on the 0–10 scale */}
              <svg className="absolute inset-0 -rotate-90" viewBox="0 0 72 72" aria-hidden="true">
                <circle cx="36" cy="36" r="32" fill="none" strokeWidth="6" className="stroke-tint-line" />
                {cp.latestScore !== null && cp.status !== "done" && (
                  <circle
                    cx="36"
                    cy="36"
                    r="32"
                    fill="none"
                    strokeWidth="6"
                    strokeLinecap="round"
                    className={cp.status === "almost" ? "stroke-primary" : "stroke-warning"}
                    strokeDasharray={`${(Math.max(cp.latestScore, 0.3) / 10) * 201} 201`}
                  />
                )}
              </svg>
              <span className="relative">{cp.status === "done" ? <FiCheck aria-hidden="true" /> : i + 1}</span>
            </button>
            {cp.isCurrent && (
              <span
                className="absolute flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-sm font-bold text-white"
                style={{ left: `${pct}%`, top: y + 46 }}
              >
                <FiMapPin aria-hidden="true" /> {t("roadmap.here")}
              </span>
            )}
            <button
              type="button"
              onClick={() => onSelect(i)}
              tabIndex={-1}
              className={cx(
                "absolute max-w-[40%] -translate-y-1/2 text-left text-lg font-semibold leading-6 sm:text-xl sm:leading-7",
                labelOnRight ? "" : "text-right",
                selected ? "text-primary-text" : "text-ink"
              )}
              style={labelOnRight ? { left: `calc(${pct}% + 48px)`, top: y } : { right: `calc(${100 - pct}% + 48px)`, top: y }}
            >
              <span className="block">{cp.item.topic}</span>
              {cp.latestScore !== null && (
                <span className={cx("mt-1 block text-base font-bold", cp.status === "upcoming" ? "text-warning" : "text-primary-text")}>
                  {num(cp.latestScore)}/10
                </span>
              )}
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default RoadmapCheckpointPath;
