import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui";
import { guideOpenInitially, guideSteps } from "../../utils/resume-studio/create-empty-resume";

const SECTION_OF = { basics: "basics", work: "experience", skills: "skills" };

/** Optional checklist for a CV started empty: collapsible, open at the start only (typing never closes it), nothing is stored. */
const NewResumeGuide = ({ content, onPreview }) => {
  const { t } = useTranslation("cvStudio");
  const steps = guideSteps(content);
  const [open, setOpen] = useState(() => guideOpenInitially(content));
  const goTo = (section) => {
    const heading = document.getElementById(`sec-${section}`);
    heading?.scrollIntoView?.({ block: "start" });
    heading?.focus();
  };
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="rounded-card border border-line bg-surface p-4" data-testid="new-cv-guide">
      <summary className="cursor-pointer font-bold text-ink">{t("guide.title")}</summary>
      <p className="mt-2 text-sm text-muted">{t("guide.optional")}</p>
      <ol className="mt-3 list-decimal space-y-2 pl-5">
        {steps.map((step) => (
          <li key={step.id} data-testid={`guide-step-${step.id}`} data-done={step.done ? "true" : "false"}>
            <span className="text-ink">{t(`guide.steps.${step.id}`)}</span>
            {step.id !== "preview" && <span className="ml-2 text-xs text-muted">{step.done ? t("guide.done") : t("guide.todo")}</span>}
            <Button
              size="sm" variant="ghost" className="ml-2"
              aria-label={step.id === "preview" ? undefined : t("guide.goToStep", { step: t(`guide.steps.${step.id}`) })}
              onClick={() => (step.id === "preview" ? onPreview() : goTo(SECTION_OF[step.id]))}
            >
              {step.id === "preview" ? t("guide.openPreview") : t("guide.goTo")}
            </Button>
          </li>
        ))}
      </ol>
    </details>
  );
};

export default NewResumeGuide;
