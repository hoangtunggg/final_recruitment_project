// Track detection around the interview setup form (ai-service POST /api/track/detect):
//  - detectForJob(): a job opened from a link -> track preselected + locked (sure), preselected + popup (unsure),
//    or a popup to pick the nearest one (no question bank for this job). A failed call falls back to the old
//    keyword guess, unlocked and silent.
//  - reviewCvTrack(): at submit, a CV that parsed as "low" relevance for the chosen track -> one detection call, then
//    a popup so the candidate decides before the interview starts. Never blocks: a failed call just continues.
// The popup is a promise-based dialog (useInterviewConfirm state) rendered by <InterviewTrackDialog />.
import { useCallback, useRef, useState } from "react";
import { buildCvTrackSummary } from "../components/interview/build-cv-track-summary";
import { guessTrackFromJob } from "../components/interview/guess-track-from-job";
import { TRACK_IDS } from "../components/interview/interview-constants";
import { DETECT_TEXT_MIN, detectTrack } from "../services/interviewService";
import useInterviewConfirm from "./useInterviewConfirm";

/** The catalog lives on the server: an id the select has no option for counts as "no track". */
const knownTrack = (id) => (TRACK_IDS.includes(id) ? id : null);

/** ai-service reasons are sentences ("Tin nói về React."): drop the final dot so they read well inside brackets. */
const tidyReason = (reason) => String(reason || "").trim().replace(/[.\s]+$/, "");

/** @param {{setTrack: Function}} options setTrack = state setter of the selected track */
export default function useInterviewTrackDetection({ setTrack }) {
  const [detecting, setDetecting] = useState(false);
  const [locked, setLocked] = useState(false);
  const pickedByUser = useRef(false); // a pick made while the call was running wins over its answer
  const { ask, request, settle } = useInterviewConfirm();

  /** Change handler of the track select (a manual pick). */
  const pickTrack = useCallback(
    (id) => {
      pickedByUser.current = true;
      setTrack(id);
    },
    [setTrack]
  );
  const unlock = useCallback(() => setLocked(false), []);

  /** Job opened from a link: `text` is the JD that was put in the form. `signal` aborts on leaving the page. */
  const detectForJob = useCallback(
    async (job, text, signal) => {
      const keywordGuess = () => setTrack((current) => current || guessTrackFromJob(job));
      if (text.length < DETECT_TEXT_MIN) return keywordGuess();
      setDetecting(true);
      let result = null;
      try {
        result = await detectTrack({ title: job.title || "", text }, signal);
      } catch {
        /* network / 429 / 5xx: keyword guess below */
      }
      if (signal.aborted) return undefined;
      setDetecting(false);
      if (!result) return keywordGuess();
      if (pickedByUser.current) return undefined;

      const found = knownTrack(result.track);
      if (found && result.confidence === "high") {
        setTrack(found);
        setLocked(true);
        return undefined;
      }
      if (found) setTrack(found); // unsure: preselected, the popup asks to confirm
      const chosen = await ask({
        kind: found ? "jobUnsure" : "jobNone",
        track: found,
        reason: tidyReason(result.reason),
        selected: found || "",
      });
      if (chosen && !signal.aborted) setTrack(chosen);
      return undefined;
    },
    [ask, setTrack]
  );

  /**
   * Submit step for a CV that is "low" relevance for `chosen`. Returns what to do next:
   * {action: "keep"} continue as is | {action: "switch", track} re-parse for the CV's track | {action: "back"} stop.
   */
  const reviewCvTrack = useCallback(
    async (cv, chosen) => {
      const summary = buildCvTrackSummary(cv);
      let cvTrack = null;
      if (summary.length >= DETECT_TEXT_MIN) {
        try {
          cvTrack = knownTrack((await detectTrack({ title: cv.headline || "", text: summary })).track);
        } catch {
          return { action: "keep" }; // detection is a courtesy: never stop the interview for it
        }
      }
      const differs = Boolean(cvTrack) && cvTrack !== chosen;
      const answer = await ask({ kind: differs ? "cvMismatch" : "cvLow", track: chosen, cvTrack: differs ? cvTrack : null });
      if (answer === "keep") return { action: "keep" };
      setLocked(false); // leaving the job's track (switch) or going back to pick one: the select is free again
      return answer === "switch" ? { action: "switch", track: cvTrack } : { action: "back" };
    },
    [ask]
  );

  return { detecting, locked, unlock, pickTrack, detectForJob, reviewCvTrack, dialog: { request, settle } };
}
