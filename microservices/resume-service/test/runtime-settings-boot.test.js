// T011: boot() starts the runtime settings reader without waiting for it, and stays offline while USER_SERVICE_URL is unset.
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("../src/server");

const fake = (calls, name) => () => ({ start: async () => { calls.push(name); } });

test("boot starts the reader first, with the service logger, and does not wait for its first load", async () => {
  const calls = []; const logger = { name: "resume-service" }; let startArgs;
  const runtimeSettings = { start: (args) => { startArgs = args; calls.push("settings"); return new Promise(() => {}); } }; // never settles
  await boot({ pool: {}, logger, start: async () => { calls.push("service"); } }, { createEventPublisher: fake(calls, "publisher"), createEventConsumer: fake(calls, "consumer"), runtimeSettings });
  assert.deepEqual(calls, ["settings", "service", "publisher", "consumer"]);
  assert.equal(startArgs.logger, logger);
});

test("boot with the real reader and no USER_SERVICE_URL: no call to user-service", async () => {
  const saved = { url: process.env.USER_SERVICE_URL, fetch: globalThis.fetch };
  delete process.env.USER_SERVICE_URL;
  let fetched = 0;
  globalThis.fetch = async () => { fetched += 1; throw new Error("no network in this test"); };
  try {
    const calls = [];
    await boot({ pool: {}, logger: {}, start: async () => { calls.push("service"); } }, { createEventPublisher: fake(calls, "publisher"), createEventConsumer: fake(calls, "consumer") });
    assert.equal(fetched, 0);
    assert.deepEqual(calls, ["service", "publisher", "consumer"]);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.url !== undefined) process.env.USER_SERVICE_URL = saved.url;
  }
});
