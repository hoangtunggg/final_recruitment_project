import { useTranslation } from "react-i18next";
import { Badge, Button } from "../ui";
import { impactPoints, issueSuggestion } from "../../utils/resume-studio/review-model";
import { issueLocation, issueTarget } from "../../utils/resume-studio/issue-location";
import { focusEditorTarget } from "../../utils/resume-studio/focus-editor-target";

const SEVERITY_TONE = { high: "danger", medium: "warning", low: "neutral" };

/**
 * One review issue: message, severity (as text), best-case impact, the CV quote it is about, and the apply button.
 * `idPrefix` keeps DOM ids unique when a second list of issues is on the page; `showImpact={false}` hides the points line.
 * `apply` = {allowed (saved revision, contract 1.0), disabledByConflict, onApply(suggestion)}.
 * `resume` (the CV in the editor) lets the card say where the issue is ("Kinh nghiệm 2 › Gạch đầu dòng 3") and jump there.
 */
const IssueCard = ({ issue, apply, resume = null, idPrefix = "", showImpact = true }) => {
  const { t } = useTranslation("cvStudio");
  const suggestion = issueSuggestion(issue);
  const points = showImpact ? impactPoints(issue) : 0;
  const where = issueLocation(issueTarget(issue), resume);
  const whereParts = where
    ? [
        where.itemIndex ? t(`editor.itemN.${where.section}`, { n: where.itemIndex, defaultValue: t(`editor.sections.${where.section}`) }) : t(`editor.sections.${where.section}`, { defaultValue: where.section }),
        where.bulletIndex ? t("editor.bulletN", { n: where.bulletIndex }) : null,
      ].filter(Boolean)
    : [];
  const goThere = () => focusEditorTarget({ section: where.section, itemId: where.itemId, bulletId: where.bulletId, flash: true });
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
      {where && (
        <p className="mt-2 text-xs font-semibold text-primary-text" data-testid="issue-location">
          {t("review.location", { place: whereParts.join(" › ") })}
        </p>
      )}
      <p className="mt-1 text-ink">{issue.message}</p>
      {issue.evidence && (
        <blockquote className="mt-2 border-l-4 border-tint-line pl-3 text-sm text-muted">
          <span className="sr-only">{t("review.evidence")}: </span>
          {issue.evidence}
        </blockquote>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {where && (
          <Button size="sm" variant={suggestion && apply.allowed ? "ghost" : "outline"} onClick={goThere} data-testid="issue-go-to">
            {t("review.goTo")}
          </Button>
        )}
        {suggestion && apply.allowed && (
          <Button size="sm" variant="outline" disabled={apply.disabledByConflict} onClick={() => apply.onApply(suggestion)} data-testid="apply-button">
            {t("apply.button")}
          </Button>
        )}
        {suggestion && apply.allowed && apply.disabledByConflict && <span className="text-xs text-muted">{t("apply.disabledApplied")}</span>}
        {!suggestion && <span className="text-xs text-muted">{t(where ? "review.fixYourself" : "review.suggestionUnavailable")}</span>}
      </div>
    </li>
  );
};

export default IssueCard;
