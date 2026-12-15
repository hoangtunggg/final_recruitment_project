import { useEffect, useState } from "react";
import settingService from "../services/settingService";
import { RuntimeFlagsContext } from "./runtime-flags-context.js";
import { loadRuntimeFlagsOnce } from "./runtime-flags-loader.js";

/**
 * Reads the feature flags the admin set (GET /api/settings/public) once, when the app starts, and shares them (spec 021 US4).
 * Children render at once: until the answer comes (at most 2 s) `loaded` is false and the flags are the build values; a failure
 * ends as `loaded` with `runtime` null, so the app behaves as it did before spec 021 and never shows a blank page.
 * Props: load (tests only) replaces the one-shot loader.
 */
export const RuntimeFlagsProvider = ({ children, load = loadRuntimeFlagsOnce }) => {
  const [state, setState] = useState({ runtime: null, loaded: false });

  useEffect(() => {
    let active = true;
    load(settingService.getPublicFlags).then((runtime) => {
      if (active) setState({ runtime, loaded: true });
    });
    return () => {
      active = false;
    };
  }, [load]);

  return <RuntimeFlagsContext.Provider value={state}>{children}</RuntimeFlagsContext.Provider>;
};
