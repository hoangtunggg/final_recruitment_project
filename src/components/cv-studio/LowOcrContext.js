import { createContext } from "react";

/** Keys (same form as the confidence keys) of fields the OCR read with low confidence; only the confirmation screen provides it. */
const LowOcrContext = createContext(new Set());

export default LowOcrContext;
