// The contract example (generate.example.json, gen.v3) as plain data for the unit tests.
import { bulletTarget } from "../../../src/utils/resume-studio/generate-model.js";

export const TARGET = bulletTarget("projects", "proj_1");
export const CONF = { id: "c1", type: "facts_correct", statement: "Tôi xác nhận nội dung này đúng sự thật.", skill: null };
const tok = (text, origin, refs, start, end, rule) => ({ text, origin, refs, start, end, rule });
export const TOKENS = () => [
  tok("Xây dựng", "allowlist", ["f1"], 7, 10, "verb:vi.lam.build"),
  tok(" ", "allowlist", [], null, null, "join:space"),
  tok("API đăng nhập bằng FastAPI", "source", ["f1"], 11, 37, null),
  tok("; ", "allowlist", [], null, null, "join:result"),
  tok("[kết quả]", "placeholder", [], null, null, "result"),
];
export const SOURCES = () => [
  { ref: "f1", kind: "user_fact", fact_id: "fact_1", target: null, quote: "Tôi đã làm API đăng nhập bằng FastAPI", segments: [1] },
];
export const VARIANT = (patch = {}) => ({
  op: "add", target: TARGET, original_text: null, value: { id: "bullet-1", text: "Xây dựng API đăng nhập bằng FastAPI; [kết quả]" },
  position: { mode: "end", after_id: null }, preconditions: [], needs_user_input: true,
  placeholders: [{ token: "[kết quả]", key: "result", label: "Kết quả" }], requires_confirmation: true, confirmations: [CONF],
  grounding: "generated", conflict_key: "projects:proj_1::bullets", ...patch,
});
export const READY = (patch = {}) => ({
  document_revision: 2, variant: VARIANT(), sources: SOURCES(), tokens: TOKENS(), planner: "rules", suggestion_status: "ready", reason_code: null, message: "server text", metadata: {}, ...patch,
});
