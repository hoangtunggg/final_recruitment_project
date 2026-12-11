import { useTranslation } from "react-i18next";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import ReportFoldout from "./ReportFoldout";
import { ReportChip } from "./report-parts";
import { scoreTone } from "../interview-score-bands";

/**
 * Review of every question, folded by default (opened on demand under the summary and the score bars), numbered by
 * turn_number like the AI-written text ("ở câu 3"): the question,
 * what the candidate said (kept by the page, matched by turn number), its score and the interviewer's comment.
 */
const ReportTurnDetails = ({ reportTurns, answers }) => {
  const { t } = useTranslation("interview");
  const num = useInterviewNumber();
  if (!reportTurns.length) return null;
  const mine = Object.fromEntries((answers || []).map((turn) => [turn.turn_number, turn]));

  return (
    <ReportFoldout title={t("report.turnDetails", { total: reportTurns.length })} testId="interview-turn-details">
      <ol className="space-y-3">
        {reportTurns.map((turn) => {
          const answer = mine[turn.turn_number];
          const score = answer?.evaluation?.turn_score_10;
          return (
            <li key={turn.turn_number} className="rounded-card border border-tint-line bg-tint/40 p-4 font-normal">
              <p className="text-sm font-semibold text-primary-text">{t("report.questionN", { n: turn.turn_number })}</p>
              <p className="mt-1 font-medium">{turn.question}</p>
              {answer?.answer && (
                <p className="mt-2 border-l-2 border-primary-500/40 pl-3 text-muted">
                  <span className="font-semibold">{t("report.yourAnswer")}</span> {answer.answer}
                </p>
              )}
              <p className="mt-2">
                {score != null && <ReportChip soft tone={scoreTone(score) || undefined}>{num(score)}/10</ReportChip>} {turn.comment}
              </p>
            </li>
          );
        })}
      </ol>
    </ReportFoldout>
  );
};

export default ReportTurnDetails;
