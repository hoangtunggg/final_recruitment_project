import { useEffect } from "react";
import { useTranslation } from "react-i18next";

/**
 * Page frame of the history screens (under the site Navbar): the
 * same content width as the interview page (`wide`: the roadmap page uses most of the screen) and the browser tab title in the active language.
 */
const InterviewHistoryLayout = ({ testId, children, wide = false }) => {
  const { t } = useTranslation("interview");
  const documentTitle = t("history.documentTitle");
  useEffect(() => {
    document.title = documentTitle;
  }, [documentTitle]);

  return (
    <div className="bg-canvas" data-testid={testId}>
      <div className={`relative mx-auto ${wide ? "max-w-[1480px]" : "max-w-[1036px]"} px-5 pb-24 pt-8 sm:px-8 sm:pt-12`}>
        {children}
      </div>
    </div>
  );
};

export default InterviewHistoryLayout;
