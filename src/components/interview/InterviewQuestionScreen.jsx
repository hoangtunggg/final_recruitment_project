import { useTranslation } from "react-i18next";
import InterviewChatBubble from "./InterviewChatBubble";
import InterviewComposer from "./InterviewComposer";
import InterviewSessionBar from "./InterviewSessionBar";
import InterviewStatusLine from "./InterviewStatusLine";
import InterviewWhereNowLine from "./InterviewWhereNowLine";

/** Splits the conversation at the newest interviewer message: earlier turns, the current question, the answer to it. */
const splitConversation = (messages) => {
  let last = -1;
  messages.forEach((message, index) => {
    if (message.who !== "me") last = index;
  });
  return {
    earlier: last > 0 ? messages.slice(0, last) : [],
    current: last >= 0 ? messages[last] : null,
    answers: last >= 0 ? messages.slice(last + 1) : [],
  };
};

/**
 * Step 3, voice only, question first: status bar (part, topic, time, end), the current question in large type, the
 * transcript of what the candidate just said, the mic, and the earlier turns folded away below.
 */
const InterviewQuestionScreen = ({ session }) => {
  const { t } = useTranslation("interview");
  const { earlier, current, answers } = splitConversation(session.chat.messages);

  return (
    <section aria-label={t("question.region")} data-testid="interview-question" className="flex flex-col gap-6">
      <InterviewSessionBar
        progress={session.turns.progress}
        phase={current?.meta?.phase}
        topic={current?.meta?.topic}
        remainingSeconds={session.remainingSeconds}
        onEnd={session.endByButton}
      />

      {/* Question + mic sit in the middle of the free height, so the screen is not half empty under the mic. */}
      <div className="flex min-h-[55vh] flex-col justify-center gap-6">
        <div role="log" aria-live="polite" aria-busy={Boolean(current?.streaming)} data-testid="interview-chat" className="flex flex-col gap-4">
          {current ? (
            <InterviewChatBubble message={current} large />
          ) : (
            <InterviewStatusLine status={session.turns.chatStatus} center className="py-10 text-lg" testId="interview-chat-status" />
          )}
          {answers.map((message) => (
            <InterviewChatBubble key={message.id} message={message} />
          ))}
        </div>

        {current && <InterviewComposer session={session} />}
        <InterviewWhereNowLine progress={session.turns.progress} remainingSeconds={session.remainingSeconds} />
      </div>

      {earlier.length > 0 && (
        <details className="rounded-card border border-tint-line bg-surface px-5 py-4" data-testid="interview-earlier">
          <summary className="cursor-pointer font-semibold">
            {t("question.earlier", { count: earlier.filter((m) => m.who !== "me").length })}
          </summary>
          <div className="mt-4 flex flex-col gap-3">
            {earlier.map((message) => (
              <InterviewChatBubble key={message.id} message={message} />
            ))}
          </div>
        </details>
      )}

      <p className="text-center text-sm text-muted">{t("question.note")}</p>
    </section>
  );
};

export default InterviewQuestionScreen;
