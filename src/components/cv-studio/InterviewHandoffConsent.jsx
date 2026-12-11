import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Card } from "../ui";
import { canAcceptConsent, handoffNoticeStatus } from "../../utils/resume-studio/consent-notice";
import StudioError from "./StudioError";

const POINTS = ["data", "sent", "retention", "copies", "withdraw", "optional"];

/**
 * Separate, optional consent for purpose interview_handoff (own checkbox, never pre-ticked). The grant sends the version
 * of THIS text; when the server's notice differs no grant is offered. Any change to the text bumps the notice version.
 * `consent`/`grant`/`error` come from useHandoffConsent; `onRefresh` re-reads the consents (cv_studio missing: 403).
 */
const InterviewHandoffConsent = ({ consent, grant, granting, error, onRefresh }) => {
  const { t } = useTranslation("cvStudio");
  const [agreed, setAgreed] = useState(false);
  const outdated = handoffNoticeStatus(consent, error) === "outdated";

  const accept = () =>
    grant().catch((failure) => {
      if (failure?.code === "consent_required") onRefresh?.();
    });

  return (
    <Card padding="sm" data-testid="handoff-consent">
      <h3 className="text-lg font-bold text-ink">{t("handoff.consent.title")}</h3>
      <p className="mt-1 text-sm text-muted">{t("handoff.consent.intro")}</p>
      <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm text-ink">
        {POINTS.map((key) => (
          <li key={key}>{t(`handoff.consent.points.${key}`)}</li>
        ))}
      </ul>
      <label className="mt-4 flex cursor-pointer items-start gap-3 rounded-control bg-tint p-3">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(event) => setAgreed(event.target.checked)}
          data-testid="handoff-consent-checkbox"
          className="mt-1 h-5 w-5 shrink-0 accent-primary-600"
        />
        <span className="text-sm text-ink">{t("handoff.consent.checkbox")}</span>
      </label>
      {outdated ? (
        <div role="alert" className="mt-3 rounded-control border border-warning/40 bg-warning/10 p-3 text-sm text-ink" data-testid="handoff-consent-outdated">
          <p className="font-medium">{t("handoff.consent.outdated")}</p>
          <Button size="sm" variant="outline" className="mt-2" onClick={() => window.location.reload()}>
            {t("handoff.consent.reload")}
          </Button>
        </div>
      ) : (
        <>
          {error?.code !== "consent_required" && <StudioError error={error} onRetry={onRefresh} className="mt-3" />}
          <div className="mt-3">
            <Button size="sm" onClick={accept} disabled={!agreed || !canAcceptConsent({ ticked: agreed, busy: granting, version: consent?.notice_version })} loading={granting} data-testid="handoff-consent-accept">
              {granting ? t("handoff.consent.accepting") : t("handoff.consent.accept")}
            </Button>
          </div>
        </>
      )}
    </Card>
  );
};

export default InterviewHandoffConsent;
