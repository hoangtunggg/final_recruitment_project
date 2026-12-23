import { FiCheckCircle, FiHelpCircle } from "react-icons/fi";
import { useTranslation } from "react-i18next";
import { Badge } from "../ui";
import { summarizeSkills } from "../employer/applicant-ranking/applicant-ranking-model.js";
import { factRows } from "./match-evidence-model.js";

const Heading = ({ icon: Icon, tone, children }) => (
  <h3 className="flex items-center gap-2 text-sm font-bold text-ink">
    {Icon && <Icon className={`h-4 w-4 shrink-0 ${tone}`} aria-hidden="true" />}
    {children}
  </h3>
);

/** The candidate's fit result. Never infers a missing skill from absent evidence, and prints no English text of the scorer. */
export default function MatchEvidence({ result }) {
  const { t } = useTranslation("candidate");
  const skills = summarizeSkills(result);
  const seen = [...skills.found, ...skills.partial];
  const facts = factRows(result);
  const toAdd = skills.missing.filter((skill) => skill.required);

  return (
    <div className="space-y-6" data-testid="match-evidence">
      <p className="text-xl font-bold text-primary-text">{t("match.score", { score: Math.round(result.overallScore) })}</p>

      {skills.total === 0 && <p className="text-sm text-muted">{t("match.noSkills")}</p>}
      {skills.total > 0 && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="min-w-0 space-y-3">
            <Heading icon={FiCheckCircle} tone="text-success">{t("match.foundTitle")}</Heading>
            {seen.length === 0 ? (
              <p className="text-sm text-muted">{t("match.foundNone")}</p>
            ) : (
              <ul className="divide-y divide-line">
                {seen.map((skill) => (
                  <li key={skill.name} className="py-2.5 first:pt-0 last:pb-0">
                    <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-ink">
                      {skill.name}
                      {skill.required && <Badge size="sm" tone="primary">{t("match.required")}</Badge>}
                      {skill.status !== "matched" && <Badge size="sm" tone="warning">{t(`match.skillStatus.${skill.status}`)}</Badge>}
                    </p>
                    {skill.line && skill.line !== skill.name && <p className="mt-1 break-words text-sm text-muted">{t("match.quote", { text: skill.line })}</p>}
                  </li>
                ))}
              </ul>
            )}
          </section>
          {skills.missing.length > 0 && (
            <section className="min-w-0 space-y-3">
              <Heading icon={FiHelpCircle} tone="text-warning">{t("match.missingTitle")}</Heading>
              <ul className="flex flex-wrap gap-2">
                {skills.missing.map((skill) => (
                  <li key={skill.name}>
                    <Badge size="sm">{skill.required ? t("match.missingRequired", { skill: skill.name }) : skill.name}</Badge>
                  </li>
                ))}
              </ul>
              <p className="text-sm text-muted">{t("match.missingHint")}</p>
            </section>
          )}
        </div>
      )}

      {facts.length > 0 && (
        <dl className="space-y-3 text-sm">
          {facts.map((fact) => (
            <div key={fact.id} className="sm:flex sm:gap-4">
              <dt className="shrink-0 font-semibold text-ink sm:w-32">{t(`match.${fact.id}`)}</dt>
              <dd className="min-w-0 break-words text-muted">
                {t(`match.facts.${fact.key}`, fact.values)}
                {fact.quote && <span className="mt-1 block">{t("match.quote", { text: fact.quote })}</span>}
              </dd>
            </div>
          ))}
        </dl>
      )}

      {toAdd.length > 0 && (
        <section className="space-y-2">
          <Heading>{t("match.recommendations")}</Heading>
          <ul className="list-disc space-y-1 pl-5 text-sm text-ink">
            {toAdd.map((skill) => <li key={skill.name}>{t("match.addExample", { skill: skill.name })}</li>)}
          </ul>
        </section>
      )}
    </div>
  );
}
