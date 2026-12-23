import { useTranslation } from "react-i18next";
import { Badge } from "../ui";
import { hasJobBasis, isDegraded } from "../../utils/resume-studio/review-model";

/**
 * How far the suggestions can be trusted: with or without a job, whether the fallback ran (degraded) and whether the CV changed
 * since. CV Studio shows no score: the fit score belongs to the job page, and a second one computed differently would contradict it.
 */
const ReviewStatus = ({ review, needsRecheck }) => {
  const { t } = useTranslation("cvStudio");
  const { result } = review;
  return (
    <div className="space-y-2" data-testid="review-status">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="neutral">{hasJobBasis(result) ? t("review.basisWithJd") : t("review.basisWithoutJd")}</Badge>
        {needsRecheck && (
          <Badge tone="warning" data-testid="needs-recheck">
            {t("review.needsRecheck")}
          </Badge>
        )}
        {isDegraded(review) && <Badge tone="warning">{t("review.degradedBadge")}</Badge>}
      </div>
      {isDegraded(review) && <p className="text-sm text-warning">{t("review.degraded")}</p>}
      {needsRecheck && <p className="text-sm text-muted">{t("review.needsRecheckHint")}</p>}
    </div>
  );
};

export default ReviewStatus;
