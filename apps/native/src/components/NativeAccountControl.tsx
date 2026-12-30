import { browserApp, previewChat } from '../data/browser-runtime';
import { openUrl } from '@tauri-apps/plugin-opener';
import { carryPracticeEntry } from '../lib/native-launch';
import {
  CheckCircle2,
  ExternalLink,
  LockKeyhole,
  LogIn,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ComponentType } from 'react';

import { nativeChannel } from '../channel';
import { DEFAULT_TESTER_EMAIL } from '../../../../lib/constants/tester-login';
import loginBackgroundUrl from '../assets/login.webp?url';
import {
  getNativeDeviceIdentity,
  loadNativeAuthSession,
  saveNativeAuthSession,
  subscribeNativeAuth,
  validateNativeAuthSession,
  type NativeAuthSession,
} from '../data/native-auth';
import {
  getTesterLoginConfig,
  loginNativeTester,
  pollNativeDeviceAuth,
  startNativeDeviceAuth,
  type NativeDeviceAuthorization,
} from '../data/platform-api-client';
import { GlassSpinner } from './GlassLoadMore';

type LoginState = 'idle' | 'starting' | 'waiting' | 'error';

function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

export function NativeAuthLoading({ verifying }: { verifying: boolean }) {
  return (
    <main className="native-auth-gate is-loading">
      <div className="native-auth-loading" role="status">
        <span className="native-auth-mark">
          <Sparkles size={23} />
        </span>
        <strong>Syntara</strong>
        <span>
          <GlassSpinner size={15} />
          {verifying ? '正在验证登录状态' : '正在载入 Learn'}
        </span>
      </div>
    </main>
  );
}

