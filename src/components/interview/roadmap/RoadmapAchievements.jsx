// "Đã đạt được" block of the roadmap page (spec 016 US6 scenario 4): confirmed checkpoints with the interview that
// proved them, topics already strong in the latest interview, and topics that improved. Each row links to its evidence.
import { FiAward, FiCheckCircle, FiTrendingUp } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { PASS_SCORE } from "./roadmap-checkpoints";
import { Badge } from "../../ui";

const sessionHref = (sessionId) => `/interview/history/${encodeURIComponent(sessionId)}`;

const formatDate = (value) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date.toLocaleDateString() : "";
};

const Group = ({ icon, title, hint, children, testId }) => (
  <section className="mt-6 first:mt-0" data-testid={testId}>
    <h3 className="flex items-center gap-2 text-xl font-bold">
      {icon}
      {title}
    </h3>
    {hint && <p className="mt-1 text-base text-muted">{hint}</p>}
    <ul className="mt-3 space-y-3">{children}</ul>
  </section>
);

const Row = ({ title, sessionId, children }) => {
  const { t } = useTranslation("interview");
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 text-lg">
      <span className="font-semibold">{title}</span>
      <span className="flex flex-wrap items-center gap-3">
        {children}
        {sessionId && (
          <Link to={sessionHref(sessionId)} className="text-primary-text underline underline-offset-4">
            {t("roadmap.achievements.evidence")}
          </Link>
        )}
      </span>
    </li>
  );
};

const RoadmapAchievements = ({ achievements }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  const { confirmed, strong, improved, closest } = achievements;
  const nothing = !confirmed.length && !strong.length && !improved.length;

  return (
    <div className="rounded-[16px] border border-tint-line bg-surface px-6 py-7 sm:px-9" data-testid="interview-roadmap-achievements">
      <h2 className="mb-5 text-2xl font-bold">{t("roadmap.achievements.title")}</h2>
      {nothing && (
        <p className="text-lg">
          {t("roadmap.achievements.none", { pass: num(PASS_SCORE) })}
          {closest && ` ${t("roadmap.achievements.closest", { topic: closest.title, score: num(closest.score) })}`}
        </p>
      )}
      {confirmed.length > 0 && (
        <Group
          icon={<FiCheckCircle aria-hidden="true" className="text-success" />}
          title={t("roadmap.achievements.confirmed")}
          hint={t("roadmap.achievements.confirmedHint")}
          testId="interview-roadmap-confirmed"
        >
          {confirmed.map((c) => (
            <Row key={c.key} title={c.title} sessionId={c.sessionId}>
              {c.score !== null && <Badge tone="success">{num(c.score)}/10</Badge>}
              {formatDate(c.startedAt) && <span className="text-muted">{formatDate(c.startedAt)}</span>}
            </Row>
          ))}
        </Group>
      )}
      {strong.length > 0 && (
        <Group
          icon={<FiAward aria-hidden="true" className="text-primary-text" />}
          title={t("roadmap.achievements.strong")}
          hint={t("roadmap.achievements.strongHint", { pass: num(PASS_SCORE) })}
          testId="interview-roadmap-strong"
        >
          {strong.map((s) => (
            <Row key={s.key} title={s.title} sessionId={s.sessionId}>
              <Badge tone="success">{num(s.score)}/10</Badge>
            </Row>
          ))}
        </Group>
      )}
      {improved.length > 0 && (
        <Group
          icon={<FiTrendingUp aria-hidden="true" className="text-primary-text" />}
          title={t("roadmap.achievements.improved")}
          testId="interview-roadmap-improved"
        >
          {improved.map((i) => (
            <Row key={i.key} title={i.title} sessionId={i.sessionId}>
              <span className="font-bold">
                {num(i.from)} → {num(i.to)}
              </span>
              <span className="text-muted">{t("roadmap.achievements.overSessions", { n: i.sessions })}</span>
            </Row>
          ))}
        </Group>
      )}
    </div>
  );
};

export default RoadmapAchievements;
