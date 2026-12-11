import { useLocation } from "react-router-dom";

/**
 * Route prefixes that render their own full-screen layout (sidebars / own header),
 * so the public Navbar and Footer are hidden there. Add a prefix here to opt a new
 * area out of the shared chrome.
 */
export const HIDE_CHROME_PREFIXES = ["/admin", "/employer", "/dashboard"];

/**
 * Routes that keep the Navbar but drop the marketing Footer: the auth screens are a single
 * centred form that must fit one viewport, and the AI interview pages (same Navbar as the job
 * site, no marketing footer under a running interview or a report).
 */
export const HIDE_FOOTER_PREFIXES = ["/login", "/register", "/interview", "/cv-studio"];

const matchesPrefix = (pathname, prefixes) => prefixes.some((prefix) => pathname.startsWith(prefix));

/** True when the current route should not show the public Navbar / Footer. */
export const useHideChrome = () => {
  const { pathname } = useLocation();
  return matchesPrefix(pathname, HIDE_CHROME_PREFIXES);
};

/** True when the Footer is hidden: every chrome-less route plus the auth screens (the Navbar stays on those). */
export const useHideFooter = () => {
  const { pathname } = useLocation();
  return matchesPrefix(pathname, HIDE_CHROME_PREFIXES) || matchesPrefix(pathname, HIDE_FOOTER_PREFIXES);
};
