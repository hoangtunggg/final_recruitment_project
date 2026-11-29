// Google sign-in account rules against a real identity_db (migrations 001 + 002 applied).
// Runs only when TEST_DATABASE_URL is set, e.g.
//   TEST_DATABASE_URL=postgresql://postgres@localhost:55432/identity_db npm test
const test = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { createGoogleVerifier, findOrCreateGoogleUser, GoogleSignInError } = require("../src/google-sign-in");

const databaseUrl = process.env.TEST_DATABASE_URL;

test("verifier is disabled when GOOGLE_CLIENT_ID is missing", () => {
  assert.equal(createGoogleVerifier(""), null);
});

test("google sign-in account rules", { skip: !databaseUrl && "TEST_DATABASE_URL not set" }, async (t) => {
  process.env.DATABASE_URL = databaseUrl;
  const pool = require("@jobportal/service-kit").createPool("identity-test");
  const tag = randomUUID().slice(0, 8);
  const google = (overrides = {}) => ({ sub: `sub-${tag}-${randomUUID()}`, email: `g-${tag}-${randomUUID().slice(0, 6)}@example.test`, email_verified: true, name: "Google User", ...overrides });
  t.after(async () => {
    await pool.query("DELETE FROM outbox_events WHERE payload->>'email' LIKE $1", [`%${tag}%`]);
    await pool.query("DELETE FROM users WHERE email LIKE $1", [`%${tag}%`]);
    await pool.end();
  });

  await t.test("first sign-in creates a verified, password-less jobseeker and emits user.registered", async () => {
    const payload = google();
    const { user, created } = await findOrCreateGoogleUser(pool, payload, "admin");
    assert.equal(created, true);
    assert.equal(user.role, "jobseeker", "admin can never be requested");
    assert.equal(user.password_hash, null);
    assert.equal(user.email_verified, true);
    assert.equal(user.google_sub, payload.sub);
    const events = await pool.query("SELECT event_type FROM outbox_events WHERE aggregate_id=$1", [user.id]);
    assert.deepEqual(events.rows.map((row) => row.event_type), ["user.registered"]);

    const again = await findOrCreateGoogleUser(pool, { ...payload, email: payload.email.toUpperCase() }, "employer");
    assert.equal(again.created, false);
    assert.equal(again.user.id, user.id);
    assert.equal(again.user.role, "jobseeker", "role is only used on creation");
  });

  await t.test("employer role is honoured for a new account", async () => {
    const { user } = await findOrCreateGoogleUser(pool, google(), "employer");
    assert.equal(user.role, "employer");
  });

  await t.test("an existing password account with the same email is linked, not duplicated", async () => {
    const email = `p-${tag}@example.test`;
    const existing = (await pool.query("INSERT INTO users(name,email,password_hash,role) VALUES('Pw',$1,'x','employer') RETURNING *", [email])).rows[0];
    const { user, created } = await findOrCreateGoogleUser(pool, google({ email: email.toUpperCase() }), "jobseeker");
    assert.equal(created, false);
    assert.equal(user.id, existing.id);
    assert.equal(user.role, "employer");
    assert.equal(user.password_hash, null, "password of an unverified account is dropped (may be a pre-registration by someone else)");
    assert.equal(user.email_verified, true);

    await assert.rejects(findOrCreateGoogleUser(pool, google({ email }), "jobseeker"), (error) => error instanceof GoogleSignInError && error.status === 409);
  });

  await t.test("a verified password account keeps its password when Google is linked", async () => {
    const email = `v-${tag}@example.test`;
    await pool.query("INSERT INTO users(name,email,password_hash,role,email_verified) VALUES('Pw',$1,'y','jobseeker',true)", [email]);
    const { user } = await findOrCreateGoogleUser(pool, google({ email }), "jobseeker");
    assert.equal(user.password_hash, "y");
  });

  await t.test("unverified Google emails are refused", async () => {
    await assert.rejects(findOrCreateGoogleUser(pool, google({ email_verified: false }), "jobseeker"), (error) => error.status === 401);
    await assert.rejects(findOrCreateGoogleUser(pool, google({ email: "" }), "jobseeker"), (error) => error.status === 401);
  });
});
