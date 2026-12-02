import { useTranslation } from "react-i18next";
import { FaMapMarkerAlt, FaCheck, FaShareAlt } from "react-icons/fa";
import CompanyLogo from "../../../components/common/CompanyLogo";
import { Button, Card } from "../../../components/ui";

/**
 * Right column: company card + share. Apply and AI practice live once, in the header (no duplicate buttons).
 */
const JobDetailSidebar = ({ job, companyProfile, onShare, copied }) => {
  const { t } = useTranslation("public");

  return (
    <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-label={t("jobDetail.sidebarLabel")}>
      <Card as="section" padding="md" shadow={false}>
        <div className="flex items-center gap-3">
          <CompanyLogo name={job.company} src={companyProfile?.logoUrl} className="h-12 w-12" />
          <div className="min-w-0">
            <h2 className="truncate text-lg font-bold text-ink">{job.company}</h2>
            <p className="flex items-center gap-1.5 text-sm text-muted">
              <FaMapMarkerAlt className="shrink-0 text-xs" aria-hidden="true" />
              <span className="truncate">{companyProfile?.location || job.location || t("companyCard.multiLocation")}</span>
            </p>
          </div>
        </div>
        <div className="mt-5 flex flex-col gap-3">
          <Button fullWidth variant="ghost" leftIcon={copied ? <FaCheck /> : <FaShareAlt />} onClick={onShare}>
            {copied ? t("jobDetail.linkCopied") : t("jobDetail.share")}
          </Button>
        </div>
      </Card>
    </aside>
  );
};

export default JobDetailSidebar;
