import { FiMic } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";

/**
 * "Luyện phỏng vấn từ kết quả này". `entry` = handoffEntry(...): shown enabled as a plain link to /interview (two uuids
 * in the URL, nothing started here), or disabled with the first reason that blocks it.
 */
const InterviewHandoffButton = ({ entry }) => {
  const { t } = useTranslation("cvStudio");
  if (!entry?.show) return null;
  const icon = <FiMic aria-hidden="true" />;
  if (entry.enabled && entry.to) {
    return (
      <div data-testid="review-handoff">
        <Button as={Link} to={entry.to} variant="outline" leftIcon={icon} data-testid="review-interview-handoff">
          {t("handoff.button")}
        </Button>
      </div>
    );
  }
  return (
    <div data-testid="review-handoff">
      <Button variant="outline" leftIcon={icon} disabled aria-describedby="handoff-reason" data-testid="review-interview-handoff">
        {t("handoff.button")}
      </Button>
      <p id="handoff-reason" className="mt-1 text-sm text-muted" data-testid="handoff-reason">
        {t(`handoff.reason.${entry.reason}`)}
      </p>
    </div>
  );
};

export default InterviewHandoffButton;
