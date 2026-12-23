const OPEN = ["active", "Published"];

/**
 * What an employer should see as the state of a job. An open job is public only after an admin approves it, so while it
 * waits (or was rejected) the approval state is shown in place of "active".
 * @returns {{ group: "jobStatus" | "approvalStatus", value: string }}
 */
export function jobDisplayStatus({ status, approvalStatus } = {}) {
  const value = status || "active";
  if (OPEN.includes(value) && (approvalStatus === "pending" || approvalStatus === "rejected")) {
    return { group: "approvalStatus", value: approvalStatus };
  }
  return { group: "jobStatus", value };
}

/** Open and visible to candidates. */
export const isJobLive = (job) => {
  const { group, value } = jobDisplayStatus(job);
  return group === "jobStatus" && OPEN.includes(value);
};
