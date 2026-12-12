import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import { ReportChip, ReportList } from "./report-parts";

// "Chưa đạt" must not wear the same teal as "Đã đạt".
const STATUS_TONES = { done: "success", not_yet: "warning" };

/**
 * Progress on the previous roadmap, judged by this interview: per item "done / not yet / not asked again". The
 * evidence is this very session, so no session id is shown (ids mean nothing to a candidate).
 */
const ReportRoadmapProgress = ({ items }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  return (
    <ReportList
      items={items}
      render={(item) => (
        <>
          <b>{item.title || t("report.progressUntitled")}</b>{" "}
          <ReportChip soft tone={STATUS_TONES[item.status]}>{label("report.progressStatus", item.status) || t("report.progressStatus.not_rechecked")}</ReportChip>
        </>
      )}
    />
  );
};

export default ReportRoadmapProgress;
