import { useLocation } from "react-router-dom";
import useAuth from "../../hooks/useAuth";

/**
 * Route prefixes that render their own full-screen layout (sidebars / own header),
 * so the public Navbar and Footer are hidden there. Add a prefix here to opt a new
 * area out of the shared chrome.
 */
export const HIDE_CHROME_PREFIXES = ["/admin", "/employer", "/dashboard"];

/**
 * Candidate tools that sit inside the candidate sidebar frame (CandidateShellRoute) for a signed-in candidate,
 * so the Navbar is hidden there for candidates only. Admins and employers visiting them keep the public Navbar.
 */
export const CANDIDATE_SHELL_PREFIXES = ["/interview", "/cv-studio"];

/**
 * Routes that keep the Navbar but drop the marketing Footer: the auth screens are a single
 * centred form that must fit one viewport, and the AI interview pages (no marketing footer
 * under a running interview or a report).
 */
export const HIDE_FOOTER_PREFIXES = ["/login", "/register", "/interview", "/cv-studio"];

const matchesPrefix = (pathname, prefixes) => prefixes.some((prefix) => pathname.startsWith(prefix));

/** A signed-in user who is neither admin nor employer (same rule as the Navbar's candidate menu). */
export const isCandidateUser = (user) => Boolean(user) && user.role !== "admin" && user.role !== "employer";

/** Pure form of useHideChrome (unit-tested). */
export const shouldHideChrome = (pathname, user, isAuthenticated) =>
  matchesPrefix(pathname, HIDE_CHROME_PREFIXES) ||
  (Boolean(isAuthenticated) && isCandidateUser(user) && matchesPrefix(pathname, CANDIDATE_SHELL_PREFIXES));

/** True when the current route should not show the public Navbar / Footer. */
export const useHideChrome = () => {
  const { pathname } = useLocation();
  const { user, isAuthenticated } = useAuth();
  return shouldHideChrome(pathname, user, isAuthenticated);
};

/** True when the Footer is hidden: every chrome-less route plus the auth screens (the Navbar stays on those). */
export const useHideFooter = () => {
  const { pathname } = useLocation();
  return matchesPrefix(pathname, HIDE_CHROME_PREFIXES) || matchesPrefix(pathname, HIDE_FOOTER_PREFIXES);
};
