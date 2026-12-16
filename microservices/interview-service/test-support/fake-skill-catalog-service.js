// Stands in for user-service's GET /api/users/internal/skill-catalog/:id on 127.0.0.1 (spec 021 US6) and sets what the runtime reader holds
// for the two settings the interview-service client looks at. Each test creates its own and calls restore() when done.
//   versions  Map id -> { id, status, content }  (what the endpoint knows)
//   calls     [{ id, token }] one per request received
//   status    force a status for every answer (e.g. 500); `body` forces the JSON of a 200
const http = require("node:http");
const { runtimeSettings } = require("@jobportal/service-kit");
const { resetCatalogCache } = require("../src/cv-studio/skill-catalog-client");

const ID_A = "a".repeat(64);
const ID_B = "b".repeat(64);
const CONTENT = { skills: [
  { slug: "kubernetes", name: "Kubernetes", aliases: ["k8s", "kube"], group: "devops", active: true },
  { slug: "docker", name: "Docker", aliases: [], group: "devops", active: false, merged_into: "kubernetes" },
  { slug: "java", name: "Java", aliases: ["java core"], group: "backend", active: true },
] };

async function startCatalogService() {
  const service = { versions: new Map([[ID_A, { id: ID_A, status: "published", content: CONTENT }]]), calls: [], status: null, body: null };
  const server = http.createServer((req, res) => {
    const id = new URL(req.url, "http://x").pathname.split("/").pop();
    service.calls.push({ id, token: req.headers["x-internal-service-token"] });
    const row = service.versions.get(id);
    const [status, body] = service.status ? [service.status, { error: "x" }] : row ? [200, service.body ?? row] : [404, { error: "not found" }];
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(body));
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  process.env.USER_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
  resetCatalogCache();
  /** on = the flag skill_catalog.enabled; published = id the setting skills.catalog_version holds ("" = nothing published). */
  service.set = ({ on, published = "" }) => {
    if (on) process.env.SKILL_CATALOG_ENABLED = "true"; else delete process.env.SKILL_CATALOG_ENABLED;
    runtimeSettings.setValuesForTests(published ? { "skills.catalog_version": published } : {});
  };
  service.stop = async () => {
    service.set({ on: false });
    delete process.env.USER_SERVICE_URL;
    resetCatalogCache();
    server.closeAllConnections?.();
    await new Promise((resolve) => server.close(resolve));
  };
  return service;
}

module.exports = { startCatalogService, ID_A, ID_B, CONTENT };
