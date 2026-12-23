import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiFileText } from "react-icons/fi";
import { Button } from "../ui";
import { useStudioDocuments } from "../../hooks/useStudioQueries";
import { studioService } from "../../services/studioService";
import { addSkills, latestDocument, skillsTextOfCv } from "./candidate-skills-model";

/**
 * "Take the skills from my CV": adds the skills of the candidate's latest CV Studio document to the profile list.
 * Nothing is shown while there is no document (or CV Studio needs consent); the CV itself is read only on click.
 */
const SkillsFromCvButton = ({ skills, saveSkills, disabled }) => {
  const { t } = useTranslation("candidate");
  const { documents } = useStudioDocuments();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null); // {key, params, tone}
  const source = latestDocument(documents);
  if (!source) return null;

  const run = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const { content } = await studioService.getDocument(source.id);
      const next = addSkills(skills, skillsTextOfCv(content));
      const added = next.length - skills.length;
      if (added === 0) setNotice({ key: "skillsEditor.fromCvNone", tone: "text-muted" });
      // A failed save shows the editor's own message.
      else if (await saveSkills(next)) setNotice({ key: "skillsEditor.fromCvAdded", params: { n: added }, tone: "text-success" });
    } catch {
      setNotice({ key: "skillsEditor.fromCvError", tone: "text-danger" });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1">
      <Button variant="outline" size="sm" onClick={run} loading={busy} disabled={disabled} leftIcon={<FiFileText aria-hidden="true" />} data-testid="skills-from-cv">
        {t("skillsEditor.fromCv")}
      </Button>
      <p role="status" className={`text-sm ${notice?.tone ?? "text-muted"}`}>
        {notice ? t(notice.key, notice.params) : t("skillsEditor.fromCvHint", { title: source.title })}
      </p>
    </div>
  );
};

export default SkillsFromCvButton;
