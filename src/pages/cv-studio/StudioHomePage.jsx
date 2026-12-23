// /cv-studio: consent -> choose a CV -> confirm what was read -> document. Also lists saved documents (open / delete).
import { useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useFeatureFlags } from "../../components/cv-studio/cv-studio-flag";
import ConfirmDialog from "../../components/cv-studio/ConfirmDialog";
import ConsentPanel, { ConsentStatus } from "../../components/cv-studio/ConsentPanel";
import DocumentsList from "../../components/cv-studio/DocumentsList";
import NewResumeStart from "../../components/cv-studio/NewResumeStart";
import ParseConfirmation from "../../components/cv-studio/ParseConfirmation";
import SourcePicker from "../../components/cv-studio/SourcePicker";
import StudioError from "../../components/cv-studio/StudioError";
import StudioHeader from "../../components/cv-studio/StudioHeader";
import { Spinner } from "../../components/ui";
import { useStudioCapabilities, useStudioConsent, useStudioDocuments, useStudioQuota } from "../../hooks/useStudioQueries";
import useHandoffConsent from "../../hooks/useHandoffConsent";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import useLeaveGuard from "../../hooks/useLeaveGuard";
import useStudioJob from "../../hooks/useStudioJob";
import useStudioParse from "../../hooks/useStudioParse";
import { homeHandoffEnabled, homeHandoffGranted } from "../../utils/interview-handoff/handoff-wiring";
import { createEmptyDocument, homeView } from "../../utils/resume-studio/create-empty-resume";
import { jdAvailableFrom, jobIdIfAvailable, parseJobIdParam, studioJobUrl } from "../../utils/resume-studio/jd-model";
import { originalPreviewKind } from "../../utils/resume-studio/original-file-preview";

