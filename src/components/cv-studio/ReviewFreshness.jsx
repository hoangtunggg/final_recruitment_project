import { useTranslation } from "react-i18next";
import { reviewNotices } from "../../utils/resume-studio/jd-model";
import { Button } from "../ui";

const KEY = { document_stale: "jd.notice.documentStale", jd_stale: "jd.notice.jdStale", jd_unknown: "jd.notice.jdUnknown" };
const TESTID = { document_stale: "review-stale", jd_stale: "jd-stale", jd_unknown: "jd-unknown" };

/** One status line per reason the shown review may be out of date (CV changed / job changed / job not checkable) + "check again". */
const ReviewFreshness = ({ review, revision, disabled, running, onReviewAgain }) => {
  const { t } = useTranslation("cvStudio");
  const notices = reviewNotices(review, revision);
  if (notices.length === 0) return null;
  return (
    <div className="space-y-1" data-testid="review-freshness">
      {notices.map((n) => (
        <p key={n} role="status" className="text-sm text-muted" data-testid={TESTID[n]}>{t(KEY[n])}</p>
      ))}
      <Button size="sm" variant="outline" onClick={onReviewAgain} disabled={disabled} loading={running} data-testid="freshness-review-again">
        {t("jd.notice.reviewAgain")}
      </Button>
    </div>
  );
};

export default ReviewFreshness;
