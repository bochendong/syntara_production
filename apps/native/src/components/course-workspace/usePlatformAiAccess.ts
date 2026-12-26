import { useCallback, useEffect, useRef, useState } from 'react';
import { loadPlatformAiAccess, type PlatformAiAccess } from '../../data/ai-client';

export function usePlatformAiAccess() {
  const [platformAiAccess, setPlatformAiAccess] = useState<PlatformAiAccess>({
    status: 'checking',
    capabilities: null,
    message: '正在检查平台 AI 能力与登录状态…',
  });
  const platformAccessRequestRef = useRef(0);
  const checkAccess = useCallback(() => {
    const requestId = ++platformAccessRequestRef.current;
    void loadPlatformAiAccess().then((access) => {
      if (requestId === platformAccessRequestRef.current) setPlatformAiAccess(access);
    });
  }, []);

  const refreshPlatformAiAccess = useCallback(() => {
    setPlatformAiAccess((current) => ({
      status: 'checking',
      capabilities: current.capabilities,
      message: '正在验证登录并连接平台 AI…',
    }));
    checkAccess();
  }, [checkAccess]);

  useEffect(() => {
    checkAccess();
    return () => {
      platformAccessRequestRef.current += 1;
    };
  }, [checkAccess]);

  useEffect(() => {
    if (platformAiAccess.status === 'ready') return;
    const timer = window.setInterval(refreshPlatformAiAccess, 12_000);
    return () => window.clearInterval(timer);
  }, [platformAiAccess.status, refreshPlatformAiAccess]);

  useEffect(() => {
    const refreshAfterLogin = () => refreshPlatformAiAccess();
    window.addEventListener('syntara-native-auth-changed', refreshAfterLogin);
    return () => window.removeEventListener('syntara-native-auth-changed', refreshAfterLogin);
  }, [refreshPlatformAiAccess]);

  return platformAiAccess;
}
