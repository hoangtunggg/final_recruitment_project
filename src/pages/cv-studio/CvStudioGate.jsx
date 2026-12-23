// Route element of /cv-studio and /cv-studio/:documentId (spec 021 US4): the page while CV Studio is on, a "temporarily off" notice while it is off.
// While the runtime flags are still on their way (up to 2 s) it shows a spinner, so a visitor never sees the notice flash before the page.
import { lazy } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { Button, EmptyState, Spinner } from "../../components/ui";
import { useFeatureFlags } from "../../components/cv-studio/cv-studio-flag";

// Loaded only when the flag is on: a visitor who finds it off never downloads the CV Studio code.
const CvStudioPage = lazy(() => import("./CvStudioPage"));

const CvStudioGate = () => {
  const { t } = useTranslation("cvStudio");
  const { CV_STUDIO_ENABLED, loaded } = useFeatureFlags();

  if (!loaded) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-primary-500" data-testid="cv-studio-gate-loading">
        <Spinner size="lg" label={t("page.loading")} />
      </div>
    );
  }
  if (!CV_STUDIO_ENABLED) {
    return (
      <div className="mx-auto max-w-2xl px-5 py-16" data-testid="cv-studio-off">
        <EmptyState
          title={t("page.offTitle")}
          description={t("page.offText")}
          action={<Button as={Link} to="/">{t("page.home")}</Button>}
        />
      </div>
    );
  }
  return <CvStudioPage />;
};

export default CvStudioGate;
