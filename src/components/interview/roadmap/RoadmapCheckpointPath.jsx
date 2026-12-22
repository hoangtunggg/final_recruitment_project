// Winding roadmap path: one round checkpoint per roadmap item along an S-curve, stage labels where a stage starts.
// Done part of the path is solid, the rest dotted. Clicking a checkpoint selects it (details are shown elsewhere).
//
// Layout: rows are in normal flow, so a long topic (3-4 lines in the narrow two-column card) makes its row taller
// instead of running into the stage label above or the "you are here" pill below. The road is drawn afterwards
// through the measured circle centres, so it follows whatever height each row ended up with.
import { useLayoutEffect, useRef, useState } from "react";
import { FiCheck, FiMapPin } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { cx } from "../../ui";

const X_PATTERN = [26, 74]; // circle centre, % of width: left, right, ... (each label gets ~3/4 of the width)
const CIRCLE = 72; // px
const GAP = 48; // px between the circle edge and its label

/** Cubic segments from a to b, leaving and entering vertically so the line reads as one smooth road. */
const segment = (a, b) => {
  const mid = (b.y - a.y) / 2;
  return `C ${a.x} ${a.y + mid} ${b.x} ${b.y - mid} ${b.x} ${b.y}`;
};

const pathThrough = (points) =>
  points.length ? `M ${points[0].x} ${points[0].y} ` + points.slice(1).map((p, i) => segment(points[i], p)).join(" ") : "";

/** Circle centres relative to the container, re-measured whenever the container (or its text) changes size. */
function useCircleCentres(count) {
  const containerRef = useRef(null);
  const circleRefs = useRef([]);
  const [layout, setLayout] = useState({ width: 0, height: 0, points: [] });

  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const measure = () => {
      const box = container.getBoundingClientRect();
      const points = circleRefs.current.slice(0, count).map((el) => {
        const r = el.getBoundingClientRect();
        return { x: r.left - box.left + r.width / 2, y: r.top - box.top + r.height / 2 };
      });
      setLayout({ width: box.width, height: box.height, points });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(container);
    return () => observer.disconnect();
  }, [count]);

  return { containerRef, circleRefs, layout };
}

const RoadmapCheckpointPath = ({ checkpoints, currentIndex, selectedIndex, onSelect }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  const { containerRef, circleRefs, layout } = useCircleCentres(checkpoints.length);
  const { points } = layout;
  // Solid part: up to the current checkpoint (everything when all are done)
  const reached = currentIndex < 0 ? points.length : currentIndex + 1;

  return (
    <div ref={containerRef} className="relative w-full py-4" data-testid="interview-roadmap-path">
      {layout.width > 0 && points.length > 1 && (
        <svg
          className="pointer-events-none absolute inset-0"
          width={layout.width}
          height={layout.height}
          viewBox={`0 0 ${layout.width} ${layout.height}`}
          aria-hidden="true"
        >
          <path
            d={pathThrough(points)}
            fill="none"
            className="stroke-primary-300 dark:stroke-primary-700"
            strokeWidth="5"
            strokeDasharray="1 13"
            strokeLinecap="round"
          />
          {reached > 1 && (
            <path
              d={pathThrough(points.slice(0, reached))}
              fill="none"
              className="stroke-primary"
              strokeWidth="6"
              strokeLinecap="round"
            />
          )}
        </svg>
      )}

      <ol className="relative flex flex-col gap-14">
        {checkpoints.map((cp, i) => {
          const pct = X_PATTERN[i % X_PATTERN.length];
          const labelOnRight = pct <= 50;
          const selected = i === selectedIndex;
          return (
            <li key={cp.key} className="flex flex-col gap-5">
              {cp.firstOfStage && cp.stageTitle && (
                <p className="relative z-10 text-center">
                  <span className="inline-block max-w-full rounded-full border border-tint-line bg-surface px-4 py-1 text-sm font-bold uppercase tracking-wide text-primary-text">
                    {t("roadmap.stage", { n: cp.stageNumber })} · {cp.stageTitle}
                  </span>
                </p>
              )}
              <div className="relative" style={{ minHeight: CIRCLE }}>
                <button
                  ref={(el) => {
                    circleRefs.current[i] = el;
                  }}
                  type="button"
                  onClick={() => onSelect(i)}
                  aria-pressed={selected}
                  aria-label={t("roadmap.checkpointAria", { n: i + 1, topic: cp.item.topic })}
                  className={cx(
                    "absolute top-0 z-10 flex -translate-x-1/2 items-center justify-center rounded-full text-xl font-extrabold transition-transform focus:outline-none focus-visible:ring-4 focus-visible:ring-primary/40 hover:scale-110",
                    cp.status === "done" ? "bg-primary text-white" : "bg-surface",
                    cp.status === "almost" && "text-primary-text",
                    cp.status === "upcoming" && (cp.isCurrent ? "text-primary-text" : "text-muted"),
                    cp.isCurrent && "shadow-lg",
                    selected && "ring-4 ring-primary/30 ring-offset-2"
                  )}
                  style={{ left: `${pct}%`, width: CIRCLE, height: CIRCLE }}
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
                {/* label beside the circle, in flow: its height sets the row height */}
                <div
                  className={cx("flex flex-col gap-1", labelOnRight ? "items-start text-left" : "items-end text-right")}
                  style={
                    labelOnRight
                      ? { paddingLeft: `calc(${pct}% + ${CIRCLE / 2 + GAP / 2}px)` }
                      : { paddingRight: `calc(${100 - pct}% + ${CIRCLE / 2 + GAP / 2}px)` }
                  }
                >
                  <button
                    type="button"
                    onClick={() => onSelect(i)}
                    tabIndex={-1}
                    title={cp.item.topic}
                    className={cx(
                      "line-clamp-3 break-words text-lg font-semibold leading-6 sm:text-xl sm:leading-7",
                      labelOnRight ? "text-left" : "text-right",
                      selected ? "text-primary-text" : "text-ink"
                    )}
                  >
                    {cp.item.topic}
                  </button>
                  {cp.latestScore !== null && (
                    <span className={cx("text-base font-bold", cp.status === "upcoming" ? "text-warning" : "text-primary-text")}>
                      {num(cp.latestScore)}/10
                    </span>
                  )}
                  {cp.isCurrent && (
                    <span className="mt-1 inline-flex items-center gap-1 whitespace-nowrap rounded-full bg-primary px-3 py-1 text-sm font-bold text-white">
                      <FiMapPin aria-hidden="true" /> {t("roadmap.here")}
                    </span>
                  )}
                </div>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
};

export default RoadmapCheckpointPath;
