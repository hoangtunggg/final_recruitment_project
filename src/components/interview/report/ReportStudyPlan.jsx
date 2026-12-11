import { useTranslation } from "react-i18next";
import useInterviewLabel from "../../../hooks/useInterviewLabel";
import useInterviewNumber from "../../../hooks/useInterviewNumber";
import { safeHttpUrl } from "../interview-format";
import { doneWhenOnTen } from "../interview-score-bands";
import { ReportChip, ReportList } from "./report-parts";

/**
 * Study plan / roadmap items: topic, priority, kind, concrete actions, practice questions (plain text), a muted
 * "done when" line and reading links (http/https only; other schemes are plain text). Roadmap fields are optional.
 */
const ReportStudyPlan = ({ items }) => {
  const { t } = useTranslation("interview");
  const label = useInterviewLabel();
  const num = useInterviewNumber();
  return (
    <ReportList
      items={items}
      render={(item) => {
        const practice = (item.practice || [])
          .map((entry) => (typeof entry === "string" ? entry : entry?.question))
          .filter(Boolean);
        return (
          <>
            <b>{item.topic}</b>
            {item.priority && (
              <>
                {" "}
                <ReportChip soft>{label("report.priority", item.priority)}</ReportChip>
              </>
            )}
            {item.kind && (
              <>
                {" "}
                <ReportChip soft>{label("report.kind", item.kind)}</ReportChip>
              </>
            )}
            {item.actions?.length > 0 && <ReportList items={item.actions} render={(action) => action} />}
            {practice.length > 0 && (
              <div className="mt-1 text-sm">
                <span className="text-muted">{t("report.practice")}</span>
                <ReportList items={practice} render={(question) => question} />
              </div>
            )}
            {item.done_when && (
              <p className="mt-1 text-sm text-muted">
                {t("report.doneWhen")} {doneWhenOnTen(item.done_when, num)}
              </p>
            )}
            {item.resources?.length > 0 && (
              <p className="mt-1 text-sm text-muted">
                {t("report.resources")}{" "}
                {item.resources.map((resource, index) => {
                  const href = safeHttpUrl(resource.url);
                  return (
                    <span key={`${resource.title}-${index}`}>
                      {index > 0 && " • "}
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-primary-text underline underline-offset-2"
                        >
                          {resource.title}
                        </a>
                      ) : (
                        resource.title
                      )}
                    </span>
                  );
                })}
              </p>
            )}
          </>
        );
      }}
    />
  );
};

export default ReportStudyPlan;
