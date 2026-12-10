import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, Spinner } from "../ui";
import InterviewHandoffConsent from "../cv-studio/InterviewHandoffConsent";
import { refreshAfterStartError, startErrorStudioLink } from "../../utils/interview-handoff/handoff-wiring";

const REASONS = ["document_changed", "review_version", "no_handoff", "jd_changed"];

/** Granted: what will happen, with the inline "withdraw consent" confirm. */
const Summary = ({ handoff }) => {
  const { t } = useTranslation("interview");
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <p className="text-sm text-ink" data-testid="interview-handoff-summary">{t("handoff.summary")}</p>
      {confirming ? (
        <div className="flex flex-wrap items-center gap-2 text-sm" data-testid="interview-handoff-revoke-confirm">
          <span>{t("handoff.revokeConfirm")}</span>
          <Button size="sm" variant="outline" loading={handoff.revoking} onClick={() => handoff.revoke().then(() => setConfirming(false)).catch(() => {})} data-testid="interview-handoff-revoke-ok">
            {t("handoff.revoke")}
          </Button>
          <Button size="sm" variant="link" onClick={() => setConfirming(false)}>{t("handoff.keep")}</Button>
        </div>
      ) : (
        <Button size="sm" variant="link" onClick={() => setConfirming(true)} data-testid="interview-handoff-revoke">{t("handoff.revoke")}</Button>
      )}
      {handoff.revokeError && <p role="alert" className="text-sm text-danger" data-testid="interview-handoff-revoke-error">{t("handoff.revokeFailed")}</p>}
    </>
  );
};

/**
 * On /interview?reviewId=...: the CV review the user came with. Shows consent / summary / why it cannot be used, and
 * "do not use the review" (removes the id from the URL). It never starts anything: the user still presses Continue.
 * `error` = handoffErrorOf(start error) of the last failed start; `onRetry` = Continue again (always a new session id).
 */
const InterviewHandoffNotice = ({ handoff, error, onRetry }) => {
  const { t } = useTranslation("interview");
  const { state, refresh } = handoff ?? {};
  const action = error?.action;
  useEffect(() => {
    if (refreshAfterStartError(error)) refresh?.(); // consent was withdrawn or missing: show the consent step again
  }, [action, error, refresh]);
  if (!handoff || state === "removed") return null;

  const remove = (
    <Button size="sm" variant="link" onClick={handoff.remove} data-testid="interview-handoff-remove">{t("handoff.remove")}</Button>
  );
  const studio = <Button as={Link} to="/cv-studio" size="sm" variant="outline" data-testid="interview-handoff-studio">{t("handoff.openStudio")}</Button>;
  let body;
  if (state === "loading") body = <span className="inline-flex items-center gap-2 text-sm text-muted"><Spinner size="sm" />{t("handoff.loading")}</span>;
  else if (state === "unavailable") body = <p className="text-sm text-ink">{t("handoff.unavailable")}</p>;
  else if (state === "needs_studio_consent") body = <><p className="text-sm text-ink">{t("handoff.needsStudioConsent")}</p>{studio}</>;
  else if (state === "ready") body = <Summary handoff={handoff} />;
  else body = <InterviewHandoffConsent consent={handoff.consent} grant={handoff.grant} granting={handoff.granting} error={handoff.error} onRefresh={refresh} />;

  return (
    <div className="mb-6 space-y-2 rounded-control border border-tint-line bg-surface px-4 py-3" data-testid="interview-handoff-notice" data-state={state}>
      <h3 className="font-semibold">{t("handoff.title")}</h3>
      {body}
      {error && REASONS.includes(error.reason) && <p className="text-sm text-muted" data-testid="interview-handoff-reason">{t(`handoff.reason.${error.reason}`)}</p>}
      <div className="flex flex-wrap items-center gap-2">
        {startErrorStudioLink(error) && state !== "needs_studio_consent" && studio}
        {action === "retry" && onRetry && <Button size="sm" variant="outline" onClick={onRetry} data-testid="interview-handoff-retry">{t("handoff.retry")}</Button>}
        {remove}
      </div>
    </div>
  );
};

export default InterviewHandoffNotice;
