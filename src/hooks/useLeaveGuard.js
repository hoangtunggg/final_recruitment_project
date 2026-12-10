// Warns before leaving a page with unsaved edits: the browser prompt for reload/close and a confirm for in-app links
// (same capture-phase trick as the interview page, because the app uses a classic BrowserRouter without blockers).
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const plainLeftClick = (e) => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;

/** @param {boolean} active  true while there are unsaved edits  @param {string} message  confirm text */
export default function useLeaveGuard(active, message) {
  const navigate = useNavigate();
  useEffect(() => {
    if (!active) return undefined;
    const onClick = (event) => {
      const link = event.target.closest?.("a[href]");
      if (!link || !plainLeftClick(event) || link.target === "_blank" || link.closest("dialog")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      event.preventDefault();
      event.stopPropagation();
      if (window.confirm(message)) navigate(`${url.pathname}${url.search}${url.hash}`);
    };
    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = "";
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active, message, navigate]);
}
