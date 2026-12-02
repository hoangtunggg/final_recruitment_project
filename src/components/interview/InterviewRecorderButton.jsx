import { FiMic, FiSquare } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { cx } from "../ui";

/**
 * Big round mic button. state: "idle" (press to record) | "recording" (press to stop and send, red; a ring grows
 * with the live mic level 0–4 so the candidate sees they are heard) | "busy" (transcribing, breathing).
 */
const InterviewRecorderButton = ({ state, level = 0, disabled, onClick }) => {
  const { t } = useTranslation("interview");
  const recording = state === "recording";
  return (
    <button
      type="button"
      data-testid="interview-mic-button"
      data-state={state}
      disabled={disabled}
      aria-pressed={recording}
      aria-label={recording ? t("rec.stopLabel") : t("rec.startLabel")}
      onClick={onClick}
      className="relative grid h-32 w-32 cursor-pointer place-items-center rounded-full disabled:cursor-default disabled:opacity-50"
    >
      {recording && (
        <span
          aria-hidden="true"
          style={{ transform: `scale(${1 + level * 0.12})` }}
          className="absolute h-20 w-20 rounded-full bg-brand-red/25 transition-transform duration-100"
        />
      )}
      <span
        className={cx(
          "relative grid h-20 w-20 place-items-center rounded-full text-3xl text-white shadow-lg",
          recording ? "bg-brand-red" : "bg-primary-600",
          state === "busy" && "animate-pulse"
        )}
      >
        {recording ? <FiSquare aria-hidden="true" className="h-6 w-6 fill-current" /> : <FiMic aria-hidden="true" />}
      </span>
    </button>
  );
};

export default InterviewRecorderButton;
