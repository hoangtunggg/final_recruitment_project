// Detail card of the selected checkpoint: where it sits (stage, n/total), its status, what to study (same item renderer
// as the report's study plan: actions, practice questions, done-when, links) and a button to practise again.
import { FiPlay } from "react-icons/fi";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import ReportStudyPlan from "../report/ReportStudyPlan";
import { Badge, Button } from "../../ui";

const STATUS_TONE = { done: "success", current: "primary", upcoming: "neutral" };

const RoadmapCheckpointDetail = ({ checkpoint, total }) => {
  const { t } = useTranslation("interview");
  if (!checkpoint) return null;
  const { item, recheck } = checkpoint;

  return (
    <div
      className="rounded-[14px] border border-tint-line bg-surface px-5 py-6 shadow-sm sm:px-7"
      data-testid="interview-roadmap-detail"
    >
      <p className="text-sm font-bold uppercase tracking-wide text-primary-text">
        {t("roadmap.checkpoint", { n: checkpoint.index + 1, total })}
        {checkpoint.stageTitle && ` · ${t("roadmap.stage", { n: checkpoint.stageIndex + 1 })}`}
      </p>
      <h2 className="mt-1 text-2xl font-bold leading-8">{item.topic}</h2>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge tone={STATUS_TONE[checkpoint.status]}>{t(`roadmap.status.${checkpoint.status}`)}</Badge>
        {recheck && recheck.status !== "done" && (
          <Badge tone="warning">{t(`roadmap.recheck.${recheck.status}`, { defaultValue: "" })}</Badge>
        )}
      </div>
      {checkpoint.stageGoal && checkpoint.firstOfStage && (
        <p className="mt-3 text-sm text-muted">{checkpoint.stageGoal}</p>
      )}
      <div className="mt-4">
        {/* topic is already the card heading: the shared item renderer gets it blanked to avoid saying it twice */}
        <ReportStudyPlan items={[{ ...item, topic: "" }]} />
      </div>
      <div className="mt-6 flex flex-wrap items-center gap-3">
        <Button as={Link} to="/interview" leftIcon={<FiPlay aria-hidden="true" />} data-testid="interview-roadmap-practice">
          {t("roadmap.practiceTopic")}
        </Button>
        <p className="text-sm text-muted">{t("roadmap.doneHint")}</p>
      </div>
    </div>
  );
};

export default RoadmapCheckpointDetail;
