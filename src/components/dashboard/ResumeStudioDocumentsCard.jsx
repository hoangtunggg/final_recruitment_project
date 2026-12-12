import React from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiAlertCircle, FiEdit3, FiFileText, FiInfo } from "react-icons/fi";
import { Button, Card, cx } from "../ui";
import { useLocale } from "../../i18n/helpers";
import { useStudioDocuments } from "../../hooks/useStudioQueries";

const SHOWN = 5; // the full list (with delete) stays on /cv-studio

/**
 * CV Studio inside "CV của tôi": the candidate's studio documents (open only) and the way into the studio. Studio
 * documents are drafts and are never sent to employers, so uploads above stay the only CVs used to apply; the
 * parse / create flows stay on /cv-studio, where the leave guard protects a parse that already used quota.
 * Rendered only when VITE_CV_STUDIO_ENABLED=true (the caller checks the flag).
 */
const ResumeStudioDocumentsCard = () => {
  const { t } = useTranslation("candidate");
  const locale = useLocale();
  const { documents = [], isLoading, error, refetch } = useStudioDocuments();
  // 403 consent_required / 404 disabled: nothing to list yet, the studio page asks for consent itself.
  const status = error?.status;
  const quiet = status === 403 || status === 404;
  const shown = documents.slice(0, SHOWN);

  return (
    <Card padding="sm" as="section" aria-labelledby="resume-studio-title" data-testid="resume-studio-card">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <h2 id="resume-studio-title" className="text-base font-bold text-ink">
            {t("resumes.studio.title")}
          </h2>
          <p className="text-sm text-muted">{t("resumes.studio.subtitle")}</p>
        </div>
        <Button as={Link} to="/cv-studio" size="sm" leftIcon={<FiEdit3 aria-hidden="true" />} data-testid="resume-studio-open">
          {t("resumes.studio.open")}
        </Button>
      </div>
      <p className="mt-3 flex items-start gap-2 rounded-control bg-tint p-2.5 text-[13px] text-muted">
        <FiInfo className="mt-0.5 shrink-0 text-primary-text" aria-hidden="true" />
        {t("resumes.studio.draftNote")}
      </p>

      {isLoading ? (
        <div className="mt-3 h-12 animate-pulse rounded-card bg-tint" aria-hidden="true" />
      ) : error && !quiet ? (
        <p role="alert" className="mt-3 flex flex-wrap items-center gap-2 text-sm text-danger">
          <FiAlertCircle aria-hidden="true" />
          {t("resumes.studio.error")}
          <Button variant="ghost" size="sm" onClick={() => refetch?.()}>
            {t("common.retry")}
          </Button>
        </p>
      ) : shown.length === 0 ? (
        <p className="mt-3 text-sm text-muted">{t("resumes.studio.empty")}</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {shown.map((d) => {
            const stamp = d.updated_at ?? d.updatedAt;
            return (
              <li key={d.id} data-testid="resume-studio-row" className="flex items-center justify-between gap-3 rounded-card border border-line bg-surface p-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span aria-hidden="true" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-tint text-primary-text">
                    <FiFileText />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-semibold text-ink">{d.title}</p>
                    {stamp && <p className="text-xs text-muted">{t("resumes.studio.updated", { date: new Date(stamp).toLocaleDateString(locale) })}</p>}
                  </div>
                </div>
                <Link
                  to={`/cv-studio/${encodeURIComponent(d.id)}`}
                  aria-label={t("resumes.studio.openDocAria", { title: d.title })}
                  className={cx(
                    "inline-flex min-h-9 shrink-0 items-center rounded-pill border border-line px-4 text-sm font-semibold text-ink transition-colors",
                    "hover:border-primary-500 hover:text-primary-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary-500"
                  )}
                >
                  {t("resumes.studio.openDoc")}
                </Link>
              </li>
            );
          })}
          {documents.length > SHOWN && (
            <li>
              <Link to="/cv-studio" className="text-sm font-semibold text-primary-text hover:underline">
                {t("resumes.studio.seeAll", { n: documents.length })}
              </Link>
            </li>
          )}
        </ul>
      )}
    </Card>
  );
};

export default ResumeStudioDocumentsCard;
