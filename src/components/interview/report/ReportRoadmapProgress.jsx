import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import { ReportChip, ReportList } from "./report-parts";

/** Progress on the previous roadmap: per item "done / not yet / not rechecked", plus the session that shows it. */
const ReportRoadmapProgress = ({ items }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  return (
    <ReportList
      items={items}
      render={(item) => (
        <>
          <b>{item.title || item.topic_ref}</b>{" "}
          <ReportChip soft>{label("report.progressStatus", item.status) || t("report.progressStatus.not_rechecked")}</ReportChip>
          {item.evidence_session_id && (
            <span className="ml-2 text-sm text-muted">
              {t("report.progressEvidence")}{" "}
              <Link
                to={`/interview/history/${encodeURIComponent(item.evidence_session_id)}`}
                className="text-primary-text underline underline-offset-2"
              >
                {String(item.evidence_session_id).slice(0, 8)}
              </Link>
            </span>
          )}
        </>
      )}
    />
  );
};

export default ReportRoadmapProgress;
