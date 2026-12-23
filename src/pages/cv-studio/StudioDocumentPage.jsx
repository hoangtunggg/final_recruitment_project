// One saved CV: editor (left), review + apply + undo or the live A4 preview (right), print view. The draft lives in memory only.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ApplyNotice from "../../components/cv-studio/ApplyNotice";
import ConfirmDialog from "../../components/cv-studio/ConfirmDialog";
import { useFeatureFlags } from "../../components/cv-studio/cv-studio-flag";
import ConflictBanner from "../../components/cv-studio/ConflictBanner";
import NewResumeGuide from "../../components/cv-studio/NewResumeGuide";
import DocumentToolbar from "../../components/cv-studio/DocumentToolbar";
import HintsBar from "../../components/cv-studio/HintsBar";
import JobSourcePicker from "../../components/cv-studio/JobSourcePicker";
import LivePreviewPane from "../../components/cv-studio/LivePreviewPane";
import StudioPaneSwitch from "../../components/cv-studio/StudioPaneSwitch";
import PrintView from "../../components/cv-studio/PrintView";
import ResumeEditor from "../../components/cv-studio/ResumeEditor";
import OriginalFitCard from "../../components/cv-studio/OriginalFitCard";
import ReviewPanel from "../../components/cv-studio/ReviewPanel";
import RewriteDialog from "../../components/cv-studio/RewriteDialog";
import StudioError from "../../components/cv-studio/StudioError";
import StudioHeader from "../../components/cv-studio/StudioHeader";
import SuggestionDialog from "../../components/cv-studio/SuggestionDialog";
import UseForApplying from "../../components/cv-studio/UseForApplying";
import { Spinner } from "../../components/ui";
import useCvForApplying from "../../hooks/useCvForApplying";
import useLeaveGuard from "../../hooks/useLeaveGuard";
import useStudioDocument from "../../hooks/useStudioDocument";
import { useStudioCapabilities, useStudioConsent } from "../../hooks/useStudioQueries";
import useStudioHints from "../../hooks/useStudioHints";
import useOriginalFit from "../../hooks/useOriginalFit";
import useStudioReview from "../../hooks/useStudioReview";
import useStudioJob from "../../hooks/useStudioJob";
import useSectionTools from "../../hooks/useSectionTools";
import useSuggestionFlow from "../../hooks/useSuggestionFlow";
import useInterviewUnauthorizedRedirect from "../../hooks/useInterviewUnauthorizedRedirect";
import { featureOn, isContractSupported } from "../../utils/resume-studio/apply-flow";
import { isManualDocument } from "../../utils/resume-studio/create-empty-resume";
import { staleActionOf } from "../../utils/resume-studio/apply-notice-model";
import { hintViews, hintsEntry } from "../../utils/resume-studio/hints-model";
import { isGranted, reviewAgainState } from "../../utils/resume-studio/section-tools-model";
import { shownBulletSuggestion } from "../../utils/resume-studio/bullet-suggestion";
import { bulletIdsOf } from "../../utils/resume-studio/editor-model";
import { invalidFieldRef, isTitleValid } from "../../utils/resume-studio/invalid-field";
import { handoffEntry } from "../../utils/interview-handoff/handoff-entry";
import { jdAvailableFrom, parseJobIdParam } from "../../utils/resume-studio/jd-model";
import { validateResume } from "../../utils/resume-studio/validate-resume";

