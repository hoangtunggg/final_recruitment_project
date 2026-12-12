import { useTranslation } from "react-i18next";
import { formatClock } from "./interview-format";

/**
 * One quiet line under the mic: "Câu 3 · Chủ đề 2/5 · còn 12:40", so the candidate sees where they are without
 * looking back up at the session bar. Only parts the session really knows are shown (the turn number arrives with each
 * question, the topic count with the plan, the clock once the interview runs); nothing at all before that.
 */
const InterviewWhereNowLine = ({ progress, remainingSeconds }) => {
  const { t } = useTranslation("interview");
  const parts = [
    progress?.turnNumber ? t("question.turnN", { n: progress.turnNumber }) : "",
    progress?.total ? t("question.progress", { index: progress.index, total: progress.total }) : "",
    remainingSeconds != null ? t("question.timeLeft", { time: formatClock(remainingSeconds) }) : "",
  ].filter(Boolean);
  if (!parts.length) return null;
  return (
    <p className="text-center text-sm font-semibold tabular-nums text-muted" data-testid="interview-where-now">
      {parts.join(" · ")}
    </p>
  );
};

export default InterviewWhereNowLine;
