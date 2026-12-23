// Setup form of the interview (track, level, duration, CV, JD) plus the things around it: today's quota and
// the optional FSD job (?jobId=...) that prefills the JD and gets its track detected (useInterviewTrackDetection).
// submit() parses the CV / JD with ai-service (warning when the CV does not fit the track), loads the STT phrases
// and hands the finished configuration to onReady().
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { DEFAULT_DURATION, DEFAULT_LEVEL } from "../components/interview/interview-constants";
import { cvFileOf } from "../components/interview/interview-cv-source";
import { levelForJob } from "../components/interview/interview-start-preset";
import { describeInterviewError, isUnauthorized } from "../services/interviewErrors";
import {
  fetchJob,
  fetchQuota,
  fetchSttPhrases,
  parseCv,
  parseJd,
} from "../services/interviewService";
import { resumeService } from "../services/resumeService";
import { handoffJobFailed } from "../utils/interview-handoff/handoff-wiring";
import useInterviewTrackDetection from "./useInterviewTrackDetection";

const JOB_ID_PATTERN = /^[0-9a-f-]{36}$/i; // same check as interview-service before it stores job_id

/** Text put in the JD box for a job: title, description, requirements. */
const composeJobDescription = (job, requirementsHeading) =>
  [job.title, job.description, job.requirements && `${requirementsHeading}\n${job.requirements}`]
    .filter(Boolean)
    .join("\n\n");

/**
 * @param {{jobId: string|null, active: boolean, onReady: Function, onUnauthorized: Function, handoff?: object|null,
 *   preset?: {track: string, level: string|null}|null}} options
 *   active = the setup screen is showing (quota is re-read every time the user comes back to it)
 */
export default function useInterviewSetup({ jobId, active, onReady, onUnauthorized, handoff = null, preset = null }) {
  const { t } = useTranslation("interview");
  const [track, setTrack] = useState(preset?.track ?? "");
  const [level, setLevel] = useState(preset?.level ?? DEFAULT_LEVEL);
  const levelChosen = useRef(Boolean(preset?.level)); // picked by the user or repeated: the job does not change it
  const [duration, setDuration] = useState(DEFAULT_DURATION);
  const [cvSource, setCvSource] = useState(null); // saved CV or uploaded file, see interview-cv-source.js
  const [jdText, setJdText] = useState("");
  const [job, setJob] = useState(null);
  const [jobState, setJobState] = useState(() => {
    if (!jobId) return "none";
    return JOB_ID_PATTERN.test(jobId) ? "loading" : "failed";
  }); // none | loading | ready | failed
  const [quota, setQuota] = useState(null);
  const [status, setStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const detection = useInterviewTrackDetection({ setTrack });
  const { detectForJob, reviewCvTrack } = detection;

  // Job from the link: prefill the JD, then detect the track from it (both stay editable).
  const requirementsHeading = t("setup.jobRequirements");
  useEffect(() => {
    if (!jobId || !JOB_ID_PATTERN.test(jobId)) return undefined;
    const controller = new AbortController();
    fetchJob(jobId, controller.signal)
      .then((data) => {
        const text = composeJobDescription(data, requirementsHeading);
        setJob(data);
        setJdText(text);
        if (!levelChosen.current) setLevel(levelForJob(data) ?? DEFAULT_LEVEL);
        setJobState("ready"); // the form is usable at once; the track arrives when detection is done
        if (!preset?.track) detectForJob(data, text, controller.signal); // a repeated interview keeps its track; never rejects: failures fall back to the keyword guess
      })
      .catch((error) => {
        if (error.name !== "AbortError") setJobState("failed");
      });
    return () => controller.abort();
    // The heading is read once per job load; a later language switch must not overwrite what the user edited.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [jobId]);

  // Quota: shown on the setup screen; an expired token is noticed here first.
  useEffect(() => {
    if (!active) return undefined;
    const controller = new AbortController();
    fetchQuota(controller.signal)
      .then(setQuota)
      .catch((error) => {
        if (isUnauthorized(error)) onUnauthorized();
      });
    return () => controller.abort();
  }, [active, onUnauthorized]);

  const quotaExhausted = quota !== null && quota.remaining <= 0;

  const submit = useCallback(async () => {
    if (handoff?.blocking) {
      setStatus({ key: "handoff.decide", tone: "warn" }); // agree to the review or remove it: never a silent start without it
      return;
    }
    if (handoffJobFailed({ state: handoff?.state, jobId, jobState })) {
      setStatus({ key: "handoff.jobFailed", tone: "warn" }); // the start would be a job mismatch (409)
      return;
    }
    if (!track) {
      setStatus({ key: "setup.pickTrack", tone: "warn" });
      return;
    }
    if (quotaExhausted) {
      setStatus({ key: "errors.quotaExceeded", tone: "error" });
      return;
    }
    setSubmitting(true);
    try {
      let cv = null;
      let jd = null;
      let finalTrack = track; // setTrack() does not change this closure's `track`, so the choice is kept here
      if (cvSource) {
        setStatus({ key: "setup.parsingCv" });
        const cvFile = await cvFileOf(cvSource, resumeService.fetchResumeFile);
        cv = await parseCv(cvFile, finalTrack);
        if (cv.track_relevance === "low") {
          // The CV hardly fits this track: one detection call + a popup before anything else is spent on the track.
          const review = await reviewCvTrack(cv, finalTrack);
          if (review.action === "back") {
            setStatus(null);
            return;
          }
          if (review.action === "switch") {
            finalTrack = review.track;
            setTrack(finalTrack);
            setStatus({ key: "setup.parsingCv" });
            cv = await parseCv(cvFile, finalTrack); // relevance is judged against the new track; not checked again
          }
        }
      }
      if (jdText.trim()) {
        setStatus({ key: "setup.parsingJd" });
        jd = await parseJd(finalTrack, jdText.trim());
      }
      const phrases = await fetchSttPhrases(finalTrack);
      setStatus(null);
      onReady({
        track: finalTrack,
        level,
        duration,
        cv,
        jd,
        phrases,
        jobId: jobState === "ready" ? job.id : null,
        jobTitle: jobState === "ready" ? job.title : null,
        handoffReviewId: handoff?.reviewId,
      });
    } catch (error) {
      if (isUnauthorized(error)) onUnauthorized();
      else setStatus(describeInterviewError(error));
    } finally {
      setSubmitting(false);
    }
  }, [
    track,
    quotaExhausted,
    cvSource,
    jdText,
    level,
    duration,
    jobState,
    job,
    reviewCvTrack,
    onReady,
    onUnauthorized,
    handoff,
    jobId,
  ]);

  const pickLevel = useCallback((next) => {
    levelChosen.current = true;
    setLevel(next);
  }, []);

  return {
    track,
    setTrack: detection.pickTrack, // the select's handler: a manual pick beats a late detection result
    trackDetection: { detecting: detection.detecting, locked: detection.locked, unlock: detection.unlock },
    trackDialog: detection.dialog, // {request, settle} for <InterviewTrackDialog />
    level,
    setLevel: pickLevel,
    duration,
    setDuration,
    cv: cvSource,
    setCv: setCvSource,
    jdText,
    setJdText,
    job,
    jobState,
    quota,
    quotaExhausted,
    status,
    submitting,
    submit,
  };
}
