import { createContext, useContext } from 'react';

/** The UC16 Opportunity conversation: the actions Iris can run on a detected opportunity. */
export const OpportunityContext = createContext(null);
export const useOpportunity = () => useContext(OpportunityContext);
