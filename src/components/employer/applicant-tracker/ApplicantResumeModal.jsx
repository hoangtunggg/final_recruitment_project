import { useEffect, useRef, useState } from "react";
import { FiDownload, FiExternalLink, FiFileText, FiXCircle } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { applicationService } from "../../../services/applicationService";
import { isPreviewable } from "../../../utils/applicant-resume-file";
import { Button, Card, EmptyState, Spinner } from "../../ui";

/** Reads an applicant's CV without downloading it. The object URL lives only while the dialog is open. */
const ApplicantResumeModal = ({ applicant, downloading, onDownloadResume, onClose }) => {
  const { t } = useTranslation("employer");
  const closeRef = useRef(null);
  const [state, setState] = useState({ status: "loading", url: null });

  useEffect(() => {
    const controller = new AbortController();
    let url = null;
    closeRef.current?.focus();
    applicationService
      .getResumeFile(applicant.id, controller.signal)
      .then(({ data, contentType }) => {
        if (controller.signal.aborted) return;
        if (!isPreviewable(contentType)) return setState({ status: "unsupported", url: null });
        // Type set here, not taken from the file: applicant content can never run as a web page on this origin
        url = URL.createObjectURL(new Blob([data], { type: "application/pdf" }));
        // Some browsers (Chrome on Android) have no PDF viewer and would show an empty frame
        setState({ status: navigator.pdfViewerEnabled === false ? "noViewer" : "ready", url });
      })
      .catch(() => {
        if (!controller.signal.aborted) setState({ status: "error", url: null });
      });
    return () => {
      controller.abort();
      if (url) URL.revokeObjectURL(url);
    };
  }, [applicant.id]);

  const title = t("applicants.resumePreview.title", { name: applicant.applicantName });

  return (
    <div
      className="!mt-0 fixed inset-0 z-[80] flex items-center justify-center bg-black/60 p-2 backdrop-blur-sm sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      data-testid="resume-preview"
    >
      <Card padding="none" className="flex h-[94vh] w-full max-w-5xl flex-col overflow-hidden">
        <header className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <h2 className="order-1 min-w-0 flex-1 truncate font-bold text-ink" title={title}>{title}</h2>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="order-2 rounded-control p-1.5 text-muted transition-colors hover:bg-tint hover:text-ink sm:order-3"
            aria-label={t("applicants.resumePreview.close")}
          >
            <FiXCircle className="h-6 w-6" />
          </button>
          <div className="order-3 flex w-full flex-wrap gap-2 sm:order-2 sm:w-auto">
            {state.url && (
              <Button as="a" href={state.url} target="_blank" rel="noreferrer" size="sm" variant="ghost" leftIcon={<FiExternalLink />}>
                {t("applicants.resumePreview.openTab")}
              </Button>
            )}
            <Button size="sm" variant="outline" leftIcon={<FiDownload />} loading={downloading} onClick={() => onDownloadResume(applicant)}>
              {t("applicants.resumePreview.download")}
            </Button>
          </div>
        </header>

        <div className="flex min-h-0 flex-1 items-center justify-center bg-tint">
          {state.status === "loading" && (
            <p role="status" className="flex items-center gap-3 text-sm text-muted"><Spinner size="sm" />{t("applicants.resumePreview.loading")}</p>
          )}
          {state.status === "ready" && <iframe src={`${state.url}#navpanes=0&view=FitH`} title={title} className="h-full w-full bg-white" data-testid="resume-preview-pdf" />}
          {["unsupported", "noViewer", "error"].includes(state.status) && (
            <EmptyState
              className="m-4"
              icon={<FiFileText />}
              title={t(`applicants.resumePreview.${state.status}Title`)}
              description={t(`applicants.resumePreview.${state.status}Text`)}
            />
          )}
        </div>
      </Card>
    </div>
  );
};

export default ApplicantResumeModal;
