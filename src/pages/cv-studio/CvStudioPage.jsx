// CV Studio entry (route /cv-studio and /cv-studio/:documentId). Candidates and admins only, like the interview pages.
import { useEffect } from "react";
import { Link, useParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { INTERVIEW_ROLES } from "../../components/interview/interview-constants";
import { Button, EmptyState } from "../../components/ui";
import useAuth from "../../hooks/useAuth";
import StudioDocumentPage from "./StudioDocumentPage";
import StudioHomePage from "./StudioHomePage";

const CvStudioPage = () => {
  const { t } = useTranslation("cvStudio");
  const { user } = useAuth();
  const { documentId } = useParams();
  const title = t("page.documentTitle");

  useEffect(() => {
    document.title = title;
    document.body.classList.add("cv-studio-active"); // lets the print CSS hide the site navbar/footer
    return () => document.body.classList.remove("cv-studio-active");
  }, [title]);

  if (user && !INTERVIEW_ROLES.includes(user.role)) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16">
        <EmptyState
          title={t("page.forbiddenTitle")}
          description={t("page.forbiddenText")}
          action={<Button as={Link} to="/">{t("page.home")}</Button>}
        />
      </div>
    );
  }
  return (
    <div className="mx-auto w-full max-w-7xl px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0" data-testid="cv-studio-page">
      {documentId ? <StudioDocumentPage key={documentId} documentId={documentId} /> : <StudioHomePage />}
    </div>
  );
};

export default CvStudioPage;
