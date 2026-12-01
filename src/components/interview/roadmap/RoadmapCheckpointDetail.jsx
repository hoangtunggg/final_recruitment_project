// Detail card of the selected checkpoint, in reading size: what to do, practice questions, when it counts as done and
// where to read. Status badges up top; one button to practise again. No small print.
import { FiBookOpen, FiCheckCircle, FiPlay } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { ALMOST_SCORE, PASS_SCORE } from "./roadmap-checkpoints";
import { safeHttpUrl } from "../interview-format";
import { Badge, Button } from "../../ui";

const STATUS_TONE = { done: "success", almost: "primary", upcoming: "warning" };

/** One bar per interview of this topic (oldest first) on the 0–10 scale, with the pass mark drawn across. */
const ScoreHistory = ({ history }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  const passPct = (PASS_SCORE / 10) * 100;
  return (
    <ul className="space-y-3" data-testid="interview-roadmap-topic-history">
      {history.map((entry, index) => {
        const pct = Math.max(2, Math.min(100, (entry.score / 10) * 100));
        const passed = entry.score >= PASS_SCORE;
        return (
          <li key={entry.session_id} className="flex items-center gap-4 text-lg">
            <span className="w-20 shrink-0 font-semibold">{t("roadmap.sessionN", { n: index + 1 })}</span>
            <span className="relative h-4 flex-1 rounded-full bg-tint" aria-hidden="true">
              <span
                className={`absolute inset-y-0 left-0 rounded-full ${passed ? "bg-success" : entry.score >= ALMOST_SCORE ? "bg-primary" : "bg-warning"}`}
                style={{ width: `${pct}%` }}
              />
              <span className="absolute -inset-y-1 w-0.5 bg-ink/60" style={{ left: `${passPct}%` }} />
            </span>
            <span className="w-16 shrink-0 text-right font-bold">{num(entry.score)}</span>
          </li>
        );
      })}
      <li className="text-lg text-muted">{t("roadmap.passMark", { score: num(PASS_SCORE) })}</li>
    </ul>
  );
};

const Section = ({ title, children }) => (
  <section className="mt-6">
    <h3 className="mb-2 text-lg font-bold text-primary-text">{title}</h3>
    {children}
  </section>
);

const Bullets = ({ items }) => (
  <ul className="list-disc space-y-2 pl-6 text-lg leading-8">
    {items.map((text, index) => (
      <li key={index}>{text}</li>
    ))}
  </ul>
);

const RoadmapCheckpointDetail = ({ checkpoint, total }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  if (!checkpoint) return null;
  const { item } = checkpoint;
  const practice = (item.practice || []).map((p) => (typeof p === "string" ? p : p?.question)).filter(Boolean);
  const resources = (item.resources || []).filter((r) => r?.title);

  return (
    <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 sm:px-9" data-testid="interview-roadmap-detail">
      <p className="text-base font-bold uppercase tracking-wide text-primary-text">
        {t("roadmap.checkpoint", { n: checkpoint.index + 1, total })}
        {checkpoint.stageTitle && ` · ${t("roadmap.stage", { n: checkpoint.stageIndex + 1 })}`}
      </p>
      <h2 className="mt-2 text-3xl font-bold leading-10">{item.topic}</h2>
      <div className="mt-4 flex flex-wrap gap-2">
        {checkpoint.isCurrent && <Badge tone="primary">{t("roadmap.here")}</Badge>}
        <Badge tone={checkpoint.history.length ? STATUS_TONE[checkpoint.status] : "neutral"}>
          {t(`roadmap.status.${checkpoint.history.length ? checkpoint.status : "new"}`)}
        </Badge>
        {item.priority && <Badge tone="primary">{label("report.priority", item.priority)}</Badge>}
      </div>

      {checkpoint.history.length > 0 && (
        <Section title={t("roadmap.historyTitle")}>
          <ScoreHistory history={checkpoint.history} />
        </Section>
      )}
      {item.actions?.length > 0 && (
        <Section title={t("roadmap.todo")}>
          <Bullets items={item.actions} />
        </Section>
      )}
      {practice.length > 0 && (
        <Section title={t("roadmap.practiceQuestions")}>
          <Bullets items={practice} />
        </Section>
      )}
      {resources.length > 0 && (
        <Section title={t("roadmap.resources")}>
          <ul className="space-y-2 text-lg">
            {resources.map((r, index) => {
              const href = safeHttpUrl(r.url);
              return (
                <li key={index} className="flex items-start gap-2">
                  <FiBookOpen className="mt-1.5 shrink-0 text-primary-text" aria-hidden="true" />
                  {href ? (
                    <a href={href} target="_blank" rel="noopener noreferrer" className="text-primary-text underline underline-offset-4">
                      {r.title}
                    </a>
                  ) : (
                    <span>{r.title}</span>
                  )}
                </li>
              );
            })}
          </ul>
        </Section>
      )}
      {item.done_when && (
        <div className="mt-6 flex items-start gap-3 rounded-xl bg-tint px-4 py-3 text-lg">
          <FiCheckCircle className="mt-1.5 shrink-0 text-primary-text" aria-hidden="true" />
          <span>{item.done_when}</span>
        </div>
      )}

      <Button as={Link} to="/interview" size="lg" className="mt-7" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-roadmap-practice">
        {t("roadmap.practiceTopic")}
      </Button>
    </div>
  );
};

export default RoadmapCheckpointDetail;
