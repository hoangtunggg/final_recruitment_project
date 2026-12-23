// Spec 021 T017: resume-service reads the CV Studio switch from the runtime reader on every call: a saved value beats the env
// (both ways) with no restart, and with nothing saved the env behaviour is unchanged ("true" only).
const test = require("node:test");
const assert = require("node:assert/strict");
const { runtimeSettings } = require("@jobportal/service-kit");
const { studioEnabled } = require("../src/studio/consent-store");

test("studioEnabled: saved value > env; nothing saved -> env, on only for the exact text true", () => {
  const before = process.env.CV_STUDIO_ENABLED;
  try {
    for (const [env, expected] of [["true", true], ["false", false], ["TRUE", false], ["1", false], [undefined, false]]) {
      if (env === undefined) delete process.env.CV_STUDIO_ENABLED; else process.env.CV_STUDIO_ENABLED = env;
      runtimeSettings.setValuesForTests({});
      assert.equal(studioEnabled(), expected, `env ${env}`);
    }
    process.env.CV_STUDIO_ENABLED = "true";
    runtimeSettings.setValuesForTests({ "cv_studio.enabled": false });
    assert.equal(studioEnabled(), false, "saved off beats env on");
    delete process.env.CV_STUDIO_ENABLED;
    runtimeSettings.setValuesForTests({ "cv_studio.enabled": true });
    assert.equal(studioEnabled(), true, "saved on beats env unset");
  } finally {
    runtimeSettings.setValuesForTests({});
    if (before === undefined) delete process.env.CV_STUDIO_ENABLED; else process.env.CV_STUDIO_ENABLED = before;
  }
});
