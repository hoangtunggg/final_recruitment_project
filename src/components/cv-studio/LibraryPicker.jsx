import { useTranslation } from "react-i18next";
import { Spinner } from "../ui";
import { allowedExtensions, extensionOf } from "../../utils/resume-studio/source-model";

/** Radio list of the CV library; files whose extension the AI service cannot read are shown disabled with the reason. */
const LibraryPicker = ({ resumes, loading, capabilities, selectedId, onSelect }) => {
  const { t } = useTranslation("cvStudio");
  const allowed = allowedExtensions(capabilities);
  if (loading || capabilities == null) return <Spinner />;
  if (resumes.length === 0) return <p className="text-sm text-muted">{t("source.libraryEmpty")}</p>;
  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 text-sm text-muted">{t("source.libraryHint")}</legend>
      {resumes.map((resume) => {
        const ok = allowed.includes(extensionOf(resume.name));
        return (
          <label key={resume.id} className={`flex items-start gap-3 rounded-control border border-line p-3 ${ok ? "cursor-pointer hover:bg-tint" : "opacity-70"}`}>
            <input
              type="radio"
              name="library-resume"
              value={resume.id}
              checked={selectedId === resume.id}
              disabled={!ok}
              onChange={() => onSelect(resume)}
              className="mt-1 h-4 w-4 accent-primary-600"
            />
            <span className="min-w-0">
              <span className="block break-all font-semibold text-ink">{resume.name}</span>
              {!ok && <span className="block text-sm text-muted">{t("source.unsupportedLibraryFile", { formats: allowed.join(", ") })}</span>}
            </span>
          </label>
        );
      })}
    </fieldset>
  );
};

export default LibraryPicker;
