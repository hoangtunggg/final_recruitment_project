import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiTrash2 } from "react-icons/fi";
import { Button, Card, Spinner } from "../ui";
import { useLocale } from "../../i18n/helpers";
import { studioJobUrl } from "../../utils/resume-studio/jd-model";
import StudioError from "./StudioError";

/** Saved documents: open or delete (delete asks first). Works with or without consent, so data can always be removed. */
const DocumentsList = ({ jobId, documents, loading, error, onRetry, onDelete }) => {
  const { t } = useTranslation("cvStudio");
  const locale = useLocale();
  return (
    <Card padding="sm" as="section" aria-labelledby="documents-title" data-testid="documents-list">
      <h2 id="documents-title" className="text-xl font-bold text-ink">
        {t("documents.title")}
      </h2>
      {loading && <Spinner />}
      <StudioError error={error} onRetry={onRetry} className="mt-2" />
      {!loading && !error && documents.length === 0 && <p className="mt-2 text-sm text-muted">{t("documents.empty")}</p>}
      <ul className="mt-2 divide-y divide-line">
        {documents.map((d) => {
          const stamp = d.updated_at ?? d.updatedAt;
          return (
            <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 py-2" data-testid="document-row">
              <div className="min-w-0">
                <p className="break-words font-semibold text-ink">{d.title}</p>
                {stamp && <p className="text-xs text-muted">{t("documents.updated", { date: new Date(stamp).toLocaleDateString(locale) })}</p>}
              </div>
              <div className="flex gap-2">
                <Button size="sm" variant="outline" as={Link} to={studioJobUrl(jobId, d.id)} aria-label={t("documents.openAria", { title: d.title })}>
                  {t("documents.open")}
                </Button>
                <Button size="sm" variant="ghost" leftIcon={<FiTrash2 aria-hidden="true" />} onClick={() => onDelete(d)} aria-label={t("documents.deleteAria", { title: d.title })}>
                  {t("documents.delete")}
                </Button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
};

export default DocumentsList;
