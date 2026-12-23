import { useTranslation } from "react-i18next";
import { Badge, Card } from "../ui";
import { summarizeSkills } from "../employer/applicant-ranking/applicant-ranking-model.js";

const SkillList = ({ title, skills, tone }) =>
  skills.length > 0 && (
    <div>
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      <ul className="mt-2 flex flex-wrap gap-2">
        {skills.map((skill) => (
          <li key={skill.name}><Badge size="sm" tone={tone}>{skill.name}</Badge></li>
        ))}
      </ul>
    </div>
  );

/**
 * Carries the job page's comparison into CV Studio: which skills of the job the uploaded CV shows. No score on purpose: the job
 * page is the only place with one. Shown until the suggestions for this job exist, which look at the edited CV instead.
 */
const OriginalFitCard = ({ result }) => {
  const { t } = useTranslation("cvStudio");
  const { total, found, partial, missing } = summarizeSkills(result);
  if (total === 0) return null;
  return (
    <Card as="section" padding="sm" aria-labelledby="original-fit-title" data-testid="original-fit">
      <h2 id="original-fit-title" className="text-xl font-bold text-ink">{t("originalFit.title")}</h2>
      <p className="mt-1 text-sm text-muted">{t("originalFit.note")}</p>
      <div className="mt-4 space-y-4">
        <SkillList title={t("originalFit.missing")} skills={missing} tone="warning" />
        <SkillList title={t("originalFit.partial")} skills={partial} tone="neutral" />
        <SkillList title={t("originalFit.found")} skills={found} tone="success" />
      </div>
    </Card>
  );
};

export default OriginalFitCard;
