import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiEdit3 } from "react-icons/fi";
import { Button } from "../ui";
import { useLocale } from "../../i18n/helpers";
import { studioJobUrl } from "../../utils/resume-studio/jd-model";

/** The chosen library CV was read before: open its newest saved copy (with the job) instead of reading the file again. */
const SavedCopyNotice = ({ copies, jobId }) => {
  const { t } = useTranslation("cvStudio");
  const locale = useLocale();
  const [latest] = copies;
  const stamp = latest.updated_at ?? latest.updatedAt;
  return (
    <div className="mt-4 flex flex-col gap-3 rounded-control border border-tint-line bg-tint p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="saved-copy-notice">
      <div className="min-w-0">
        <p className="font-semibold text-ink">{t("source.savedCopy.title")}</p>
        <p className="mt-1 break-words text-sm text-muted">
          {latest.title}
          {stamp && ` · ${t("documents.updated", { date: new Date(stamp).toLocaleDateString(locale) })}`}
        </p>
        {copies.length > 1 && <p className="mt-1 text-sm text-muted">{t("source.savedCopy.more", { total: copies.length - 1 })}</p>}
      </div>
      <Button as={Link} to={studioJobUrl(jobId, latest.id)} leftIcon={<FiEdit3 aria-hidden="true" />} className="shrink-0" data-testid="saved-copy-open">
        {t(jobId ? "source.savedCopy.openForJob" : "source.savedCopy.open")}
      </Button>
    </div>
  );
};

export default SavedCopyNotice;
