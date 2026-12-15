import { createContext } from "react";

/**
 * What RuntimeFlagsProvider shares: `runtime` = the `flags` object of GET /api/settings/public (null = not read / failed),
 * `loaded` = the app has the answer or has given up on it. Without a provider (a test, a page rendered alone) the value is
 * "nothing to wait for, build flags only".
 */
export const RuntimeFlagsContext = createContext({ runtime: null, loaded: true });
