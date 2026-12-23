// "Use this CV to apply": saves the draft, makes its PDF and puts it in the candidate's CV library, where the application form offers it.
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { resumeService } from "../services/resumeService";
import { createCvPdf } from "../utils/resume-studio/cv-pdf-file";
import { cvPdfName } from "../utils/resume-studio/cv-pdf-definition";
import useStudioKeys from "./useStudioKeys";

const textOf = (cv) => JSON.stringify([cv?.title, cv?.content]);

/** @param {{doc: object}} options `doc` = useStudioDocument() */
export default function useCvForApplying({ doc }) {
  const { i18n } = useTranslation("cvStudio");
  const queryClient = useQueryClient();
  const keys = useStudioKeys();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [added, setAdded] = useState(null); // {id, name, text}: the file made last and the CV text it holds
  const text = textOf(doc.draft);

  const run = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const saved = doc.dirty ? await doc.save() : doc.draft;
      if (!saved) return; // the page shows why saving failed
      const { title, content } = { ...doc.draft, ...saved }; // the saved copy, which becomes the draft
      const list = await resumeService.getMyResumes();
      const name = cvPdfName(title, (list?.data ?? []).map((r) => r.name));
      const file = await createCvPdf(content, i18n.getFixedT(content.language, "cvStudio"), name);
      const uploaded = await resumeService.uploadResume(file);
      if (!uploaded?.success) throw new Error("upload refused");
      setAdded({ id: uploaded.data?.id, name, text: textOf({ title, content }) });
      queryClient.invalidateQueries({ queryKey: keys.library() });
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  // After an edit the file in the library is no longer this CV: the button is offered again.
  return { run, busy, failed, added: added?.text === text ? added : null };
}
