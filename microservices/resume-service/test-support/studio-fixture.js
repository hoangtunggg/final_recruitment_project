// SQL test fixture: isolated schema + studio router on a local HTTP server, with grant/create helpers.
const kit = require("./studio-kit");
const { studioRouter } = require("../src/studio/studio-router");

async function setup() {
  const db = await kit.createSchema();
  const app = await kit.startApp(studioRouter(db.pool));
  const grant = (u) => app.call("PUT", "/studio/consents/cv_studio", { as: u, body: { notice_version: "v1" } });
  const create = (u, extra = {}) => app.call("POST", "/studio/documents", { as: u, body: { title: "CV", content: kit.validResume(), extraction_info: kit.EXTRACTION, ...extra } });
  return { ...db, app, grant, create, close: async () => { await app.close(); await db.drop(); } };
}

module.exports = { setup };
