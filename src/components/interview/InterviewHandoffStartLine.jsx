import { useTranslation } from "react-i18next";
import { Button } from "../ui";

/** Dismissible line above the question: the start went ahead without the CV review (it could not be checked). */
const InterviewHandoffStartLine = ({ notice }) => {
  const { t } = useTranslation("interview");
  if (!notice?.visible) return null;
  return (
    <p
      role="status"
      data-testid="interview-handoff-unavailable"
      className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-control border border-warning/40 bg-warning/10 px-3 py-2 text-sm text-ink"
    >
      <span>{t("handoff.startedWithout")}</span>
      <Button size="sm" variant="link" onClick={notice.dismiss}>
        {t("handoff.dismiss")}
      </Button>
    </p>
  );
};

export default InterviewHandoffStartLine;
