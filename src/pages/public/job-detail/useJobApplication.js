import { useCallback, useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { cvFileOf, isReadableCv } from "../../../components/interview/interview-cv-source";
import useStudioLibrary from "../../../hooks/useStudioLibrary";
import { applicationService } from "../../../services/applicationService";
import { resumeService } from "../../../services/resumeService";

const MAX_RESUME_BYTES = 5 * 1024 * 1024;
const EMPTY_FORM = {
  phone: "",
  experience: "",
  education: "",
  skills: "",
  coverLetter: "",
  resume: null,
};
// The CV carries education / experience / skills, so only the phone and the CV are required; the rest is optional
// (application-service accepts every field as optional).
const REQUIRED_FIELDS = ["phone"];

/**
 * State + validation + submit for the "apply" modal. The payload sent to the API is unchanged;
 * only messages are translated (`public:apply.errors.*`). The CV is a saved one or a new file (interview-cv-source.js);
 * it starts on `preferredResumeId` (just made in CV Studio), else on the default CV.
 */
const useJobApplication = (jobId, applicantName, preferredResumeId = null) => {
  const { t } = useTranslation("public");
  const [open, setOpen] = useState(false);
  const [data, setData] = useState(EMPTY_FORM);
  const [errors, setErrors] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);

  const { resumes } = useStudioLibrary(open);
  const suggested = resumes.find((r) => r.id === preferredResumeId) ?? resumes.find((r) => r.isDefault);
  const cv = data.resume ?? (isReadableCv(suggested) ? { kind: "saved", resume: suggested } : null);

  const openModal = useCallback(() => {
    setSuccess(false);
    setOpen(true);
  }, []);
  const closeModal = useCallback(() => setOpen(false), []);

  // Escape closes the dialog (keyboard users), unless a request is in flight.
  useEffect(() => {
    if (!open) return undefined;
    const onKeyDown = (event) => {
      if (event.key === "Escape" && !submitting) setOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, submitting]);

  const handleChange = (event) => {
    const { name, value } = event.target;
    setData((prev) => ({ ...prev, [name]: value }));
    if (errors[name]) setErrors((prev) => ({ ...prev, [name]: "" }));
  };

  /** Returns false when a new file is refused. */
  const handleCv = (next) => {
    const file = next?.kind === "file" ? next.file : null;
    if (file && /\.doc$/i.test(file.name)) {
      // Legacy .doc is not accepted by the resume service: explain how to convert instead of failing on submit.
      setErrors((prev) => ({ ...prev, resume: t("apply.errors.docNotSupported") }));
      return false;
    }
    if (file && file.size > MAX_RESUME_BYTES) {
      setErrors((prev) => ({ ...prev, resume: t("apply.errors.fileTooLarge") }));
      return false;
    }
    setErrors((prev) => ({ ...prev, resume: "" }));
    setData((prev) => ({ ...prev, resume: next }));
    return true;
  };

  const validate = () => {
    const next = {};
    REQUIRED_FIELDS.forEach((field) => {
      if (!data[field].trim()) next[field] = t(`apply.errors.${field}`);
    });
    if (!cv) next.resume = t("apply.errors.resumeRequired");
    setErrors(next);
    return Object.keys(next).length === 0;
  };

  const submit = async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    if (!validate()) {
      // The missing field may be scrolled out of sight: go to it once the errors are on screen.
      requestAnimationFrame(() => form.querySelector('[aria-invalid="true"]')?.focus());
      return;
    }
    setErrors((prev) => ({ ...prev, form: "" }));

    setSubmitting(true);
    try {
      const resume = await cvFileOf(cv, resumeService.fetchResumeFile);
      const response = await applicationService.submitApplication({
        jobId,
        applicantName: applicantName || undefined,
        applicantPhone: data.phone,
        experience: data.experience,
        education: data.education,
        skills: data.skills,
        coverLetter: data.coverLetter,
        availability: "Immediate",
        resume,
      });

      if (!(response.success || response.id || response.data)) {
        throw new Error(response.error || "Failed to submit application");
      }

      setSuccess(true);
      setData(EMPTY_FORM);

      // Global + storage events keep an open dashboard tab in sync (behaviour unchanged).
      const eventData = { jobId, timestamp: Date.now() };
      window.dispatchEvent(new CustomEvent("applicationSubmitted", { detail: eventData }));
      localStorage.setItem("applicationSubmitted", JSON.stringify(eventData));
      localStorage.setItem("applicationSubmittedTimestamp", Date.now().toString());

      setTimeout(() => {
        setOpen(false);
        setSuccess(false);
      }, 2200);
    } catch (err) {
      console.error("Error submitting application:", err);
      setErrors((prev) => ({
        ...prev,
        form: err.code === "saved_cv_unavailable" ? t("apply.errors.savedCvFailed") : err.response?.data?.error || t("apply.errors.submitFailed"),
      }));
    } finally {
      setSubmitting(false);
    }
  };

  return { open, openModal, closeModal, data, errors, submitting, success, cv, handleChange, handleCv, submit };
};

export default useJobApplication;
