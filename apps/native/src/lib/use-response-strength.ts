import { useCallback, useState } from 'react';
import type { ChatResponseStrength } from '../data/ai-client';

const RESPONSE_STRENGTH_STORAGE_KEY = 'syntara.phone.response-strength.v1';
function readStoredResponseStrength(): ChatResponseStrength {
  try {
    const stored = window.localStorage.getItem(RESPONSE_STRENGTH_STORAGE_KEY);
    return stored === 'low' || stored === 'medium' || stored === 'high' ? stored : 'medium';
  } catch {
    return 'medium';
  }
}

export function useResponseStrength() {
  const [strength, setStrength] = useState<ChatResponseStrength>(readStoredResponseStrength);
  const changeStrength = useCallback((strength: ChatResponseStrength) => {
    setStrength(strength);
    try {
      window.localStorage.setItem(RESPONSE_STRENGTH_STORAGE_KEY, strength);
    } catch {
      // 存不了就只在这次打开里生效。
    }
  }, []);

  return [strength, changeStrength] as const;
}
