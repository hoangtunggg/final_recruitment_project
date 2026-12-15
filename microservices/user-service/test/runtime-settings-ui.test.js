// GET /settings/ui (spec 021 T044, US7): the application status list for any signed-in screen, and the registry key behind it.
const test = require("node:test");
const assert = require("node:assert/strict");
const { SETTINGS_REGISTRY, defaultOf, getDefinition } = require("@jobportal/service-kit");
const { startApp } = require("../test-support/settings-app");
const { fakeSettingsPool } = require("../test-support/fake-settings-pool");

const KEY = "applications.status_options";
const defaults = () => defaultOf(getDefinition(KEY));
const stored = (value, version = 1) => ({ value: { v: value }, version });
const edited = (edit) => {
  const list = defaults();
  edit(list);
  return list;
};
const uiCall = (app, options) => app.call("GET", "/settings/ui", options);

test("the key is registered: group applications, never public, so it is not on /settings/public", () => {
  const definition = SETTINGS_REGISTRY.find((candidate) => candidate.key === KEY);
  assert.deepEqual([definition.group, definition.type, definition.public], ["applications", "status_options", false]);
});

test("a token is required: none, a garbage one or a non-bearer header -> 401 (the opposite of /settings/public)", async () => {
  const app = await startApp(fakeSettingsPool(), { env: {} });
  try {
    assert.equal((await uiCall(app, { as: null })).status, 401);
    for (const authorization of ["Bearer not.a.token", "Basic abc", "garbage"]) assert.equal((await uiCall(app, { as: null, headers: { authorization } })).status, 401, authorization);
  } finally { await app.stop(); }
});

test("any signed-in role gets the same answer: { status_options } and nothing next to it", async () => {
  const app = await startApp(fakeSettingsPool(), { env: {} });
  try {
    for (const role of ["candidate", "employer", "admin"]) {
      const response = await uiCall(app, { as: role });
      assert.equal(response.status, 200, role);
      const body = await response.json();
      assert.deepEqual(Object.keys(body), ["status_options"], "the contract shape, no success wrapper");
      assert.deepEqual(body.status_options, defaults(), `${role}: no row -> the default`);
    }
  } finally { await app.stop(); }
});

test("a saved list wins over the default and comes back sorted by order", async () => {
  const saved = edited((list) => {
    list.find((item) => item.code === "interviewed").visible = false;
    list.find((item) => item.code === "shortlisted").label_vi = "Vòng 2";
    list.reverse().forEach((item, index) => { item.order = index + 1; }); // array order is the reverse of `order` on purpose
  });
  const app = await startApp(fakeSettingsPool({ [KEY]: stored(saved) }), { env: {} });
  try {
    const { status_options: list } = await (await uiCall(app, { as: "employer" })).json();
    assert.deepEqual(list.map((item) => item.order), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
    assert.deepEqual(list.map((item) => item.code), [...defaults().map((item) => item.code)].reverse());
    assert.equal(list.find((item) => item.code === "interviewed").visible, false);
    assert.equal(list.find((item) => item.code === "shortlisted").label_vi, "Vòng 2");
    assert.equal(list.length, 9, "a hidden status stays in the list: the screen still needs its label");
  } finally { await app.stop(); }
});

test("a stored value that fails the registry check (pending hidden, a code missing, wrong shape) is skipped: the default is served", async () => {
  const bad = [
    edited((list) => { list[0].visible = false; }),
    edited((list) => list.pop()),
    edited((list) => { list[1].order = 1; }),
    "interviewed",
    null,
  ];
  for (const value of bad) {
    const app = await startApp(fakeSettingsPool({ [KEY]: stored(value) }), { env: {} });
    try {
      assert.deepEqual((await (await uiCall(app, { as: "candidate" })).json()).status_options, defaults(), JSON.stringify(value));
    } finally { await app.stop(); }
  }
  const app = await startApp(fakeSettingsPool({ [KEY]: { value: { not_v: 1 }, version: 1 } }), { env: {} }); // a row without {"v": ...}
  try {
    assert.deepEqual((await (await uiCall(app, { as: "candidate" })).json()).status_options, defaults());
  } finally { await app.stop(); }
});

test("the answer is a copy: serving it never changes the registry default", async () => {
  const app = await startApp(fakeSettingsPool(), { env: {} });
  try {
    await uiCall(app, { as: "admin" });
    assert.deepEqual(defaults(), getDefinition(KEY).default);
    assert.ok(defaults().every((item) => item.visible === true));
  } finally { await app.stop(); }
});

test("the endpoint reads only its own key and writes nothing", async () => {
  const pool = fakeSettingsPool({ [KEY]: stored(defaults()), "cv_studio.daily_limit": stored(77) });
  const app = await startApp(pool, { env: {} });
  try {
    await uiCall(app, { as: "candidate" });
    const asked = pool.calls.filter(({ sql }) => /FROM system_settings/.test(sql)).flatMap(({ params }) => params[0] ?? []);
    assert.deepEqual(asked, [KEY]);
    assert.equal(pool.history.length, 0);
    assert.ok(pool.calls.every(({ sql }) => /^SELECT/.test(sql)));
  } finally { await app.stop(); }
});

test("an admin can save the key through the runtime route and the new list is what /settings/ui serves; pending cannot be hidden", async () => {
  const pool = fakeSettingsPool();
  const app = await startApp(pool, { env: {} });
  try {
    const hidden = edited((list) => { list.find((item) => item.code === "interviewed").visible = false; });
    const put = (value) => app.call("PUT", "/settings/runtime", { body: { changes: [{ key: KEY, value, version: 0 }] } });

    const refused = await put(edited((list) => { list[0].visible = false; }));
    assert.equal(refused.status, 400);
    assert.deepEqual((await refused.json()).details, [{ key: KEY, reason: "not_allowed", path: "pending.visible" }]);
    assert.equal(pool.rows.size, 0, "a refused save writes nothing");

    assert.equal((await put(hidden)).status, 200);
    assert.equal((await (await uiCall(app, { as: "employer" })).json()).status_options.find((item) => item.code === "interviewed").visible, false);

    const listed = await (await app.call("GET", "/settings/runtime")).json();
    assert.equal(listed.data.items.find((item) => item.key === KEY).source, "ui");
    assert.equal((await app.call("GET", "/settings/runtime", { as: "employer" })).status, 403, "editing stays admin-only");
  } finally { await app.stop(); }
});
