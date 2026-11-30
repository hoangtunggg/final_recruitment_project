// "The login is no longer accepted" handler shared by the interview page and the history pages: full logout
// (token, user, axios header), then log in again and come back to the page the user was on.
import { useCallback } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import useAuth from "./useAuth";

export default function useInterviewUnauthorizedRedirect() {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout } = useAuth();
  return useCallback(() => {
    logout();
    navigate("/login", { state: { from: location }, replace: true });
  }, [logout, navigate, location]);
}
