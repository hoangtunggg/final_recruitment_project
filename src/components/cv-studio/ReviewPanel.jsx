import { useTranslation } from "react-i18next";
import { Button, Card, Spinner } from "../ui";
import { isContractSupported } from "../../utils/resume-studio/apply-flow";
import InterviewHandoffButton from "./InterviewHandoffButton";
import IssueCard from "./IssueCard";
import ReviewFreshness from "./ReviewFreshness";
import ReviewStatus from "./ReviewStatus";
import SkillMatchTable from "./SkillMatchTable";
import { canApplySuggestion, showSkillTable } from "../../utils/resume-studio/skill-match-model";
import StudioError from "./StudioError";

/**
 * "Gợi ý sửa CV": runs on the SAVED revision only, shows the last suggestions and never a score. Apply buttons exist only
 * when the result belongs to the saved revision and the suggestion contract version is supported. The run button is
 * disabled with a note while the AI service reports `features.review` off.
 */
const ReviewPanel = ({
  review, docFresh, revision, resume, running, error, dirty, canReview, featureEnabled, contractVersion, needsRecheck, isConflictDisabled, handoff, sectionNote, onRun, onApply, onRelogin, onReload,
}) => {
  const { t } = useTranslation("cvStudio");
  const contractOk = isContractSupported(contractVersion);
  const applyAllowed = canApplySuggestion({ docFresh, contractOk });
  const issues = review?.result?.issues ?? [];

  return (
    <Card as="section" padding="sm" aria-labelledby="review-title" data-testid="review-panel">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="review-title" className="text-xl font-bold text-ink">
          {t("review.title")}
        </h2>
        <Button size="sm" variant={review ? "outline" : "primary"} onClick={onRun} disabled={dirty || !canReview || featureEnabled !== true} loading={running} data-testid="review-run">
          {running ? t("review.running") : t(review ? "review.rerun" : "review.run")}
        </Button>
      </div>
      {!review && featureEnabled === true && <p className="mt-2 text-sm text-muted" data-testid="review-quota-note">{t("review.quotaNote")}</p>}
      {featureEnabled === false && <p className="mt-2 text-sm text-muted" data-testid="review-feature-off">{t("review.featureOff")}</p>}
      {dirty && <p className="mt-2 text-sm text-muted">{t("review.onlySaved")}</p>}
      {sectionNote && <p className="mt-2 text-sm text-muted" data-testid="review-section-note">{t("review.sectionNote")}</p>}
      <StudioError error={error} onRelogin={onRelogin} onReload={onReload} className="mt-3" />
      {running && !review && <Spinner />}
      {review && (
        <div className="mt-4 space-y-4">
          <ReviewStatus review={review} needsRecheck={needsRecheck} />
          <ReviewFreshness review={review} revision={revision} disabled={dirty || !canReview || featureEnabled !== true} running={running} onReviewAgain={onRun} />
          <InterviewHandoffButton entry={handoff} />
          {showSkillTable(review) ? (
            <SkillMatchTable result={review.result} resume={resume} applyAllowed={applyAllowed} isConflictDisabled={isConflictDisabled} onApply={onApply} />
          ) : null}
          {!contractOk && issues.some((i) => i.suggestion) && (
            <p role="status" className="rounded-control bg-tint p-2.5 text-sm text-ink" data-testid="contract-unsupported">
              {t("review.versionUnsupported", { version: contractVersion ?? "?" })}
            </p>
          )}
          <div>
            <h3 className="font-bold text-ink">{t("review.issues")}</h3>
            {issues.length === 0 ? (
              <p className="mt-1 text-sm text-muted">{t("review.noIssues")}</p>
            ) : (
              <ul className="mt-2 space-y-3">
                {issues.map((issue) => (
                  <IssueCard
                    key={issue.id}
                    issue={issue}
                    resume={resume}
                    apply={{
                      allowed: applyAllowed,
                      disabledByConflict: isConflictDisabled(issue.suggestion?.conflict_key),
                      onApply,
                    }}
                  />
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Card>
  );
};

export default ReviewPanel;
