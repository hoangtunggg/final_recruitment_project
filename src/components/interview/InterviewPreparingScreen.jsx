import { FiHeadphones } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Button, PageHeader, Spinner } from "../ui";

/**
 * Between the device check and the first question. While the question is being prepared: a waiting message. Once it is
 * ready: a countdown (secondsLeft) so the candidate can get ready, with a button to start right away.
 */
const InterviewPreparingScreen = ({ secondsLeft, onStartNow }) => {
  const { t } = useTranslation("interview");
  const ready = secondsLeft !== null;

  return (
    <section aria-label={t("preparing.title")} data-testid="interview-preparing" data-ready={ready}>
      {/* Announced twice only (waiting, ready): the ticking number below is not part of the live region. */}
      <div aria-live="polite">
        <PageHeader
          align="center"
          title={t(ready ? "preparing.readyTitle" : "preparing.title")}
          subtitle={t(ready ? "preparing.readyLead" : "preparing.lead")}
          className="mb-10"
        />
      </div>
      <div className="mx-auto flex w-full max-w-[560px] flex-col items-center gap-8">
        <div className="grid h-40 w-40 place-items-center rounded-full bg-primary-500/10 text-primary-text">
          {ready ? (
            <span role="timer" className="text-6xl font-semibold tabular-nums" data-testid="interview-countdown">
              {secondsLeft}
            </span>
          ) : (
            <Spinner size="lg" />
          )}
        </div>
        {/* Keeps its height while waiting, so nothing moves when the countdown starts. */}
        <div className="flex min-h-12 items-center">
          {ready && (
            <Button data-testid="interview-countdown-skip" onClick={onStartNow}>
              {t("preparing.startNow")}
            </Button>
          )}
        </div>
        <div className="w-full rounded-card border border-tint-line bg-surface p-5">
          <p className="flex items-center gap-2 font-semibold">
            <FiHeadphones aria-hidden="true" />
            {t("preparing.tipsTitle")}
          </p>
          <ul className="mt-2 list-disc space-y-1 pl-6 text-sm text-muted">
            <li>{t("preparing.tips.clock")}</li>
            <li>{t("permission.tips.howTo")}</li>
            <li>{t("permission.tips.noReload")}</li>
          </ul>
        </div>
      </div>
    </section>
  );
};

export default InterviewPreparingScreen;
