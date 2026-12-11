// Query keys of the signed-in user (see studio-query-keys.js).
import { useMemo } from "react";
import { studioKeysFor } from "../services/studio-query-keys";
import useAuth from "./useAuth";

export default function useStudioKeys() {
  const { user } = useAuth();
  const id = user?.id ?? null;
  return useMemo(() => studioKeysFor(id), [id]);
}
