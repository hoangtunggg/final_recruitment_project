// gen.v3 answers (phase 13) shaped like apps/ai-service/contracts/resume/v1/generate.example.json. Fake data only.
const QUOTE = "Tôi đã làm API đăng nhập bằng FastAPI";
const TOKENS = [
  { text: "Xây dựng", origin: "allowlist", refs: ["f1"], start: 7, end: 10, rule: "verb:vi.lam.build" },
  { text: " ", origin: "allowlist", refs: [], start: null, end: null, rule: "join:space" },
  { text: "API đăng nhập bằng FastAPI", origin: "source", refs: ["f1"], start: 11, end: 37, rule: null },
  { text: "; ", origin: "allowlist", refs: [], start: null, end: null, rule: "join:result" },
  { text: "[kết quả]", origin: "placeholder", refs: [], start: null, end: null, rule: "result" },
];
const TEXT = TOKENS.map((t) => t.text).join("");
const READY = {
  variant: { grounding: "generated", value: { id: "bullet-1", text: TEXT } },
  sources: [{ ref: "f1", kind: "user_fact", fact_id: "f1", quote: QUOTE, segments: [1] }],
  tokens: TOKENS, suggestion_status: "ready", reason_code: null, message: "ok", planner: "rules",
  metadata: { generation_version: "gen.v3|prompt=resume_generator.v1|model=none|lists=aaaaaaaaaaaa|skills=bbbbbbbbbbbb" },
};
const refused = (status, code) => ({ variant: null, sources: [], tokens: [], suggestion_status: status, reason_code: code, message: "no", planner: "rules", metadata: {} });
const NOT_SUPPORTED = refused("not_supported", "insufficient_facts");
const REASON_CODES = ["target_not_found", "item_full", "insufficient_facts", "contains_pii", "injection", "language_mismatch", "llm_error", "budget",
  "no_candidate", "invalid_plan", "too_many_sources", "invalid_suggestion", "apply_failed", "over_limit"];
module.exports = { READY, NOT_SUPPORTED, TOKENS, TEXT, QUOTE, REASON_CODES, refused };
