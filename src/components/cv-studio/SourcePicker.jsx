import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FiUpload } from "react-icons/fi";
import { Button, Card } from "../ui";
import useParseFocus from "../../hooks/useParseFocus";
import useStudioLibrary from "../../hooks/useStudioLibrary";
import { resumeService } from "../../services/resumeService";
import { pixelProblem } from "../../utils/resume-studio/image-pixels";
import { acceptAttribute, allowedExtensions, checkFile, formatBytes, isImageFile, ocrOffered, problemKey, savedCopiesOf, sourceState } from "../../utils/resume-studio/source-model";
import LibraryPicker from "./LibraryPicker";
import OcrGuidance from "./OcrGuidance";
import ParseWaiting from "./ParseWaiting";
import SavedCopyNotice from "./SavedCopyNotice";
import StudioError from "./StudioError";

/**
 * Step after consent: a new file or a CV from the library. Formats, `accept` and the size limit come from capabilities.
 * `onParse({file, sourceResumeId})` starts the parse; the library file is read (not changed) and sent as a File.
 * `documents` = the saved documents (undefined while loading): a library CV that already has one is opened, reading it again is optional.
 */
const SourcePicker = ({ capabilities, quota, parsing, error, onParse, onCancel, onRetry, preselectResumeId, documents, jobId }) => {
  const { t } = useTranslation("cvStudio");
  const library = useStudioLibrary();
  const [mode, setMode] = useState(preselectResumeId ? "library" : "upload");
  const [file, setFile] = useState(null);
  const [download, setDownload] = useState(null); // {id, caps, problem}: what the downloaded library file showed
  const [picked, setPicked] = useState(null);
  const [fetching, setFetching] = useState(false);
  const [fetchError, setFetchError] = useState(null);
  const [tooBig, setTooBig] = useState(null); // the chosen photo the device found over 20 MP

  const formats = allowedExtensions(capabilities).join(", ");
  const size = formatBytes(capabilities?.max_file_bytes);
  const selected = picked ?? library.resumes.find((r) => r.id === preselectResumeId) ?? null;
  const downloadProblem = download && download.id === selected?.id && download.caps === capabilities ? download.problem : null;
  const { problem: checked, ready: checkedReady, unavailable } = sourceState({ mode, file, resume: selected, capabilities, downloadProblem });
  const fileProblem = mode === "upload" && file && tooBig === file ? "pixels" : checked;
  const ready = checkedReady && !fileProblem;
  const noQuota = quota && quota.remaining <= 0;
  const chosen = mode === "upload" ? file : null;
  const savedCopies = mode === "library" ? savedCopiesOf(documents, selected?.id) : [];
  const hasSavedCopy = savedCopies.length > 0;

  const onFile = (event) => {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    setTooBig(null);
    if (error) onRetry?.(); // a stale server error belongs to the previous file
  };

  const start = async () => {
    setFetchError(null);
    setDownload(null);
    if (mode === "upload") return startUpload();
    setFetching(true);
    try {
      const stored = await resumeService.fetchResumeFile(selected.id, selected.name);
      const problem = checkFile(stored, capabilities);
      if (problem) setDownload({ id: selected.id, caps: capabilities, problem });
      else await onParse({ file: stored, sourceResumeId: selected.id });
    } catch (e) {
      setFetchError(e);
    } finally {
      setFetching(false);
    }
  };

  // A photo over 20 MP is stopped here (nothing is sent); the button is busy only while the size is read, not during the parse.
  const startUpload = async () => {
    let tooLarge = false;
    if (isImageFile(file, capabilities)) {
      setFetching(true);
      tooLarge = (await pixelProblem(file)) !== null;
      setFetching(false);
    }
    if (tooLarge) setTooBig(file);
    else await onParse({ file, sourceResumeId: null });
  };

  useParseFocus(parsing, error || fetchError);

  const tabClass = (active) => `rounded-pill border px-4 py-2 text-sm font-semibold ${active ? "border-primary-600 bg-primary-600 text-white" : "border-line bg-surface text-ink hover:bg-tint"}`;

  return (
    <Card data-testid="source-picker">
      <h2 className="text-2xl font-bold text-ink">{t("source.title")}</h2>
      <div role="group" aria-label={t("source.title")} className="mt-3 flex flex-wrap gap-2">
        <button type="button" className={tabClass(mode === "upload")} aria-pressed={mode === "upload"} disabled={parsing} onClick={() => setMode("upload")}>
          {t("source.upload")}
        </button>
        <button type="button" className={tabClass(mode === "library")} aria-pressed={mode === "library"} disabled={parsing} onClick={() => setMode("library")}>
          {t("source.fromLibrary")}
        </button>
      </div>
      {hasSavedCopy && !parsing && <SavedCopyNotice copies={savedCopies} jobId={jobId} />}
      <div className="mt-4">
        {mode === "upload" ? (
          <div className="space-y-2">
            <input id="studio-file" type="file" accept={acceptAttribute(capabilities)} onChange={onFile} disabled={parsing} className="peer sr-only" data-testid="studio-file-input" />
            <label htmlFor="studio-file" className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-pill border border-primary-600 px-5 py-2 font-semibold text-primary-text hover:bg-tint peer-focus-visible:shadow-focus peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-primary-600">
              <FiUpload aria-hidden="true" />
              {file ? file.name : t("source.upload")}
            </label>
            {formats && size && <p className="text-sm text-muted">{t("source.uploadHint", { formats, size })}</p>}
            {ocrOffered(capabilities) && <OcrGuidance capabilities={capabilities} isImage={isImageFile(chosen, capabilities)} />}
          </div>
        ) : (
          <LibraryPicker resumes={library.resumes} loading={library.isLoading} capabilities={capabilities} selectedId={selected?.id} onSelect={setPicked} />
        )}
        {unavailable && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {t("errors.disabled")}
          </p>
        )}
        {fileProblem && (
          <p role="alert" className="mt-2 text-sm font-medium text-danger">
            {t(problemKey(fileProblem), { size, formats })}
          </p>
        )}
      </div>
      {mode === "library" && documents && selected && !hasSavedCopy && <p className="mt-3 text-sm text-muted">{t("source.whyParse")}</p>}
      <StudioError error={error || fetchError} onRetry={onRetry} className="mt-3" />
      <div className="mt-4 flex flex-wrap items-center gap-3">
        {parsing ? (
          <ParseWaiting isImage={isImageFile(chosen, capabilities)} onCancel={onCancel} />
        ) : (
          <Button onClick={start} variant={hasSavedCopy ? "outline" : "primary"} disabled={!ready || noQuota} loading={fetching} data-testid="parse-button">
            {t(hasSavedCopy ? "source.savedCopy.parseAgain" : "source.parse")}
          </Button>
        )}
        {quota && <span className="text-sm text-muted">{t("source.quota", { remaining: quota.remaining, limit: quota.limit })}</span>}
        {noQuota && <span className="text-sm font-medium text-danger">{t("errors.quotaExceeded")}</span>}
      </div>
    </Card>
  );
};

export default SourcePicker;
