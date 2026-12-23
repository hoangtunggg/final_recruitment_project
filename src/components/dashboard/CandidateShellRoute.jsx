import React, { useState } from "react";
import { Outlet } from "react-router-dom";
import useAuth from "../../hooks/useAuth";
import CandidateWorkspaceShell from "./CandidateWorkspaceShell";
import { WorkspaceHeaderContext } from "../common/workspace-header-context";
import { isCandidateUser } from "../layout/chrome-visibility";

/**
 * Layout route for the candidate tools (/interview*, /cv-studio*): a candidate gets the same sidebar frame as
 * /dashboard; admins (who may open these pages too) and employers (who get the "candidates only" page) keep the
 * public Navbar, so for them this renders the page as before (their page title stays in the page).
 * Page titles go to the header bar like on /dashboard: ui/PageHeader portals into the slot given here.
 */
const CandidateShellRoute = () => {
  const { user } = useAuth();
  const [headerSlot, setHeaderSlot] = useState(null);
  if (!isCandidateUser(user)) return <Outlet />;
  return (
    <WorkspaceHeaderContext.Provider value={headerSlot}>
      <CandidateWorkspaceShell testId="candidate-shell" slotRef={setHeaderSlot}>
        <Outlet />
      </CandidateWorkspaceShell>
    </WorkspaceHeaderContext.Provider>
  );
};

export default CandidateShellRoute;
