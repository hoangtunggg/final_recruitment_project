// GET /history (list) and GET /history/:sessionId (report + the candidate's own answers). Mounted by server.js
// inside the authenticated router, BEFORE the passthrough catch-all, so these paths never reach ai-service.
const express = require("express");
const { asyncHandler } = require("@jobportal/service-kit");
const { SESSION_ID } = require("./session-store");
const { listHistory, getHistory } = require("./history-store");

function historyRouter(pool) {
  const r = express.Router();

  r.get("/history", asyncHandler(async (req, res) => {
    res.json({ success: true, data: await listHistory(pool, req.user.id) });
  }));

  r.get("/history/:sessionId", asyncHandler(async (req, res) => {
    const { sessionId } = req.params;
    const item = SESSION_ID.test(sessionId) ? await getHistory(pool, sessionId, req.user.id) : null;
    if (!item) return res.status(404).json({ success: false, error: "Interview session not found" });
    res.json({ success: true, data: item });
  }));

  return r;
}

module.exports = { historyRouter };
