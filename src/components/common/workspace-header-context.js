import { createContext } from "react";

/**
 * Connects a workspace layout's top bar to the page headers rendered below it.
 *
 * The layout keeps the top bar's title-slot DOM node in state (callback ref from WorkspaceTopBar) and provides it:
 *   <WorkspaceHeaderContext.Provider value={slotNode}> ... </WorkspaceHeaderContext.Provider>
 * `ui/PageHeader` then portals its title / subtitle / actions into that slot, so a workspace page shows ONE
 * header layer (the top bar) instead of a top bar plus an in-content hero.
 *
 * Values: undefined = not inside a workspace layout (PageHeader renders inline as before);
 *         null = inside a layout but the slot has not mounted yet; Element = the slot.
 * Any other layout (e.g. the candidate dashboard) opts in by rendering <WorkspaceTopBar> the same way.
 */
export const WorkspaceHeaderContext = createContext(undefined);
