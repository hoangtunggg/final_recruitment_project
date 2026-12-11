import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card } from "../ui";
import { useLocale } from "../../i18n/helpers";
import { noticeStatus } from "../../utils/resume-studio/consent-notice";
import StudioError from "./StudioError";

const POINTS = ["purpose", "masking", "storage", "withdraw", "inFlight", "separate"];

/**
 * Consent for purpose cv_studio, shown BEFORE any file can be chosen. The box starts unticked. This screen asks for
 * cv_studio only (interview_handoff is not requested here) and is separate from the consent given when applying.
 * The text shown is pinned to CV_STUDIO_NOTICE_VERSION: when the server's notice differs, no grant is offered.
 */
const ConsentPanel = ({ consent, grant, granting, error, onRetry }) => {
  const { t } = useTranslation("cvStudio");
  const [agreed, setAgreed] = useState(false);
  const outdated = noticeStatus(consent, error) === "outdated";

  return (
    <Card data-testid="consent-panel">
      <h2 className="text-2xl font-bold text-ink">{t("consent.title")}</h2>
      <p className="mt-2 text-muted">{t("consent.intro")}</p>
      <ul className="mt-4 list-disc space-y-2 pl-5 text-ink">
        {POINTS.map((key) => (
          <li key={key}>{t(`consent.points.${key}`)}</li>
        ))}
      </ul>
      <label className="mt-5 flex cursor-pointer items-start gap-3 rounded-control bg-tint p-3">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          data-testid="consent-checkbox"
          className="mt-1 h-5 w-5 shrink-0 accent-primary-600"
        />
        <span className="text-ink">{t("consent.checkbox")}</span>
      </label>
      {outdated ? (
        <div role="alert" className="mt-3 rounded-control border border-warning/40 bg-warning/10 p-3 text-sm text-ink" data-testid="consent-outdated">
          <p className="font-medium">{t("consent.noticeUpdated")}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => window.location.reload()}>
            {t("consent.reloadPage")}
          </Button>
        </div>
      ) : (
        <>
          <StudioError error={error} onRetry={onRetry} onRefreshConsent={onRetry} className="mt-3" />
          <div className="mt-4">
            <Button onClick={() => grant().catch(() => {})} disabled={!agreed || !consent?.notice_version} loading={granting} data-testid="consent-accept">
              {granting ? t("consent.accepting") : t("consent.accept")}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
};

/** Granted state: since-date, withdraw and delete-all (each behind a confirm). `handoff` = {consent, revoking, onRevoke} for the optional interview_handoff line, only when granted. */
export const ConsentStatus = ({ consent, revoking, onRevoke, onDeleteAll, handoff = null }) => {
  const { t } = useTranslation("cvStudio");
  const locale = useLocale();
  const date = consent?.granted_at ? new Date(consent.granted_at).toLocaleDateString(locale) : "";
  const handoffDate = handoff?.consent?.granted_at ? new Date(handoff.consent.granted_at).toLocaleDateString(locale) : "";
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-card border border-line bg-surface p-3 text-sm">
      <p className="text-muted">{t("consent.granted", { date })}</p>
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="outline" onClick={onDeleteAll} data-testid="delete-all">
          {t("consent.deleteAll")}
        </Button>
        <Button size="sm" variant="outline" loading={revoking} onClick={onRevoke} data-testid="consent-revoke">
          {revoking ? t("consent.revoking") : t("consent.revoke")}
        </Button>
      </div>
      {handoff && (
        <div className="flex w-full flex-wrap items-center justify-between gap-3 border-t border-line pt-3" data-testid="handoff-consent-status">
          <p className="text-muted">{t("consent.handoffGranted", { date: handoffDate })}</p>
          <Button size="sm" variant="outline" loading={handoff.revoking} onClick={handoff.onRevoke} data-testid="handoff-consent-revoke">
            {t("consent.handoffRevoke")}
          </Button>
        </div>
      )}
    </div>
  );
};

export default ConsentPanel;
