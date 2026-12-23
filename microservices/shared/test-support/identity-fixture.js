// Test double of identity-service's account lookup, for service tests that send hand-signed JWTs.
// The shared auth() middleware asks GET {IDENTITY_SERVICE_URL}/api/auth/internal/users/:id (x-internal-service-token) on every request and
// refuses the token unless the account exists, is active and still has the token's role. Tests register each user they sign a token for
// (registerIdentity) and keep this server open while their app runs. Never bypass the check in production code.
// Same behaviour as the local copy in resume-service/test-support/studio-kit.js.
const http = require("node:http");

const identities = new Map();
let fixture;
let users = 0;

/** Remember an account for the lookup: active unless `user.status` says otherwise; role must equal the JWT's role. */
function registerIdentity(user) {
  if (user?.id) identities.set(String(user.id), { status: "active", ...user });
}

/** Start the lookup server (once; reference-counted) and point IDENTITY_SERVICE_URL at it. */
async function openIdentityFixture() {
  users += 1;
  if (!fixture) {
    fixture = (async () => {
      const previousUrl = process.env.IDENTITY_SERVICE_URL;
      const server = http.createServer((req, res) => {
        const id = decodeURIComponent(req.url.match(/^\/api\/auth\/internal\/users\/([^/?]+)$/)?.[1] ?? "");
        const account = identities.get(id);
        const authorized = req.headers["x-internal-service-token"] === process.env.INTERNAL_SERVICE_TOKEN;
        res.writeHead(!authorized ? 401 : account ? 200 : 404, { "content-type": "application/json" });
        res.end(JSON.stringify({ success: authorized && Boolean(account), data: authorized ? account : undefined }));
      });
      await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
      server.unref(); // a test that forgets closeIdentityFixture() must not keep its process alive
      process.env.IDENTITY_SERVICE_URL = `http://127.0.0.1:${server.address().port}`;
      return { server, previousUrl };
    })();
  }
  return fixture;
}

/** Stop the lookup server when the last user closes it (an open server would keep `node --test` from exiting). */
async function closeIdentityFixture() {
  if (!fixture || --users > 0) return;
  const { server, previousUrl } = await fixture;
  fixture = undefined;
  await new Promise((resolve) => { server.closeAllConnections?.(); server.close(resolve); });
  if (previousUrl === undefined) delete process.env.IDENTITY_SERVICE_URL;
  else process.env.IDENTITY_SERVICE_URL = previousUrl;
  identities.clear();
}

module.exports = { registerIdentity, openIdentityFixture, closeIdentityFixture };
