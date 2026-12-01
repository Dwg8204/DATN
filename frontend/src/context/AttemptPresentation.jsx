import { createContext, useContext } from 'react';
export const AttemptPresentation = createContext({});
export const useAttemptPresentation = () => useContext(AttemptPresentation);
