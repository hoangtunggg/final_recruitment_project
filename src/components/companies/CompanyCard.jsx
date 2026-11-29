import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FaArrowRight, FaMapMarkerAlt } from "react-icons/fa";
import CompanyLogo from "../common/CompanyLogo";

/** Compact hiring-company card (one row, about 80px): logo, name, location and the number of open roles. */
const CompanyCard = ({ company, fallbackJobId, roleCount = 0 }) => {
  const { t } = useTranslation("public");

  if (!company && !fallbackJobId) return null;

  return (
    <Link
      to={company?.id ? `/companies/${company.id}` : fallbackJobId ? `/jobs/${fallbackJobId}` : "/#browse-jobs"}
      className="group flex min-w-0 items-center gap-3 rounded-card border border-line bg-surface p-4 shadow-sm transition-[border-color,box-shadow] duration-200 hover:border-primary-500 hover:shadow-md motion-reduce:transition-none"
    >
      <CompanyLogo name={company.name} src={company.logoUrl} className="h-12 w-12" imageClassName="p-1" />
      <div className="min-w-0 flex-1">
        <h3 className="line-clamp-2 text-base font-bold leading-snug text-ink transition-colors group-hover:text-primary-text">
          {company.name}
        </h3>
        <p className="mt-0.5 flex min-w-0 items-center gap-1.5 text-sm text-muted">
          <FaMapMarkerAlt className="shrink-0 text-xs" aria-hidden="true" />
          <span className="truncate">{company.location || t("companyCard.multiLocation")}</span>
          <span aria-hidden="true" className="h-1 w-1 shrink-0 rounded-full bg-line-strong" />
          <span className="shrink-0 font-semibold text-primary-text">{t("companyCard.openRoles", { n: roleCount })}</span>
        </p>
      </div>
      <FaArrowRight className="shrink-0 text-xs text-primary-text" aria-hidden="true" />
    </Link>
  );
};

export default CompanyCard;
