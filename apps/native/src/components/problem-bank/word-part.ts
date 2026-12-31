import { createContext } from 'react';

export type OriginalPart = {
  type: string;
  translated?: boolean;
  stem?: string;
  prompt: HTMLElement[];
  following: HTMLElement[];
  choices: Map<string, HTMLElement[]>;
  table?: Element;
};
export const OriginalPartContext = createContext<OriginalPart | undefined>(undefined);
