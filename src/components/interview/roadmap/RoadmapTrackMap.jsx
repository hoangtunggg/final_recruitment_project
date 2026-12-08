// "Toàn cảnh track" on the roadmap page (spec 016, US6): every topic of the track, grouped by category, coloured by
// where the candidate stands across all interviews (passed / almost / needs work / not interviewed yet). Topics on the
// current improvement plan carry a flag. Untested topics show how often job postings ask for them; they are never
// shown as weak. Replaces the old "check next session" list, which only covered a few untested skills.
import { FiFlag, FiGrid } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { cx } from "../../ui";
import { PASS_SCORE } from "./roadmap-checkpoints";

const CHIP = {
  done: "border-success/40 bg-success/10",
  almost: "border-primary/40 bg-primary/10",
  work: "border-warning/50 bg-warning/10",
  untested: "border-dashed border-tint-line bg-surface text-muted",
};
const DOT = { done: "bg-success", almost: "bg-primary", work: "bg-warning", untested: "border border-muted" };
const STATUSES = ["done", "almost", "work", "untested"];

const TopicChip = ({ topic }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  const percent = topic.marketShare ? Math.round(topic.marketShare * 100) : 0;
  return (
    <li
      className={cx("flex items-center gap-2 rounded-xl border px-3 py-2 text-base", CHIP[topic.status])}
      data-testid="interview-roadmap-track-topic"
      data-status={topic.status}
    >
      <span className={cx("h-2.5 w-2.5 shrink-0 rounded-full", DOT[topic.status])} aria-hidden="true" />
      <span className="font-semibold">{topic.title}</span>
      {topic.latestScore !== null && <span className="font-bold">{num(topic.latestScore)}</span>}
      {topic.status === "untested" && percent > 0 && (
        <span className="text-sm">{t("report.skillMarketShare", { percent })}</span>
      )}
      {topic.cvClaimed && <span className="text-sm text-warning">{t("roadmap.trackMap.cvClaimed")}</span>}
      {topic.inPlan && (
        <FiFlag className="shrink-0 text-primary-text" aria-label={t("roadmap.trackMap.inPlan")} title={t("roadmap.trackMap.inPlan")} />
      )}
    </li>
  );
};

const RoadmapTrackMap = ({ map }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  if (!map || map.counts.total === 0) return null;
  const { counts } = map;

  return (
    <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 sm:px-9" data-testid="interview-roadmap-track-map">
      <h2 className="flex items-center gap-2 text-2xl font-bold">
        <FiGrid aria-hidden="true" className="text-primary-text" />
        {t("roadmap.trackMap.title")}
      </h2>
      <p className="mt-1 text-lg">
        {t("roadmap.trackMap.summary", { done: counts.done, total: counts.total, untested: counts.untested })}
      </p>
      <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-base text-muted">
        {STATUSES.map((status) => (
          <li key={status} className="flex items-center gap-2">
            <span className={cx("h-2.5 w-2.5 rounded-full", DOT[status])} aria-hidden="true" />
            {t(`roadmap.trackMap.status.${status}`, { pass: num(PASS_SCORE) })}
          </li>
        ))}
        <li className="flex items-center gap-2">
          <FiFlag aria-hidden="true" className="text-primary-text" /> {t("roadmap.trackMap.inPlan")}
        </li>
      </ul>
      {!map.complete && <p className="mt-3 text-base text-muted">{t("roadmap.trackMap.partial")}</p>}

      <div className="mt-5 space-y-5">
        {map.groups.map((group) => (
          <section key={group.category || "all"}>
            {group.category && <h3 className="mb-2 text-lg font-bold text-primary-text">{group.category}</h3>}
            <ul className="flex flex-wrap gap-2">
              {group.topics.map((topic) => (
                <TopicChip key={topic.key} topic={topic} />
              ))}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
};

export default RoadmapTrackMap;
