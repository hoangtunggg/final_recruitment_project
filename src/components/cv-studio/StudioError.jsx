import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ACTIONS, describeStudioError } from "../../services/studio-errors";
import { Button } from "../ui";

/**
 * One translated error message plus the next step its descriptor suggests: retry, log in again, back to the list,
 * reload the document (409), go to the consent step (403) or reload the consent notice (409 notice_version_outdated).
 */
const StudioError = ({ error, onRetry, onRelogin, onReload, onRefreshConsent, className = "" }) => {
  const { t } = useTranslation("cvStudio");
  if (!error) return null;
  const d = describeStudioError(error);
  return (
    <div role="alert" tabIndex={-1} data-testid="studio-error" data-code={d.code ?? ""} data-key={d.key} data-error-key={d.key} className={`rounded-control border border-danger/30 bg-danger/10 p-3 text-sm text-danger focus:outline-none focus-visible:shadow-focus ${className}`}>
      <p className="font-medium">{t(d.key, d.params)}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {d.action === ACTIONS.RETRY && onRetry && (
          <Button size="sm" variant="outline" onClick={onRetry}>
            {t("actions.retry")}
          </Button>
        )}
        {d.action === ACTIONS.RELOGIN && onRelogin && (
          <Button size="sm" variant="outline" onClick={onRelogin}>
            {t("actions.login")}
          </Button>
        )}
        {d.action === ACTIONS.RELOAD_DOCUMENT && onReload && (
          <Button size="sm" variant="outline" onClick={onReload} data-testid="error-reload">
            {t("actions.reload")}
          </Button>
        )}
        {d.action === ACTIONS.GRANT_CONSENT && (
          <Button size="sm" variant="outline" as={Link} to="/cv-studio" data-testid="error-grant-consent">
            {t("actions.grantConsent")}
          </Button>
        )}
        {d.action === ACTIONS.REFRESH_CONSENT && onRefreshConsent && (
          <Button size="sm" variant="outline" onClick={onRefreshConsent} data-testid="error-refresh-consent">
            {t("actions.refreshConsent")}
          </Button>
        )}
        {d.action === ACTIONS.BACK_TO_LIST && (
          <Button size="sm" variant="outline" as={Link} to="/cv-studio">
            {t("actions.back")}
          </Button>
        )}
      </div>
    </div>
  );
};

export default StudioError;
