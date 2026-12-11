// The service kit parses JSON for every route before any router runs. When that fails, the body-parser error carries
// the raw body (CV text) and the kit's handler logs the whole error. This arity-4 handler is mounted as the first
// layer of the service router (server.js), so a malformed body sent to a CV Studio route is answered here:
// 400 invalid_json, and only the error type is logged. Everything else falls through to the kit unchanged.
const STUDIO_PATH = /^\/(?:internal\/)?studio(?:\/|$)/;

function studioJsonErrors(error, req, res, next) {
  if (error?.type !== "entity.parse.failed" || !STUDIO_PATH.test(req.path)) return next(error);
  req.log?.warn({ errorType: error.type }, "cv studio request body is not valid JSON");
  return res.status(400).json({ success: false, error: "Request body is not valid JSON", code: "invalid_json", requestId: req.id });
}

module.exports = { studioJsonErrors };
