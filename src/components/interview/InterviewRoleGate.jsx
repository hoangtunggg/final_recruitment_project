import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useAuth from "../../hooks/useAuth";
import { Button, EmptyState } from "../ui";
import InterviewHeader from "./InterviewHeader";
import { INTERVIEW_ROLES } from "./interview-constants";

/**
 * Candidates and admins only (the interview API rejects other roles): everybody else sees a friendly page instead
 * of `children`. Shared by the interview page and the history pages.
 */
const InterviewRoleGate = ({ children }) => {
  const { t } = useTranslation("interview");
  const { user } = useAuth();

  if (user && !INTERVIEW_ROLES.includes(user.role)) {
    return (
      <div className="min-h-screen bg-canvas">
        <InterviewHeader />
        <div className="mx-auto max-w-2xl px-5 py-16">
          <EmptyState
            title={t("forbidden.title")}
            description={t("forbidden.text")}
            action={
              <Button as={Link} to="/">
                {t("forbidden.home")}
              </Button>
            }
          />
        </div>
      </div>
    );
  }
  return children;
};

export default InterviewRoleGate;
