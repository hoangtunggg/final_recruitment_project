import { useTranslation } from "react-i18next";
import { Badge, Button } from "../ui";
import { impactPoints, issueSuggestion } from "../../utils/resume-studio/review-model";

const SEVERITY_TONE = { high: "danger", medium: "warning", low: "neutral" };

/**
 * One review issue: message, severity (as text), best-case impact, the CV quote it is about, and the apply button.
 * `idPrefix` keeps DOM ids unique when a second list of issues is on the page; `showImpact={false}` hides the points line.
 * `apply` = {allowed (saved revision, contract 1.0), disabledByConflict, onApply(suggestion)}.
 */
const IssueCard = ({ issue, apply, idPrefix = "", showImpact = true }) => {
  const { t } = useTranslation("cvStudio");
  const suggestion = issueSuggestion(issue);
  const points = showImpact ? impactPoints(issue) : 0;
  return (
    <li
      id={`${idPrefix}issue-${issue.id}`} tabIndex={-1} className="rounded-card border border-line bg-surface p-3 focus:outline-none focus-visible:shadow-focus" data-testid="issue-card"
      data-target-section={suggestion?.target?.section} data-target-item={suggestion?.target?.item_id} data-target-bullet={suggestion?.target?.bullet_id}
    >
      <div className="flex flex-wrap items-center gap-2">
        <Badge size="sm" tone={SEVERITY_TONE[issue.severity] ?? "neutral"}>
          {t(`review.severity.${issue.severity}`, { defaultValue: issue.severity })}
        </Badge>
        {points > 0 && <span className="text-xs text-muted">{t("review.impact", { points })}</span>}
      </div>
      <p className="mt-2 text-ink">{issue.message}</p>
      {issue.evidence && (
        <blockquote className="mt-2 border-l-4 border-tint-line pl-3 text-sm text-muted">
          <span className="sr-only">{t("review.evidence")}: </span>
          {issue.evidence}
        </blockquote>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {suggestion && apply.allowed && (
          <Button size="sm" variant="outline" disabled={apply.disabledByConflict} onClick={() => apply.onApply(suggestion)} data-testid="apply-button">
            {t("apply.button")}
          </Button>
        )}
        {suggestion && apply.allowed && apply.disabledByConflict && <span className="text-xs text-muted">{t("apply.disabledApplied")}</span>}
        {!suggestion && <span className="text-xs text-muted">{t("review.suggestionUnavailable")}</span>}
      </div>
    </li>
  );
};

export default IssueCard;
