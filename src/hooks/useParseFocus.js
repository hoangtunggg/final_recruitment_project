import { useEffect, useRef } from "react";
import { parseFocusTarget } from "../utils/resume-studio/parse-waiting";

const SELECTORS = { error: '[data-testid="studio-error"]', button: '[data-testid="parse-button"]' };

/** The parse button is replaced by the waiting state while parsing; when the parse ends focus goes back to the error or the button. */
export default function useParseFocus(parsing, hasError) {
  const was = useRef(false);
  useEffect(() => {
    const target = parseFocusTarget({ wasParsing: was.current, parsing, hasError: Boolean(hasError) });
    was.current = parsing;
    if (target) document.querySelector(`[data-testid="source-picker"] ${SELECTORS[target]}`)?.focus();
  }, [parsing, hasError]);
}
