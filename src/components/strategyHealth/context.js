import { createContext, useContext } from 'react';

/** The UC18 Strategy Health conversation: the actions Iris can run on the flagged live strategy. */
export const StrategyHealthContext = createContext(null);
export const useStrategyHealth = () => useContext(StrategyHealthContext);
