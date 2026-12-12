import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import { sectionFresh } from "../../utils/resume-studio/section-review-model";
import { sectionApplyAllowed } from "../../utils/resume-studio/section-tools-model";
import IssueCard from "./IssueCard";
import StudioError from "./StudioError";

/**
 * "Kiểm tra mục này": notes about ONE section of the saved CV. Never a rating: no points, no level.
 * `entry` = {enabled, reason}; `result` = {documentRevision, issues, degraded} | null; click only (nothing runs by itself).
 */
const SectionReview = ({ section, entry, result, error, running, revision, contractOk, onRun, onApply, isConflictDisabled, resume = null }) => {
  const { t } = useTranslation("cvStudio");
  const name = t(`editor.sections.${section}`);
  const fresh = sectionFresh(result, revision);
  const hintId = `sec-${section}-review-hint`;
  const titleId = `sec-${section}-review-title`;
  const allowed = sectionApplyAllowed(result, revision, contractOk);
  const action = running ? t("sectionReview.running") : result && !fresh ? t("sectionReview.again") : t("sectionReview.button");
  return (
    <div className="mb-3 space-y-2" data-testid="section-review">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm" variant="outline" disabled={!entry.enabled} loading={running} onClick={onRun}
          aria-label={t("sectionReview.buttonLabel", { action, section: name })} aria-describedby={hintId}
          data-testid="section-review-button" data-section={section}
        >
          {action}
        </Button>
        <span id={hintId} className="text-xs text-muted">
          {entry.reason ? t(`sectionReview.reason.${entry.reason}`) : t("sectionReview.quotaNote")}
        </span>
      </div>
      <p role="status" aria-live="polite" className="text-sm text-muted">{running ? t("sectionReview.running") : ""}</p>
      <StudioError error={error} />
      {result && (
        <section role="region" aria-labelledby={titleId} className="space-y-2 rounded-control border border-line p-3" data-testid="section-review-result">
          <h3 id={titleId} className="font-bold text-ink">{t("sectionReview.resultTitle")}</h3>
          <p className="text-xs text-muted">{t("sectionReview.noScore")}</p>
          {!fresh && <p className="text-sm text-warning" data-testid="section-review-stale">{t("sectionReview.stale")}</p>}
          {result.degraded && <p className="text-sm text-muted">{t("sectionReview.degraded")}</p>}
          {result.issues.length === 0 ? (
            <p className="text-sm text-muted">{t("sectionReview.noIssues")}</p>
          ) : (
            <ul className="space-y-3">
              {result.issues.map((issue) => (
                <IssueCard
                  key={issue.id} issue={issue} resume={resume} idPrefix={`sec-${section}-`} showImpact={false}
                  apply={{ allowed, disabledByConflict: isConflictDisabled(issue.suggestion?.conflict_key), onApply: (s) => onApply(s, { kind: "section", section }) }}
                />
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
};

export default SectionReview;