const StudioHomePage = () => {
  const { t, i18n } = useTranslation("cvStudio");
  const uiLanguage = i18n.resolvedLanguage?.startsWith("en") ? "en" : "vi";
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const relogin = useInterviewUnauthorizedRedirect();
  const { CV_STUDIO_JD_ENABLED, INTERVIEW_HANDOFF_ENABLED } = useFeatureFlags();
  const consent = useStudioConsent();
  const granted = consent.consent?.granted === true;
  const capabilities = useStudioCapabilities(granted);
  const handoffConsent = useHandoffConsent(homeHandoffEnabled({ flag: INTERVIEW_HANDOFF_ENABLED, granted }));
  const handoffGranted = homeHandoffGranted({ flag: INTERVIEW_HANDOFF_ENABLED, consent: handoffConsent.consent });
  const quota = useStudioQuota(granted);
  const documents = useStudioDocuments();
  const flow = useStudioParse();
  // Same availability check as the document page: build flag + capabilities job_check (+ a server turn-off).
  const linkedJobId = parseJobIdParam(params.get("jobId"));
  const { job, jdAvailable } = useStudioJob({ jobId: linkedJobId, jdAvailable: jdAvailableFrom({ flag: CV_STUDIO_JD_ENABLED, capabilities: capabilities.data }) }); // title for the banner only
  const jobId = jobIdIfAvailable(linkedJobId, jdAvailable);
  const [parsed, setParsedState] = useState(null); // {response, sourceResumeId, name, original: {file, url}}
  // The original file's object URL lives exactly as long as `parsed`: every replace / clear goes through here and revokes it.
  const setParsed = (next) => setParsedState((prev) => { if (prev?.original?.url) URL.revokeObjectURL(prev.original.url); return next; });
  const [confirm, setConfirm] = useState(null);
  useLeaveGuard(Boolean(parsed), t("confirm.leave")); // a parse used quota: do not lose it silently
  const close = () => setConfirm(null);
  const ask = (request) => setConfirm({ ...request, onOk: async () => { close(); await request.run(); } });

  const parse = async ({ file, sourceResumeId }) => {
    flow.resetCreate(); // an old error of the "Tạo CV mới" card does not follow into this parse
    try {
      const response = await flow.parseFile(file);
      const url = ["pdf", "image"].includes(originalPreviewKind(file)) ? URL.createObjectURL(file) : null;
      setParsed({ response, sourceResumeId, name: file.name.replace(/\.[^.]+$/, ""), original: { file, url } });
    } catch {
      /* parseError is shown by the picker */
    }
  };
  const save = async ({ title, content }) => {
    try {
      const created = await flow.createDocument({ title, sourceResumeId: parsed.sourceResumeId, content, extractionInfo: parsed.response.extraction_info });
      if (parsed.original?.url) URL.revokeObjectURL(parsed.original.url); // leaving the screen: the preview is no longer needed
      navigate(studioJobUrl(jobId, created.id));
    } catch {
      /* createError is shown below the form */
    }
  };

  // "Tạo CV mới": an empty CV, created at once (no AI call, no daily use).
  const createEmpty = async (values) => {
    try {
      const created = await createEmptyDocument(flow.createDocument, values);
      navigate(studioJobUrl(jobId, created.id));
    } catch {
      /* createError is shown on the card */
    }
  };

  const view = homeView({
    consentLoading: consent.isLoading, consentError: consent.error, capabilitiesError: capabilities.error, granted, parsing: flow.parsing, parsed: Boolean(parsed),
  });
  return (
    <div>
      <StudioHeader title={t("page.title")} lead={t("page.lead")} />
      {jobId && (
        <p role="status" className="mb-4 rounded-control bg-tint p-3 text-sm text-ink" data-testid="studio-job-context">
          {job?.title ? t("jd.context", { title: job.title, company: job.company ?? "" }) : t("jd.contextNoTitle")}
        </p>
      )}
      <div className="space-y-5">
        {view.branch === "loading" ? (
          <Spinner />
        ) : view.branch === "error" ? (
          <StudioError error={consent.error} onRetry={() => { consent.refetch(); capabilities.refetch?.(); }} onRelogin={relogin} />
        ) : view.branch === "granted" ? (
          <>
            <ConsentStatus
              consent={consent.consent}
              revoking={consent.revoking}
              onRevoke={() => ask({ title: t("consent.revoke"), text: t("consent.revokeConfirm"), okLabel: t("consent.revoke"), run: () => consent.revoke().then(() => setParsed(null)) })}
              handoff={handoffGranted ? { consent: handoffConsent.consent, revoking: handoffConsent.revoking, onRevoke: () => ask({ title: t("consent.handoffRevoke"), text: t("handoff.consent.points.withdraw"), okLabel: t("consent.handoffRevoke"), run: () => handoffConsent.revoke().catch(() => {}) }) } : null}
              onDeleteAll={() => ask({ title: t("consent.deleteAll"), text: t("consent.deleteAllConfirm"), okLabel: t("consent.deleteAll"), danger: true, run: documents.deleteAll })}
            />
            <StudioError error={handoffConsent.revokeError} />
            {parsed ? (
              <ParseConfirmation
                parsed={parsed.response} defaultTitle={parsed.name} original={parsed.original} saving={flow.creating} error={flow.createError}
                onSave={save} onCancel={() => { setParsed(null); flow.resetCreate(); }}
              />
            ) : (
              <>
                {view.capabilitiesError && <StudioError error={view.capabilitiesError} onRetry={() => capabilities.refetch?.()} onRelogin={relogin} />}
                {view.showPicker && (
                  <SourcePicker
                    capabilities={capabilities.data} quota={quota.quota} parsing={flow.parsing} error={flow.parseError}
                    onParse={parse} onCancel={flow.cancelParse} onRetry={flow.resetParse} preselectResumeId={params.get("resumeId") ?? undefined}
                    documents={documents.isLoading || documents.error ? undefined : documents.documents} jobId={jobId}
                  />
                )}
                {view.showNewCv && <NewResumeStart uiLanguage={uiLanguage} creating={flow.creating} error={flow.createError} onCreate={createEmpty} onRelogin={relogin} />}
              </>
            )}
          </>
        ) : (
          <ConsentPanel consent={consent.consent} grant={consent.grant} granting={consent.granting} error={consent.mutationError} onRetry={consent.refetch} />
        )}
        {!parsed && (
          <DocumentsList
            jobId={jobId}
            documents={documents.documents} loading={documents.isLoading} error={documents.error ?? documents.deleteError} onRetry={documents.refetch}
            onDelete={(d) => ask({ title: t("documents.delete"), text: t("documents.deleteConfirm"), okLabel: t("documents.delete"), danger: true, run: () => documents.deleteOne(d.id) })}
          />
        )}
      </div>
      <ConfirmDialog request={confirm} onCancel={close} />
    </div>
  );
};

export default StudioHomePage;