export function NativeAuthGate({
  workspace: Workspace,
}: {
  workspace: ComponentType<{
    accountId: string | null;
    accountRole: NativeAuthSession['user']['role'] | null;
  }>;
}) {
  const [session, setSession] = useState<NativeAuthSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [sessionCheck, setSessionCheck] = useState(0);
  const [browserPreviewUnlocked, setBrowserPreviewUnlocked] = useState(false);
  const [loginState, setLoginState] = useState<LoginState>('idle');
  const [authorization, setAuthorization] = useState<NativeDeviceAuthorization | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [testerEnabled, setTesterEnabled] = useState(false);
  const [testerExpanded, setTesterExpanded] = useState(false);
  const [testerEmail, setTesterEmail] = useState(DEFAULT_TESTER_EMAIL);
  const [testerPassword, setTesterPassword] = useState('');
  const [testerBusy, setTesterBusy] = useState(false);
  const pollGenerationRef = useRef(0);
  const browserPreview = !isTauriRuntime() && !browserApp;

  useEffect(() => {
    let cancelled = false;
    if (!browserPreview && !browserApp && nativeChannel !== 'staging') {
      void getTesterLoginConfig()
        .then((config) => {
          if (!cancelled && config.enabled) {
            setTesterEnabled(true);
            setTesterEmail(config.email);
          }
        })
        .catch(() => {});
    }
    const unsubscribe = subscribeNativeAuth((nextSession) => {
      if (!cancelled) setSession(nextSession);
    });
    void loadNativeAuthSession()
      .then((stored) => {
        if (!cancelled) setSession(stored);
        // The browser already checked the server. A 401/403 has no cached session.
        return browserApp ? stored : validateNativeAuthSession();
      })
      .then((validated) => {
        if (!cancelled) setSession(validated);
      })
      .catch((cause) => {
        if (!cancelled) setError(errorMessage(cause));
      })
      .finally(() => {
        if (!cancelled) setSessionLoading(false);
      });
    return () => {
      cancelled = true;
      pollGenerationRef.current += 1;
      unsubscribe();
    };
  }, [browserPreview, sessionCheck]);

  const stopPolling = useCallback(() => {
    pollGenerationRef.current += 1;
  }, []);

  const resetLogin = useCallback(() => {
    stopPolling();
    setAuthorization(null);
    setLoginState('idle');
    setError(null);
  }, [stopPolling]);

  const beginPolling = useCallback(async (nextAuthorization: NativeDeviceAuthorization) => {
    const generation = ++pollGenerationRef.current;
    const expiresAt = Date.now() + nextAuthorization.expiresInSeconds * 1_000;
    const intervalMs = Math.max(2_000, nextAuthorization.intervalSeconds * 1_000);

    while (generation === pollGenerationRef.current && Date.now() < expiresAt) {
      await new Promise((resolve) => window.setTimeout(resolve, intervalMs));
      if (generation !== pollGenerationRef.current) return;
      try {
        const result = await pollNativeDeviceAuth(nextAuthorization.deviceCode);
        if (result.status === 'pending') continue;
        const stored = await saveNativeAuthSession(result);
        setSession(stored);
        return;
      } catch (cause) {
        const message = errorMessage(cause);
        if (/pending|等待|202/i.test(message)) continue;
        setError(message);
        setLoginState('error');
        return;
      }
    }
    if (generation === pollGenerationRef.current) {
      setError('登录请求已过期，请重新发起登录。');
      setLoginState('error');
    }
  }, []);

  const startLogin = useCallback(async () => {
    if (browserApp) {
      window.location.assign(carryPracticeEntry('/test', window.location.search));
      return;
    }
    stopPolling();
    setLoginState('starting');
    setAuthorization(null);
    setError(null);
    try {
      const nextAuthorization = await startNativeDeviceAuth(getNativeDeviceIdentity());
      setAuthorization(nextAuthorization);
      setLoginState('waiting');
      await openUrl(nextAuthorization.verificationUriComplete);
      void beginPolling(nextAuthorization);
    } catch (cause) {
      setError(errorMessage(cause));
      setLoginState('error');
    }
  }, [beginPolling, stopPolling]);

  const startTesterLogin = async () => {
    stopPolling();
    setAuthorization(null);
    setLoginState('idle');
    setTesterBusy(true);
    setError(null);
    try {
      const pair = await loginNativeTester({
        email: testerEmail,
        password: testerPassword,
        ...getNativeDeviceIdentity(),
      });
      const stored = await saveNativeAuthSession(pair);
      setTesterPassword('');
      setSession(stored);
    } catch (cause) {
      setError(errorMessage(cause));
    } finally {
      setTesterBusy(false);
    }
  };

  const reopenBrowser = useCallback(async () => {
    if (!authorization) return;
    try {
      await openUrl(authorization.verificationUriComplete);
    } catch (cause) {
      setError(errorMessage(cause));
    }
  }, [authorization]);

  if (sessionLoading) return <NativeAuthLoading verifying />;
  if (session || browserPreviewUnlocked) {
    const user = session?.user;
    return (
      <Workspace
        key={user ? `${user.id}:${user.role}` : 'preview'}
        accountId={user?.id ?? null}
        accountRole={user?.role ?? null}
      />
    );
  }

  if (browserApp && error) {
    return (
      <main className="native-auth-gate is-loading">
        <div className="native-auth-loading">
          <span className="native-auth-mark">
            <Sparkles size={23} />
          </span>
          <strong>Syntara</strong>
          <p role="alert">{error}</p>
          <button
            type="button"
            className="native-account-secondary"
            onClick={() => {
              setError(null);
              setSessionLoading(true);
              setSessionCheck((check) => check + 1);
            }}
          >
            重试连接
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="native-auth-gate">
      <img
        className="native-auth-background"
        src={loginBackgroundUrl}
        alt=""
        aria-hidden
        draggable={false}
      />
      <span className="native-auth-scrim" aria-hidden />

      <section className="native-auth-brand" aria-label="Syntara">
        <div className="native-auth-wordmark">
          <span className="native-auth-mark">
            <Sparkles size={23} />
          </span>
          <span>Syntara</span>
        </div>
        <div className="native-auth-promise">
          <p>YOUR LEARNING SPACE</p>
          <h1>
            让每一次学习，
            <br />
            都延续上一次的理解。
          </h1>
          <p className="native-auth-lead">登录后进入你的课程、课堂讲解与学习记忆。</p>
        </div>
        <div className="native-auth-trust">
          <span>
            <ShieldCheck size={16} />
            {previewChat ? '聊天使用已连接的测试服账号' : '平台 AI 仅对登录用户开放'}
          </span>
          <span>
            <LockKeyhole size={16} />
            {previewChat
              ? '设备凭据保留在本机服务端'
              : browserApp
                ? 'Google 安全登录'
                : '凭据由系统钥匙串保护'}
          </span>
        </div>
      </section>

      <section className="native-auth-panel" aria-labelledby="native-auth-title">
        <div className="native-auth-card">
          <div className="native-auth-card-icon">
            <LogIn size={22} />
          </div>
          <p className="native-account-eyebrow">Syntara Account</p>
          <h2 id="native-auth-title">{browserPreview ? '本机预览模式' : '登录后继续'}</h2>
          <p className="native-account-copy">
            {previewChat
              ? '进入预览即可用本机题库测试 Agent 聊天。聊天请求由测试服处理，对话保存在本机。'
              : browserPreview
                ? '当前是浏览器预览，无法使用平台登录与平台 AI。可先进入本机预览改界面；正式登录请打开 macOS 开发版窗口。'
                : browserApp
                  ? '使用 Google 账号登录后，即可在浏览器中使用。'
                  : nativeChannel === 'staging'
                    ? '使用你自己的 Google 账号登录，在浏览器中确认后即可返回测试版 App。'
                    : '在浏览器中登录并完成当前环境的身份验证。'}
          </p>

          {browserPreview ? (
            <button
              className="native-account-primary native-auth-submit"
              type="button"
              onClick={() => setBrowserPreviewUnlocked(true)}
            >
              进入本机预览
            </button>
          ) : null}

          {!browserPreview && loginState === 'idle' ? (
            <button
              className="native-account-primary native-auth-submit"
              type="button"
              onClick={() => void startLogin()}
            >
              <LogIn size={17} />
              登录 Syntara
            </button>
          ) : null}

          {!browserPreview && loginState === 'starting' ? (
            <div className="native-account-progress" role="status">
              <GlassSpinner size={18} />
              正在创建一次性登录请求…
            </div>
          ) : null}

          {!browserPreview && authorization && loginState === 'waiting' ? (
            <>
              <div className="native-device-code">
                <span>设备验证码</span>
                <strong>{authorization.userCode}</strong>
              </div>
              <div className="native-account-progress" role="status">
                <GlassSpinner size={17} />
                等待你在浏览器中确认…
              </div>
              <button
                className="native-account-secondary native-auth-submit"
                type="button"
                onClick={() => void reopenBrowser()}
              >
                <ExternalLink size={16} />
                重新打开登录页面
              </button>
              <button className="native-auth-cancel" type="button" onClick={resetLogin}>
                取消
              </button>
            </>
          ) : null}

          {testerEnabled && nativeChannel !== 'staging' ? (
            <div className="native-tester-login">
              <button
                type="button"
                className="native-account-secondary native-auth-submit"
                aria-expanded={testerExpanded}
                onClick={() => setTesterExpanded(!testerExpanded)}
              >
                测试人员登录
              </button>
              {testerExpanded ? (
                <form
                  className="native-tester-form"
                  onSubmit={(event) => {
                    event.preventDefault();
                    void startTesterLogin();
                  }}
                >
                  <label>
                    测试邮箱
                    <input
                      type="email"
                      autoComplete="username"
                      required
                      value={testerEmail}
                      onChange={(event) => setTesterEmail(event.target.value)}
                    />
                  </label>
                  <label>
                    测试密码
                    <input
                      type="password"
                      autoComplete="current-password"
                      required
                      value={testerPassword}
                      onChange={(event) => setTesterPassword(event.target.value)}
                    />
                  </label>
                  <button
                    type="submit"
                    className="native-account-primary native-auth-submit"
                    disabled={testerBusy}
                  >
                    {testerBusy ? '正在登录…' : '进入测试账户'}
                  </button>
                </form>
              ) : null}
            </div>
          ) : null}

          {error ? (
            <div className="native-account-error" role="alert">
              {error}
            </div>
          ) : null}

          {!browserPreview && loginState === 'error' ? (
            <button
              className="native-account-primary native-auth-submit"
              type="button"
              onClick={() => void startLogin()}
            >
              重新登录
            </button>
          ) : null}

          <div className="native-auth-divider" />
          <p className="native-account-footnote">
            <CheckCircle2 size={13} />
            {browserApp
              ? '课程和聊天同步到测试账号，学习缓存保存在当前浏览器。'
              : '课程资料保存在本机；AI 密钥不会写入安装包。'}
          </p>
        </div>
      </section>
    </main>
  );
}
