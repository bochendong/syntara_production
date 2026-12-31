import { createContext } from 'react';
import { getProblemWord } from '../../data/platform-api-client';
export const ProblemWordLoader = createContext(getProblemWord);
