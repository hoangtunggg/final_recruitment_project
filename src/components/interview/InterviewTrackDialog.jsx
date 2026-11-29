import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button, Select } from "../ui";
import { TRACK_IDS } from "./interview-constants";

// Popups of useInterviewTrackDetection. "pick" kinds settle with a track id (null = closed without choosing);
// "choose" kinds settle with the value of the pressed button, or "back" for Esc / backdrop (= leave the submit).
const PICK_KINDS = new Set(["jobUnsure", "jobNone"]);
const OTHER_CHOICE = { cvMismatch: "switch", cvLow: "change" }; // the button next to the primary "keep"

/** Content is mounted only while a request is open, so the picked option starts fresh every time. */
const TrackDialogBody = ({ request, onSettle }) => {
  const { t } = useTranslation("interview");
  const [picked, setPicked] = useState(request.selected || "");
  const { kind } = request;
  const base = `trackDialog.${kind}`;
  const values = {
    track: request.track ? t(`tracks.${request.track}`) : "",
    cvTrack: request.cvTrack ? t(`tracks.${request.cvTrack}`) : "",
    reason: request.reason || t("trackDialog.noReason"),
  };

  return (
    <>
      <h2 id="interview-track-dialog-title" className="mb-2 text-2xl leading-8">
        {t(`${base}.title`)}
      </h2>
      <p id="interview-track-dialog-text" className="text-muted">
        {t(`${base}.text`, values)}
      </p>
      {PICK_KINDS.has(kind) ? (
        <>
          <Select
            label={t("setup.track")}
            className="mt-4"
            data-testid="interview-track-dialog-select"
            data-autofocus
            value={picked}
            onChange={(event) => setPicked(event.target.value)}
          >
            <option value="" disabled>
              {t("setup.trackPlaceholder")}
            </option>
            {TRACK_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`tracks.${id}`)}
              </option>
            ))}
          </Select>
          <div className="mt-6 flex flex-wrap justify-center gap-3">
            {kind === "jobNone" && (
              <Button variant="outline" data-testid="interview-track-dialog-later" onClick={() => onSettle(null)}>
                {t(`${base}.later`)}
              </Button>
            )}
            <Button data-testid="interview-track-dialog-ok" disabled={!picked} onClick={() => onSettle(picked)}>
              {t(`${base}.ok`)}
            </Button>
          </div>
        </>
      ) : (
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <Button
            variant="outline"
            data-testid={`interview-track-dialog-${OTHER_CHOICE[kind]}`}
            onClick={() => onSettle(OTHER_CHOICE[kind])}
          >
            {t(`${base}.${OTHER_CHOICE[kind]}`, values)}
          </Button>
          <Button data-testid="interview-track-dialog-keep" data-autofocus onClick={() => onSettle("keep")}>
            {t(`${base}.keep`, values)}
          </Button>
        </div>
      )}
    </>
  );
};

/**
 * Native <dialog> opened with showModal() (same pattern as InterviewConfirmDialog): the page behind is inert,
 * Tab stays inside, Esc / backdrop click dismiss, and focus returns to the control that was focused before.
 * `request` = {kind, track, cvTrack, reason, selected} from useInterviewTrackDetection; null = closed.
 */
const InterviewTrackDialog = ({ request, onSettle }) => {
  const dialogRef = useRef(null);
  const openerRef = useRef(null);
  const dismissValue = request && PICK_KINDS.has(request.kind) ? null : "back";

  useEffect(() => {
    const dialog = dialogRef.current;
    if (request && !dialog.open) {
      openerRef.current = document.activeElement;
      dialog.showModal();
      dialog.querySelector("[data-autofocus]")?.focus();
    } else if (!request && dialog.open) {
      dialog.close();
      const opener = openerRef.current;
      if (opener?.isConnected && !opener.disabled) opener.focus();
    }
  }, [request]);

  const handleBackdropClick = (event) => {
    const box = dialogRef.current.getBoundingClientRect();
    const outside =
      event.clientX < box.left ||
      event.clientX > box.right ||
      event.clientY < box.top ||
      event.clientY > box.bottom;
    if (event.target === dialogRef.current && outside) onSettle(dismissValue);
  };

  return (
    <dialog
      ref={dialogRef}
      data-testid="interview-track-dialog"
      aria-labelledby="interview-track-dialog-title"
      aria-describedby="interview-track-dialog-text"
      onCancel={(event) => {
        event.preventDefault(); // Esc
        onSettle(dismissValue);
      }}
      onClick={handleBackdropClick}
      className="m-auto w-[min(480px,calc(100%-40px))] rounded-2xl border border-tint-line bg-surface p-7 text-ink shadow-2xl backdrop:bg-black/50"
    >
      {request && <TrackDialogBody request={request} onSettle={onSettle} />}
    </dialog>
  );
};

export default InterviewTrackDialog;
