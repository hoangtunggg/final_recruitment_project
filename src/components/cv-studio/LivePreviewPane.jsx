import { useLayoutEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { A4_WIDTH_PX, parsePick, previewScale } from "../../utils/resume-studio/live-preview-model";
import { focusEditorTarget } from "../../utils/resume-studio/focus-editor-target";
import PrintableResume from "./PrintableResume";

/**
 * Live A4 preview next to the editor: the same template as the print view, scaled to the pane width and re-rendered
 * on every keystroke (it reads the in-memory draft). Clicking a part of the CV jumps to its fields in the editor; the
 * editor itself stays the keyboard path, so the preview adds no extra tab stops.
 */
const LivePreviewPane = ({ resume }) => {
  const { t } = useTranslation("cvStudio");
  const frameRef = useRef(null);
  const pageRef = useRef(null);
  const [box, setBox] = useState({ scale: 1, height: 0 });

  // Width of the pane -> scale; height of the page (it grows while typing) -> height of the scaled box.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const page = pageRef.current;
    if (!frame || !page || typeof ResizeObserver === "undefined") return undefined;
    const measure = () => {
      const scale = previewScale(frame.clientWidth);
      setBox({ scale, height: Math.ceil(page.offsetHeight * scale) });
    };
    const observer = new ResizeObserver(measure);
    observer.observe(frame);
    observer.observe(page);
    measure();
    return () => observer.disconnect();
  }, []);

  const onClick = (event) => {
    const pick = parsePick(event.target.closest?.("[data-cv-pick]")?.getAttribute("data-cv-pick"));
    if (!pick) return;
    if (event.target.closest("a")) return; // a link in the CV keeps working
    focusEditorTarget(pick);
  };

  return (
    <section aria-labelledby="live-preview-title" data-testid="live-preview">
      <h2 id="live-preview-title" className="sr-only">
        {t("pane.preview")}
      </h2>
      <p className="mb-2 text-xs text-muted">{t("pane.previewHint")}</p>
      <div ref={frameRef} className="cv-live-preview overflow-hidden rounded-card bg-tint/60" style={{ height: box.height || undefined }}>
        <div ref={pageRef} onClick={onClick} style={{ width: A4_WIDTH_PX, transform: `scale(${box.scale})`, transformOrigin: "top left" }}>
          <PrintableResume resume={resume} />
        </div>
      </div>
    </section>
  );
};

export default LivePreviewPane;
