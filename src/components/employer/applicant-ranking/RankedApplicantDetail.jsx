import { FiBriefcase, FiCheckCircle, FiHelpCircle } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Badge } from "../../ui";
import { requiredYears } from "./applicant-ranking-model.js";

const Heading = ({ icon: Icon, tone, children }) => (
  <h4 className="flex items-center gap-2 text-sm font-bold text-ink">
    {Icon && <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />}
    {children}
  </h4>
);

/** What the score rests on: skills with the CV line that names them, skills not seen in the CV, years of experience. */
const RankedApplicantDetail = ({ result, skills, declaredExperience }) => {
  const { t } = useTranslation("employer");
  const years = requiredYears(result);
  const withLine = [...skills.found, ...skills.partial];

  return (
    <div className="grid gap-6 lg:grid-cols-[3fr_2fr]" data-testid="match-evidence">
      <section className="min-w-0 space-y-3">
        <Heading icon={FiCheckCircle} tone="text-success">{t("ranking.foundTitle")}</Heading>
        {withLine.length === 0 ? (
          <p className="text-sm text-muted">{t("ranking.foundNone")}</p>
        ) : (
          <ul className="divide-y divide-line">
            {withLine.map((skill) => (
              <li key={skill.name} className="py-2.5 first:pt-0 last:pb-0">
                <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                  {skill.name}
                  {skill.required && <Badge size="sm" tone="primary">{t("ranking.required")}</Badge>}
                  {skill.status !== "matched" && <Badge size="sm" tone="warning">{t(`ranking.skillStatus.${skill.status}`)}</Badge>}
                </p>
                {skill.line && skill.line !== skill.name && <p className="mt-1 break-words text-sm text-muted">{t("ranking.quote", { text: skill.line })}</p>}
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="min-w-0 space-y-6">
        {skills.missing.length > 0 && (
          <section className="space-y-3">
            <Heading icon={FiHelpCircle} tone="text-warning">{t("ranking.missingTitle")}</Heading>
            <ul className="flex flex-wrap gap-2">
              {skills.missing.map((skill) => (
                <li key={skill.name}>
                  <Badge size="sm">{skill.required ? t("ranking.missingRequired", { skill: skill.name }) : skill.name}</Badge>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted">{t("ranking.missingHint")}</p>
          </section>
        )}
        {years !== null && (
          <section className="space-y-2">
            <Heading icon={FiBriefcase} tone="text-primary-text">{t("ranking.experienceTitle")}</Heading>
            <p className="text-sm text-ink">{t("ranking.experienceRequired", { years })}</p>
            <p className="text-sm text-muted">
              {declaredExperience ? t("ranking.experienceDeclared", { text: declaredExperience }) : t("ranking.experienceUnknown")}
            </p>
          </section>
        )}
      </div>
    </div>
  );
};

export default RankedApplicantDetail;
