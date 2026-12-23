import assert from "node:assert/strict";
import test from "node:test";
import { readAuditDetails, shortId } from "../../src/utils/audit-log-text.js";
import { knownNotification, notificationPath } from "../../src/utils/notification-text.js";

test("audit details: deleted account, role and status changes are read; other text is left alone", () => {
  assert.deepEqual(readAuditDetails("Deleted user: Lê (An) Bình (a@b.vn), ID: 332d878a-233e, Role: employer"), {
    kind: "deleted", name: "Lê (An) Bình", email: "a@b.vn", role: "employer",
  });
  assert.deepEqual(readAuditDetails('{"role":"admin"}'), { kind: "role", value: "admin" });
  assert.deepEqual(readAuditDetails('{"status":"blocked"}'), { kind: "status", value: "blocked" });
  for (const other of ["Exported report", "{}", "null", "", undefined]) assert.equal(readAuditDetails(other), null);
  assert.equal(shortId("f8958311-9618-4cb7"), "f8958311");
});

test("notifications written by the system are recognised, with or without metadata", () => {
  const title = "Application status updated";
  assert.deepEqual(knownNotification({ title, message: "Your application is now under_review." }), { kind: "statusUpdated", status: "under_review" });
  assert.deepEqual(knownNotification({ title, message: "x", metadata: { status: "hired" } }), { kind: "statusUpdated", status: "hired" });
  assert.deepEqual(knownNotification({ title: "Application submitted" }), { kind: "submitted" });
  assert.deepEqual(knownNotification({ title: "New application received", metadata: { applicantName: "Lê An", jobTitle: "Backend" } }), { kind: "newApplication", name: "Lê An", job: "Backend" });
  assert.equal(knownNotification({ title, message: "free text" }), null);
  assert.equal(knownNotification({ title: "Bảo trì hệ thống" }), null);
});

test("a notification opens only paths of this site", () => {
  assert.equal(notificationPath("/dashboard"), "/dashboard");
  for (const link of ["//evil.test", "/\\evil.test", "https://evil.test", "javascript:alert(1)", null]) assert.equal(notificationPath(link), null);
});
