import assert from "node:assert/strict";
import test from "node:test";
import { isJobLive, jobDisplayStatus } from "../../src/utils/job-visibility.js";

test("an open job waiting for approval, or rejected, is not shown as active", () => {
  for (const approvalStatus of ["pending", "rejected"]) {
    for (const status of ["active", "Published", undefined]) {
      assert.deepEqual(jobDisplayStatus({ status, approvalStatus }), { group: "approvalStatus", value: approvalStatus });
      assert.equal(isJobLive({ status, approvalStatus }), false);
    }
  }
});

test("approved jobs, drafts and closed jobs keep their own status", () => {
  assert.deepEqual(jobDisplayStatus({ status: "active", approvalStatus: "approved" }), { group: "jobStatus", value: "active" });
  assert.deepEqual(jobDisplayStatus({ status: "Draft", approvalStatus: "pending" }), { group: "jobStatus", value: "Draft" });
  assert.equal(isJobLive({ status: "active" }), true); // older API without approvalStatus
  assert.equal(isJobLive({ status: "Closed", approvalStatus: "approved" }), false);
});
