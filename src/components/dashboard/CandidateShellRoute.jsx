import React from "react";
import { Outlet } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import CandidateWorkspaceShell from "./CandidateWorkspaceShell";
import { isCandidateUser } from "../layout/chrome-visibility";

/**
 * Layout route for the candidate tools (/interview*, /cv-studio*): a candidate gets the same sidebar frame as
 * /dashboard; admins (who may open these pages too) and employers (who get the "candidates only" page) keep the
 * public Navbar, so for them this renders the page as before.
 */
const CandidateShellRoute = () => {
  const { user } = useAuth();
  if (!isCandidateUser(user)) return <Outlet />;
  return (
    <CandidateWorkspaceShell testId="candidate-shell">
      <Outlet />
    </CandidateWorkspaceShell>
  );
};

export default CandidateShellRoute;
