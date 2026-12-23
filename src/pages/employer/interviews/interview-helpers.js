// Stages the "move to the next stage" dialog can offer (values sent to the API; labels are employer:interviews.modal.options.<value>).
// The admin can hide some of them (spec 021 US7): the page offers only the ones still visible.
export const NEXT_STATUS_OPTIONS = ["interview_scheduled", "interviewed", "offered", "accepted", "rejected"];

/** The stage codes of NEXT_STATUS_OPTIONS that appear in `choices` ([{ code }] from useApplicationStatusOptions().choicesFor(current stage)). */
export const offeredNextStatuses = (choices) => NEXT_STATUS_OPTIONS.filter((code) => choices.some((choice) => choice.code === code));

/** The stage to send: `wanted` while it is offered, else the first offered one (the default pick was hidden); `wanted` when nothing is offered. */
export const chosenNextStatus = (offered, wanted) => (offered.includes(wanted) ? wanted : (offered[0] ?? wanted));

/** Display name of the candidate on an application record (several backend shapes), or null. */
export const candidateNameOf = (app) => app.user?.name || app.applicantName || app.name || null;
