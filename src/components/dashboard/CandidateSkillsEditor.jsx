import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiX } from "react-icons/fi";
import { Button, Card, Input } from "../ui";
import { useFeatureFlags } from "../cv-studio/cv-studio-flag";
import SkillsFromCvButton from "./SkillsFromCvButton";
import { addSkills, MAX_CANDIDATE_SKILLS, MAX_SKILL_LENGTH } from "./candidate-skills-model";

/** Skills the recommendations are based on: add (Enter, comma or button) and remove; each change is saved at once. */
const CandidateSkillsEditor = ({ profileSkills }) => {
  const { t } = useTranslation("candidate");
  const { skills, loading, loadFailed, reload, saving, saveFailed, saveSkills } = profileSkills;
  const { CV_STUDIO_ENABLED } = useFeatureFlags();
  const [draft, setDraft] = useState("");
  const full = skills.length >= MAX_CANDIDATE_SKILLS;

  const add = async () => {
    if (saving || !draft.trim()) return;
    const next = addSkills(skills, draft);
    // Keep the typed text when saving fails, so the candidate can simply retry.
    if (next.length === skills.length || (await saveSkills(next))) setDraft("");
  };

  if (loading) return <div className="h-28 animate-pulse rounded-card bg-tint" aria-hidden="true" />;
  if (loadFailed) {
    return (
      <Card padding="sm">
        <p role="alert" className="flex flex-wrap items-center gap-2 text-sm text-danger">
          {t("skillsEditor.loadError")}
          <Button variant="ghost" size="sm" onClick={() => reload()}>{t("common.retry")}</Button>
        </p>
      </Card>
    );
  }

  return (
    <Card padding="sm" data-testid="candidate-skills-editor">
      <div className="flex items-end gap-2">
        <Input
          className="min-w-0 flex-1"
          id="candidate-skill-input"
          label={t("skillsEditor.label")}
          hint={full ? t("skillsEditor.full", { max: MAX_CANDIDATE_SKILLS }) : undefined}
          error={saveFailed ? t("skillsEditor.saveError") : undefined}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if ((event.key !== "Enter" && event.key !== ",") || event.nativeEvent.isComposing) return;
            event.preventDefault();
            add();
          }}
          placeholder={t("skillsEditor.placeholder")}
          maxLength={MAX_SKILL_LENGTH * 5}
          disabled={full}
        />
        <Button variant="outline" onClick={add} loading={saving} disabled={!draft.trim() || full} className="shrink-0">
          {t("skillsEditor.add")}
        </Button>
      </div>
      {CV_STUDIO_ENABLED && !full && <SkillsFromCvButton skills={skills} saveSkills={saveSkills} disabled={saving} />}
      {skills.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {skills.map((skill) => (
            <li key={skill} className="inline-flex items-center gap-1.5 rounded-pill border border-tint-line bg-tint px-3 py-1 text-xs font-semibold text-primary-text">
              {skill}
              <button
                type="button"
                disabled={saving}
                onClick={() => saveSkills(skills.filter((item) => item !== skill))}
                className="min-h-0 text-primary-text hover:text-ink disabled:opacity-50"
                aria-label={t("skillsEditor.remove", { skill })}
              >
                <FiX className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
};

export default CandidateSkillsEditor;
