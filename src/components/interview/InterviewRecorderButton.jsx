import { FiMic, FiSquare } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { cx } from "../ui";

/**
 * Big round mic button. state: "idle" (press to record) | "recording" (press to stop and send, red; a ring grows
 * with the live mic level 0–4 so the candidate sees they are heard) | "busy" (transcribing, breathing).
 * aiSpeaking: the AI is reading the question; the idle button turns pale with a soft teal ring so "wait, the AI is
 * talking" and "your turn, press to answer" (solid teal) no longer look the same.
 */
const InterviewRecorderButton = ({ state, level = 0, disabled, aiSpeaking = false, onClick }) => {
  const { t } = useTranslation("interview");
  const recording = state === "recording";
  const waiting = aiSpeaking && state === "idle";
  return (
    <button
      type="button"
      data-testid="interview-mic-button"
      data-state={state}
      data-ai-speaking={waiting || undefined}
      disabled={disabled}
      aria-pressed={recording}
      aria-label={recording ? t("rec.stopLabel") : t("rec.startLabel")}
      onClick={onClick}
      className="relative grid h-32 w-32 cursor-pointer place-items-center rounded-full disabled:cursor-default disabled:opacity-50"
    >
      {waiting && <span aria-hidden="true" className="absolute h-24 w-24 animate-ping rounded-full bg-primary-500/20" />}
      {recording && (
        <span
          aria-hidden="true"
          style={{ transform: `scale(${1 + level * 0.12})` }}
          className="absolute h-20 w-20 rounded-full bg-brand-red/25 transition-transform duration-100"
        />
      )}
      <span
        className={cx(
          "relative grid h-20 w-20 place-items-center rounded-full text-3xl shadow-lg",
          recording ? "bg-brand-red text-white" : waiting ? "bg-primary-100 text-primary-700 dark:bg-primary-900 dark:text-primary-300" : "bg-primary-600 text-white",
          state === "busy" && "animate-pulse"
        )}
      >
        {recording ? <FiSquare aria-hidden="true" className="h-6 w-6 fill-current" /> : <FiMic aria-hidden="true" />}
      </span>
    </button>
  );
};

export default InterviewRecorderButton;
