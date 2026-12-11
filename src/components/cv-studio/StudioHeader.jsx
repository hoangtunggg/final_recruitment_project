import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiArrowLeft } from "react-icons/fi";

/** Page title block; `back` shows the "back to list" link on a document page. `actions` sit on the right. */
const StudioHeader = ({ title, lead, back = false, actions }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <header className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        {back && (
          <Link to="/cv-studio" className="mb-2 inline-flex items-center gap-1.5 rounded-control text-sm font-semibold text-primary-text hover:underline">
            <FiArrowLeft aria-hidden="true" />
            {t("actions.back")}
          </Link>
        )}
        <h1 className="break-words text-3xl font-extrabold text-ink">{title}</h1>
        {lead && <p className="mt-1 max-w-2xl text-muted">{lead}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </header>
  );
};

export default StudioHeader;
