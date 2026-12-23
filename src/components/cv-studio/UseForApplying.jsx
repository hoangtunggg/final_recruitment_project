import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { FiCheckCircle, FiSend } from "react-icons/fi";
import { Button } from "../ui";

/** Button that turns this CV into a file employers can receive, then the way to use it (`flow` = useCvForApplying). */
const UseForApplying = ({ flow, disabled, jobId }) => {
  const { t } = useTranslation("cvStudio");
  const { added } = flow;
  return (
    <div className="rounded-card border border-tint-line bg-tint p-3 text-sm sm:basis-full" data-testid="use-for-applying">
      {added ? (
        <p role="status" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-ink">
          <span className="inline-flex min-w-0 items-center gap-2 break-all">
            <FiCheckCircle className="shrink-0 text-success" aria-hidden="true" />
            {t("applyCv.done", { name: added.name })}
          </span>
          <Link
            to={jobId ? `/jobs/${jobId}` : "/dashboard#resumes"}
            state={jobId ? { applyResumeId: added.id } : undefined}
            className="font-semibold text-primary-text underline"
          >
            {t(jobId ? "applyCv.toJob" : "applyCv.toLibrary")}
          </Link>
        </p>
      ) : (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button variant="outline" size="sm" onClick={flow.run} loading={flow.busy} disabled={disabled} leftIcon={<FiSend aria-hidden="true" />} data-testid="use-for-applying-button">
            {t("applyCv.button")}
          </Button>
          <p role={flow.failed ? "alert" : undefined} className={flow.failed ? "text-danger" : "min-w-0 flex-1 basis-60 text-muted"}>
            {t(flow.failed ? "applyCv.failed" : "applyCv.hint")}
          </p>
        </div>
      )}
    </div>
  );
};

export default UseForApplying;
