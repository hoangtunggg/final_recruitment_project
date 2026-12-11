// user.deleted consumer: removes everything CV Studio keeps for the user. Safe to run twice.
// Manual procedure when an event keeps failing: contracts/internal-api-v1.md ("Failed user.deleted events").
const { isUuid } = require("@jobportal/service-kit");
const { deleteDocuments } = require("./document-store");
const { emitConsentRevoked } = require("./consent-store");

const RETRYABLE = new Set(["40P01", "40001"]); // deadlock detected, serialization failure
const MAX_ATTEMPTS = 4;
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Runs `work` inside a savepoint of the caller's transaction; on a retryable error rolls back to it and tries again.
async function retrying(client, work) {
  for (let attempt = 1; ; attempt += 1) {
    await client.query("SAVEPOINT user_deleted");
    try {
      await work();
      await client.query("RELEASE SAVEPOINT user_deleted");
      return;
    } catch (error) {
      await client.query("ROLLBACK TO SAVEPOINT user_deleted");
      if (!RETRYABLE.has(error?.code) || attempt >= MAX_ATTEMPTS) throw error;
      await pause(20 * attempt);
    }
  }
}

// Lock order is the same as every writer: consent -> source CV -> document.
async function deleteUserData(client, userId) {
  const { rows } = await client.query("DELETE FROM cv_studio_consents WHERE user_id = $1 RETURNING purpose", [userId]);
  // The consents are gone: tell interview-service to drop its review links (nothing is emitted when there were none).
  await emitConsentRevoked(client, userId, [...new Set(rows.map((row) => row.purpose))], new Date().toISOString());
  await client.query("SELECT id FROM resumes WHERE user_id = $1 ORDER BY id FOR UPDATE", [userId]);
  await deleteDocuments(client, { userId });
  // Remove the tombstones too (reviews cascade).
  await client.query("DELETE FROM resume_documents WHERE user_id = $1", [userId]);
}

const handlers = {
  "user.deleted": async (client, event) => {
    const userId = event.payload?.userId;
    if (isUuid(userId)) await retrying(client, () => deleteUserData(client, userId));
  },
};

module.exports = { handlers, deleteUserData };
