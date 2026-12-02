import { useTranslation } from "react-i18next";
import { cx } from "../ui";

/**
 * One READ-ONLY bubble (interviewer left, candidate right). Text is rendered as text (never HTML). Only who speaks is
 * labelled; internal labels (phase, action, delivery metrics) stay out of the conversation — speaking metrics are in
 * the report. Notes are short user-facing messages such as "this answer was not counted, answer again".
 */
const InterviewChatBubble = ({ message, large = false }) => {
  const { t } = useTranslation("interview");
  const mine = message.who === "me";
  const notes = (message.notes || []).map((note) => note?.key && t(note.key)).filter(Boolean);

  return (
    <div
      data-testid={mine ? "interview-msg-me" : "interview-msg-ai"}
      className={cx(
        "whitespace-pre-wrap rounded-2xl px-5 py-4 font-normal",
        large ? "text-xl leading-8 sm:text-2xl sm:leading-9" : "text-base leading-7",
        mine
          ? "self-end rounded-br-sm bg-primary-600 text-white"
          : "self-start rounded-bl-sm border border-tint-line bg-tint",
        !large && "max-w-[92%] sm:max-w-[80%]",
        message.rejected && "opacity-55"
      )}
    >
      <span className={cx("mb-1 block text-sm font-semibold", mine ? "text-white/90" : "text-primary-text")}>
        {t(mine ? "chat.me" : "chat.aiTag")}
      </span>
      <span className={cx(message.pending && "italic opacity-90")}>
        {message.pending ? t("chat.transcribing") : message.text || "…"}
      </span>
      {notes.map((note) => (
        <span key={note} className="mt-2 block text-sm">
          {note}
        </span>
      ))}
    </div>
  );
};

export default InterviewChatBubble;
