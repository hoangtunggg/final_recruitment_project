const { OAuth2Client } = require("google-auth-library");
const { withTransaction, addOutbox } = require("@jobportal/service-kit");

/**
 * Google sign-in with a Google Identity Services ID token ("credential").
 * The browser gets the token from Google; we verify its signature, audience and expiry here,
 * then find the account by Google subject id, else by verified email (linking it), else create it.
 */

class GoogleSignInError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

/** Returns verify(credential) → Google payload, or null when GOOGLE_CLIENT_ID is not configured. */
function createGoogleVerifier(clientId = process.env.GOOGLE_CLIENT_ID, logger = console) {
  if (!clientId) return null;
  const client = new OAuth2Client(clientId);
  return async (credential) => {
    try {
      const ticket = await client.verifyIdToken({ idToken: credential, audience: clientId });
      return ticket.getPayload();
    } catch (error) {
      // Also covers failing to download Google's signing certs (no egress): log the real cause.
      logger.warn({ err: error }, "google id token verification failed");
      throw new GoogleSignInError(401, "Invalid Google credential");
    }
  };
}

/**
 * @param pool       pg pool of identity_db
 * @param payload    verified Google ID token payload (sub, email, email_verified, name)
 * @param role       requested role, only used when a new account is created (jobseeker | employer)
 * @returns { user, created }
 */
async function findOrCreateGoogleUser(pool, payload, role) {
  const email = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (!payload?.sub || !email || payload.email_verified !== true) {
    throw new GoogleSignInError(401, "Google account email is not verified");
  }

  return withTransaction(pool, async (client) => {
    const bySub = (await client.query("SELECT * FROM users WHERE google_sub=$1", [payload.sub])).rows[0];
    if (bySub) return { user: bySub, created: false };

    const byEmail = (await client.query("SELECT * FROM users WHERE lower(email)=$1 FOR UPDATE", [email])).rows[0];
    if (byEmail) {
      if (byEmail.google_sub) throw new GoogleSignInError(409, "This email is linked to another Google account");
      // Google has proven the address, so the account is linked and its email counts as verified.
      // /register never verifies email: a password set on an unverified account may belong to someone who
      // pre-registered this address, so it is dropped (anti pre-hijacking). Verified accounts keep it.
      const linked = (
        await client.query(
          "UPDATE users SET google_sub=$1, password_hash=CASE WHEN email_verified THEN password_hash ELSE NULL END, email_verified=true, updated_at=now() WHERE id=$2 RETURNING *",
          [payload.sub, byEmail.id]
        )
      ).rows[0];
      return { user: linked, created: false };
    }

    const assignedRole = ["jobseeker", "employer"].includes(role) ? role : "jobseeker";
    const name = (typeof payload.name === "string" && payload.name.trim()) || email.split("@")[0];
    const { rows } = await client.query(
      "INSERT INTO users(name,email,password_hash,role,email_verified,google_sub) VALUES($1,$2,NULL,$3,true,$4) RETURNING *",
      [name, email, assignedRole, payload.sub]
    );
    await addOutbox(client, "user", rows[0].id, "user.registered", { userId: rows[0].id, name, email, role: assignedRole });
    return { user: rows[0], created: true };
  });
}

module.exports = { GoogleSignInError, createGoogleVerifier, findOrCreateGoogleUser };
