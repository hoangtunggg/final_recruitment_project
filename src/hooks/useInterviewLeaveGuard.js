// While an interview is running the site Navbar stays on screen, so a click on any in-app link would silently throw the
// session away. This guard catches such clicks (capture phase, before React Router's Link handles them), asks with the
// interview's own dialog, and only then navigates. Reload / closing the tab gets the browser's "leave site?" prompt.
import { useEffect } from "react";
import { useNavigate } from "react-router-dom";

const isPlainLeftClick = (event) =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey && !event.defaultPrevented;

/**
 * @param {boolean} active  true while the interview is being prepared or running
 * @param {(options) => Promise<boolean>} ask  useInterviewConfirm().ask
 * @param {string} textKey  what leaving means at this moment
 */
export default function useInterviewLeaveGuard(active, ask, textKey = "leave.text") {
  const navigate = useNavigate();

  useEffect(() => {
    if (!active) return undefined;

    const onClick = async (event) => {
      const link = event.target.closest?.("a[href]");
      if (!link || !isPlainLeftClick(event) || link.target === "_blank" || link.closest("dialog")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return; // external links open normally (the browser prompt covers them)
      event.preventDefault();
      event.stopPropagation();
      const leave = await ask({
        titleKey: "leave.title",
        textKey,
        okKey: "leave.ok",
        cancelKey: "leave.cancel",
      });
      if (leave) navigate(`${url.pathname}${url.search}${url.hash}`);
    };

    const onBeforeUnload = (event) => {
      event.preventDefault();
      event.returnValue = ""; // required by some browsers to show the prompt
    };

    document.addEventListener("click", onClick, true);
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [active, ask, navigate, textKey]);
}