const StudioDocumentPage = ({ documentId }) => {
  const { t, i18n } = useTranslation("cvStudio");
  const relogin = useInterviewUnauthorizedRedirect();
  const { CV_STUDIO_HINTS_ENABLED, CV_STUDIO_JD_ENABLED, INTERVIEW_HANDOFF_ENABLED } = useFeatureFlags();
  const doc = useStudioDocument(documentId);
  const applying = useCvForApplying({ doc });
  const capabilities = useStudioCapabilities().data;
  const consent = useStudioConsent().consent;
  const uiLanguage = i18n.resolvedLanguage?.startsWith("en") ? "en" : "vi";
  const [params, setParams] = useSearchParams();
  const [jobId] = useState(() => parseJobIdParam(params.get("jobId"))); // the only JD data allowed in the URL
  const source = useStudioJob({ jobId, jdAvailable: jdAvailableFrom({ flag: CV_STUDIO_JD_ENABLED, capabilities }) });
  const rev = useStudioReview({ documentId, revision: doc.revision, uiLanguage, jd: source.jd, onJdError: source.markServerOff });
  const handoff = handoffEntry({ flag: INTERVIEW_HANDOFF_ENABLED, capabilities, review: rev.review, docFresh: rev.docFresh, dirty: doc.dirty, running: rev.running });
  const jdOn = source.selection.kind !== "none";
  // The job page's comparison of the uploaded file: only until suggestions for this job exist (they judge the edited CV).
  const awaitsReview = source.selection.kind === "job" && !rev.isLoading && !rev.review;
  const originalFit = useOriginalFit({ jobId: awaitsReview ? jobId : null, resumeId: doc.document?.source_resume_id ?? null });
  const contractVersion = capabilities?.contract_version;
  const rewriteOn = capabilities ? featureOn(capabilities, "rewrite") : undefined; // undefined while loading
  const flow = useSuggestionFlow({ applyToDraft: doc.applyToDraft, markApplied: rev.markApplied, contractOk: isContractSupported(contractVersion) });
  const [view, setView] = useState("edit");
  const [pane, setPane] = useState("review"); // right column: "review" (AI review) or "preview" (live A4)
  const [bullet, setBullet] = useState(null); // {target, known}: the bullet whose suggestion is open
  const [confirm, setConfirm] = useState(null);
  const [message, setMessage] = useState(null);

  // The URL mirrors a job selection (and only that); pasted text never goes there.
  const wantsJob = source.selection.kind === "job";
  useEffect(() => {
    if (!capabilities || !jobId || params.has("jobId") === wantsJob) return;
    const next = new URLSearchParams(params);
    if (wantsJob) next.set("jobId", jobId);
    else next.delete("jobId");
    setParams(next, { replace: true });
  }, [capabilities, jobId, wantsJob, params, setParams]);

  useLeaveGuard(doc.dirty, t("editor.leave"));
  const savedIds = useMemo(() => bulletIdsOf(doc.document?.content), [doc.document]);
  const problem = doc.draft ? validateResume(doc.draft.content) : null;
  const invalid = Boolean(doc.draft) && (problem !== null || !isTitleValid(doc.draft.title));
  const invalidRef = problem ? invalidFieldRef(problem.path) : null;
  // A new apply replaces the "undone" message.
  const requestApply = useCallback((suggestion, origin = { kind: "review" }) => { setMessage(null); flow.request(suggestion, { origin }); }, [flow]);
  const tools = useSectionTools({
    documentId, revision: doc.revision, uiLanguage, dirty: doc.dirty, capabilities, consentGranted: isGranted(consent),
    contractOk: isContractSupported(contractVersion), isConflictDisabled: rev.isConflictDisabled, onApply: requestApply,
  });
  const hintsGate = (state) => hintsEntry({
    flag: CV_STUDIO_HINTS_ENABLED, capabilities, consentGranted: isGranted(consent), contractOk: isContractSupported(contractVersion), dirty: doc.dirty, ...state,
  });
  const hints = useStudioHints({ documentId, revision: doc.revision, savedResume: doc.document?.content, enabled: hintsGate({ running: false, serverOff: false }).enabled });
  const hintsBar = hintsGate({ running: hints.running, serverOff: hints.serverOff });
  const reviewAgain = () => {
    const origin = flow.notice?.origin;
    flow.clearNotice();
    if (origin?.kind === "section") tools.rerunSection(origin.section); // same gate as the section's own button
    else rev.runReview();
  };
  const again = reviewAgainState({
    origin: flow.notice?.origin, dirty: doc.dirty, wholeRunning: rev.running, sectionEntry: tools.reviewEntry, sectionRunning: tools.sectionRunning,
  });
  const suggestForBullet = (target) =>
    setBullet({ target, known: shownBulletSuggestion({ review: rev.review, docFresh: rev.docFresh, target, isConflictDisabled: rev.isConflictDisabled }) });
  const undo = useCallback(() => {
    setMessage(null);
    const onUndone = (conflictKey) => rev.unmarkApplied(conflictKey); // the undone suggestion can be applied again
    if (doc.undo({ onUndone }) === "needs_confirm") {
      setConfirm({ title: t("undo.button"), text: t("undo.confirmEdited"), okLabel: t("undo.button"), onOk: () => { doc.undo({ confirmed: true, onUndone }); setMessage(t("undo.done")); setConfirm(null); } });
    } else setMessage(t("undo.done"));
    flow.clearNotice();
  }, [doc, flow, rev, t]);

  if (doc.isLoading || (!doc.draft && !doc.error)) return <div className="flex justify-center py-16"><Spinner size="lg" /></div>;
  if (doc.error) return <StudioError error={doc.error} onRetry={doc.reload} onRelogin={relogin} />;
  const { content } = doc.draft;
  if (view === "print") return <PrintView resume={content} onBack={() => setView("edit")} />;

  return (
    <div className="cv-screen-only">
      <StudioHeader title={doc.draft.title} lead={t("page.lead")} back />
      {/* The preview needs room for an A4 page: the two columns share the width while it is shown. */}
      <div className={pane === "preview" ? "grid gap-5 lg:grid-cols-2" : "grid gap-5 lg:grid-cols-[minmax(0,1fr)_380px]"}>
        <div className="space-y-4">
          {doc.conflict && <ConflictBanner conflict={doc.conflict} localContent={content} onLoadLatest={doc.reload} onDismiss={doc.dismissConflict} />}
          <StudioError error={doc.saveError} onRelogin={relogin} onReload={doc.reload} />
          <DocumentToolbar
            title={doc.draft.title} onTitle={(title) => doc.setDraft((d) => ({ ...d, title }))} revision={doc.revision}
            dirty={doc.dirty} saving={doc.saving} invalid={invalid} invalidRef={invalidRef} titleMissing={!isTitleValid(doc.draft.title)} onSave={doc.save} onPrint={() => setView("print")}
          >
            <UseForApplying flow={applying} disabled={invalid || doc.saving || Boolean(doc.conflict)} jobId={jobId} />
          </DocumentToolbar>
          <HintsBar entry={hintsBar} running={hints.running} error={hints.error} result={hints.result} onRun={hints.run} onRelogin={relogin} />
          {isManualDocument(doc.document) && <NewResumeGuide content={content} onPreview={() => setView("print")} />}
          {rewriteOn === false && <p className="text-sm text-muted" data-testid="rewrite-feature-off">{t("rewrite.featureOff")}</p>}
          <ResumeEditor
            value={content}
            onChange={(next) => doc.setDraft((d) => ({ ...d, content: next }))}
            rewrite={isContractSupported(contractVersion) && rewriteOn === true ? { enabled: !doc.dirty, savedIds, onRewrite: suggestForBullet } : null}
            tools={{ ...tools.editorTools, hints: hintViews(hints.result, content) }}
          />
        </div>
        {/* Sticky below the workspace header (top-2.5 + min-h-16) and capped at the viewport, so a review or preview
            longer than the screen scrolls inside this column instead of staying pinned with its end out of reach. */}
        <div className="space-y-4 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:pr-1">
          <StudioPaneSwitch pane={pane} onChange={setPane} />
          {/* Shown in both panes: an apply / undo must never be hidden by the switch. */}
          <ApplyNotice
            notice={flow.notice} message={message} canUndo={doc.undoStatus !== "empty"} onUndo={undo}
            canReviewAgain={again.can} reviewing={again.running} staleAction={staleActionOf(flow.notice?.origin)} onReviewAgain={reviewAgain}
          />
          {pane === "preview" && <LivePreviewPane resume={content} />}
          {pane === "review" && CV_STUDIO_JD_ENABLED && (
            <JobSourcePicker source={source} hasJobId={Boolean(jobId)} reviewError={rev.reviewError} busy={rev.running || rev.rewriting || source.analyzing} onRetry={rev.runReview} onRelogin={relogin} />
          )}
          {pane === "review" && <ReviewPanel
            review={rev.review} docFresh={rev.docFresh} revision={doc.revision} resume={doc.document?.content} running={rev.running} error={rev.reviewError ?? rev.latestError} dirty={doc.dirty}
            canReview={consent?.granted !== false} featureEnabled={capabilities ? featureOn(capabilities, "review") : undefined} contractVersion={contractVersion} needsRecheck={rev.needsRecheck}
            isConflictDisabled={rev.isConflictDisabled} handoff={handoff} sectionNote={tools.sectionReviewOn} onRun={rev.runReview} onApply={requestApply} onRelogin={relogin} onReload={doc.reload}
          />}
          {pane === "review" && awaitsReview && originalFit && <OriginalFitCard result={originalFit} />}
        </div>
      </div>
      <SuggestionDialog suggestion={flow.pending} onConfirm={flow.confirm} onCancel={flow.cancel} />
      <RewriteDialog
        withJd={jdOn} target={bullet?.target ?? null} known={bullet?.known} rewrite={rev.rewrite} rewriting={rev.rewriting} rewriteError={rev.rewriteError}
        contractVersion={contractVersion} onApply={requestApply} onClose={() => setBullet(null)}
      />
      <ConfirmDialog request={confirm} onCancel={() => setConfirm(null)} />
    </div>
  );
};

export default StudioDocumentPage;
