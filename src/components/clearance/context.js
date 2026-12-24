import { createContext, useContext } from 'react';

/** The Auto Clearance conversation: drafts, rule changes in progress and the actions on them. */
export const ClearanceContext = createContext(null);
export const useClearance = () => useContext(ClearanceContext);
