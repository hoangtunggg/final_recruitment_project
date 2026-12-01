// Winding roadmap path: one round checkpoint per roadmap item along an S-curve, stage labels where a stage starts.
// Done part of the path is solid teal, the rest dashed. Clicking a checkpoint selects it (details are shown elsewhere).
import { FiCheck, FiMapPin } from "react-icons/fi";
import { useTranslation } from "react-i18next";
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
  const points = checkpoints.map((_, i) => pointAt(i));
  const height = TOP + (checkpoints.length - 1) * ROW_H + 70;
  // Solid part: up to the current checkpoint (everything when all are done)
  const reached = currentIndex < 0 ? points.length : currentIndex + 1;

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
                "absolute flex h-16 w-16 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 text-xl font-extrabold transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 hover:scale-110",
                cp.status === "done" && "border-primary bg-primary text-white",
                cp.status === "current" && "border-primary bg-surface text-primary-text shadow-lg",
                cp.status === "upcoming" && "border-tint-line bg-surface text-muted",
                selected && "ring-4 ring-primary/30"
              )}
              style={{ left: `${pct}%`, top: y }}
              data-testid="interview-roadmap-checkpoint"
            >
              {cp.status === "current" && (
                <span className="absolute inset-0 -z-10 rounded-full bg-primary/30 motion-safe:animate-ping" aria-hidden="true" />
              )}
              {cp.status === "done" ? <FiCheck aria-hidden="true" /> : i + 1}
            </button>
            {cp.status === "current" && (
              <span
                className="absolute flex -translate-x-1/2 items-center gap-1 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-sm font-bold text-white"
                style={{ left: `${pct}%`, top: y + 40 }}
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
              {cp.item.topic}
            </button>
          </div>
        );
      })}
    </div>
  );
};

export default RoadmapCheckpointPath;
