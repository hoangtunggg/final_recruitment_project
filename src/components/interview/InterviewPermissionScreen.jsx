import { FiCheckCircle, FiHeadphones, FiMic, FiRefreshCw, FiWifi } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Button, Card, PageHeader, Spinner, cx } from "../ui";
import InterviewStatusLine from "./InterviewStatusLine";

const LEVEL_BARS = 8;

/** Live microphone level (0–4 from useInterviewVoice) drawn as 8 bars, so "say something" gives visible feedback. */
const MicLevel = ({ level }) => {
  const lit = Math.round((level / 4) * LEVEL_BARS);
  return (
    <span className="flex h-6 items-end gap-1" aria-hidden="true" data-testid="interview-mic-level" data-level={level}>
      {Array.from({ length: LEVEL_BARS }, (_, i) => (
        <i
          key={i}
          style={{ height: `${30 + i * 10}%` }}
          className={cx("w-1.5 rounded-sm transition-colors", i < lit ? "bg-primary-500" : "bg-line-strong")}
        />
      ))}
    </span>
  );
};

/** One check of the device list: icon, title, one status sentence, and the action that fixes it (or a tick). */
const CheckRow = ({ icon, title, text, ready, children, testId }) => (
  <Card tone="grey" padding="none" className="flex flex-wrap items-center gap-4 p-5" data-testid={testId}>
    <span
      aria-hidden="true"
      className={cx(
        "grid h-12 w-12 shrink-0 place-items-center rounded-[10px] text-xl",
        ready ? "bg-primary-500/15 text-primary-text" : "bg-line text-ink"
      )}
    >
      {icon}
    </span>
    <span className="flex min-w-0 flex-1 flex-col">
      <span className="font-semibold">{title}</span>
      <span className="text-sm text-muted" data-testid={`${testId}-text`}>
        {text}
      </span>
    </span>
    {children}
  </Card>
);

/**
 * Step 2: device check before a voice-only interview. Start stays disabled until the microphone is allowed and the
 * voice connection answers, so a session (which counts against today's quota) never starts without a way to answer.
 */
const InterviewPermissionScreen = ({ voice, status, onEnableMic, onBack, onStart }) => {
  const { t } = useTranslation("interview");
  const ready = voice.micOn && voice.serviceOk;
  const checking = voice.serviceState === "checking";

  return (
    <section aria-label={t("permission.title")} data-testid="interview-permission">
      <PageHeader align="center" title={t("permission.title")} subtitle={t("permission.lead")} className="mb-10" />
      <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4">
        <CheckRow
          testId="interview-mic"
          icon={<FiMic />}
          title={t("permission.micTitle")}
          text={voice.micOn ? t("permission.micOn") : t("permission.micText")}
          ready={voice.micOn}
        >
          {voice.micOn ? (
            <MicLevel level={voice.micLevel} />
          ) : (
            <Button size="sm" data-testid="interview-mic-enable" onClick={onEnableMic}>
              {t("permission.micAllow")}
            </Button>
          )}
        </CheckRow>
        <CheckRow
          testId="interview-service"
          icon={<FiWifi />}
          title={t("permission.serviceTitle")}
          text={t(`permission.service.${voice.serviceState}`)}
          ready={voice.serviceOk}
        >
          {voice.serviceOk ? (
            <FiCheckCircle aria-hidden="true" className="h-6 w-6 text-success" />
          ) : checking ? (
            <Spinner size="sm" />
          ) : (
            <Button
              size="sm"
              variant="outline"
              leftIcon={<FiRefreshCw aria-hidden="true" />}
              data-testid="interview-service-retry"
              onClick={voice.checkService}
            >
              {t("permission.serviceRetry")}
            </Button>
          )}
        </CheckRow>
        <div className="rounded-card border border-tint-line bg-surface p-5">
          <p className="flex items-center gap-2 font-semibold">
            <FiHeadphones aria-hidden="true" />
            {t("permission.tipsTitle")}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-muted">
            <li>{t("permission.tips.quiet")}</li>
            <li>{t("permission.tips.howTo")}</li>
            <li>{t("permission.tips.noReload")}</li>
          </ul>
        </div>
      </div>
      <InterviewStatusLine status={status} center className="mt-4" />
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Button variant="outline" data-testid="interview-perm-back" onClick={onBack}>
          {t("permission.back")}
        </Button>
        <Button data-testid="interview-perm-start" disabled={!ready} onClick={onStart}>
          {t("permission.start")}
        </Button>
      </div>
      {!ready && (
        <p className="mt-3 text-center text-sm text-muted" data-testid="interview-perm-hint">
          {t("permission.startHint")}
        </p>
      )}
    </section>
  );
};

export default InterviewPermissionScreen;
