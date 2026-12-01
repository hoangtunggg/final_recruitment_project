import ReportStudyPlan from "./ReportStudyPlan";

/** Roadmap grouped in stages (collapsible, first one open). Each stage's items use the same renderer as the study plan. */
const ReportRoadmapStages = ({ stages }) => (
  <div className="space-y-2" data-testid="interview-roadmap-stages">
    {stages.map((stage, index) => (
      <details key={index} open={index === 0} className="rounded-lg border border-tint-line px-4 py-3">
        <summary className="cursor-pointer font-bold">{stage.title}</summary>
        {stage.goal && <p className="mt-1 text-sm text-muted">{stage.goal}</p>}
        {stage.items?.length > 0 && (
          <div className="mt-2">
            <ReportStudyPlan items={stage.items} />
          </div>
        )}
      </details>
    ))}
  </div>
);

export default ReportRoadmapStages;
