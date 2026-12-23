import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiArrowLeft } from "react-icons/fi";
import { Button, PageHeader } from "../ui";

/** Page title, shown in the header bar like on every candidate page; `back` adds the "back to list" link of a document page. */
const StudioHeader = ({ title, lead, back = false }) => {
  const { t } = useTranslation("cvStudio");
  return (
    <PageHeader
      title={title}
      subtitle={lead}
      className="mb-6"
      actions={
        back && (
          <Button as={Link} to="/cv-studio" variant="outline" size="sm" leftIcon={<FiArrowLeft aria-hidden="true" />}>
            {t("actions.back")}
          </Button>
        )
      }
    />
  );
};

export default StudioHeader;
