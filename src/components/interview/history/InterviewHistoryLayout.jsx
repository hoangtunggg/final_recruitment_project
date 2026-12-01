import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import InterviewHeader from "../InterviewHeader";

/**
 * Page frame of the history screens: the interview header (the public Navbar is hidden under /interview), the
 * same content width as the interview page (`wide`: the roadmap page uses most of the screen) and the browser tab title in the active language.
 */
const InterviewHistoryLayout = ({ testId, children, wide = false }) => {
  const { t } = useTranslation("interview");
  const documentTitle = t("history.documentTitle");
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <div className="min-h-screen bg-canvas" data-testid={testId}>
      <InterviewHeader />
      <div className={`relative mx-auto ${wide ? "max-w-[1480px]" : "max-w-[1036px]"} px-5 pb-32 pt-10 sm:px-8 sm:pt-16`}>
        {children}
      </div>
    </div>
  );
};

export default InterviewHistoryLayout;
