// Error replies of the CV Studio routes: { status, body } pairs in the shape the rest of the service uses.
function failure(status, code, error, details) {
  return { status, body: { success: false, error, code, ...(details ? { details } : {}) } };
}

const success = (data) => ({ status: 200, body: { success: true, data } });
const consentRequired = () => failure(403, "consent_required", "CV Studio consent is required");
const consentUnavailable = () => failure(503, "consent_unavailable", "Consent could not be verified; try again");
const send = (res, result) => res.status(result.status).json(result.body);

module.exports = { failure, success, consentRequired, consentUnavailable, send };
