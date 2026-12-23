// T011: boot() starts the runtime settings reader without waiting for it, and stays offline while USER_SERVICE_URL is unset.
const test = require("node:test");
const assert = require("node:assert/strict");
const { boot } = require("../src/server");

const fakes = (order) => ({
  createEventConsumer: () => ({ start: async () => order.push("consumer"), stop: async () => {} }),
  createJdWorker: () => ({ start: () => order.push("worker"), stop: async () => {} }),
  createHandoffReconciler: () => ({ start: () => order.push("reconciler"), stop: async () => {} }),
});

test("boot starts the reader first, with the service logger, and does not wait for its first load", async () => {
  const order = []; const logger = { name: "interview-service" }; let startArgs;
  const runtimeSettings = { start: (args) => { startArgs = args; order.push("settings"); return new Promise(() => {}); } }; // never settles
  await boot({ pool: {}, logger, start: async () => order.push("service") }, { ...fakes(order), runtimeSettings });
  assert.deepEqual(order, ["settings", "service", "consumer", "worker", "reconciler"]);
  assert.equal(startArgs.logger, logger);
});

test("boot with the real reader and no USER_SERVICE_URL: no call to user-service", async () => {
  const saved = { url: process.env.USER_SERVICE_URL, fetch: globalThis.fetch };
  delete process.env.USER_SERVICE_URL;
  let fetched = 0;
  globalThis.fetch = async () => { fetched += 1; throw new Error("no network in this test"); };
  try {
    const order = [];
    await boot({ pool: {}, logger: {}, start: async () => order.push("service") }, fakes(order));
    assert.equal(fetched, 0);
    assert.deepEqual(order, ["service", "consumer", "worker", "reconciler"]);
  } finally {
    globalThis.fetch = saved.fetch;
    if (saved.url !== undefined) process.env.USER_SERVICE_URL = saved.url;
  }
});
