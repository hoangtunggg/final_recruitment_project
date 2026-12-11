// The FE pins the notice version it shows; a different server version means "reload", never a silent grant (M4).
import assert from "node:assert/strict";
import test from "node:test";
import { CV_STUDIO_NOTICE_VERSION, noticeStatus } from "../../src/utils/resume-studio/consent-notice.js";
import { ACTIONS, describeStudioError } from "../../src/services/studio-errors.js";
import { featureOn } from "../../src/utils/resume-studio/apply-flow.js";

test("the pinned notice version matches the backend default", () => {
  assert.equal(CV_STUDIO_NOTICE_VERSION, "v1");
});

test("noticeStatus: current only when the server's version equals the pinned one", () => {
  assert.equal(noticeStatus({ notice_version: "v1" }, null), "current");
  assert.equal(noticeStatus({ notice_version: "v2" }, null), "outdated");
  assert.equal(noticeStatus({ notice_version: "v1" }, { code: "notice_version_outdated" }), "outdated");
  assert.equal(noticeStatus({ notice_version: "v1" }, { code: "consent_unavailable" }), "current");
  assert.equal(noticeStatus(undefined, null), "unknown");
  assert.equal(noticeStatus({}, null), "unknown");
});

test("409 notice_version_outdated asks to refresh the consent", () => {
  const d = describeStudioError({ status: 409, code: "notice_version_outdated" });
  assert.equal(d.action, ACTIONS.REFRESH_CONSENT);
});

test("featureOn: review / rewrite buttons need capabilities.features.<name> === true (M5)", () => {
  assert.equal(featureOn({ features: { review: true, rewrite: false } }, "review"), true);
  assert.equal(featureOn({ features: { review: true, rewrite: false } }, "rewrite"), false);
  assert.equal(featureOn({ features: {} }, "review"), false);
  assert.equal(featureOn({ features: { review: "yes" } }, "review"), false);
  assert.equal(featureOn({}, "review"), false);
  assert.equal(featureOn(undefined, "review"), false);
});
