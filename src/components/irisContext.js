import { createContext, useContext } from 'react';

/** Lets pages open Ask Iris, optionally in a task mode such as alert creation. */
export const IrisContext = createContext({ openIris: () => {} });

export const useIris = () => useContext(IrisContext);
