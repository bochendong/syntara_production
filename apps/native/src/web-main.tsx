import { StrictMode, useEffect, useState, type ComponentProps } from 'react';
import { createRoot } from 'react-dom/client';
import { NativeAuthGate, NativeAuthLoading } from './components/NativeAccountControl';
import './components/marble-tokens.css';
import './styles/base.css';
import './styles/account-and-launch.css';

type WorkspaceModule = Pick<typeof import('./workspace-entry'), 'AuthenticatedApp'>;

function loadWorkspace(): Promise<WorkspaceModule> {
  if (
    import.meta.env.PROD &&
    import.meta.env.VITE_SYNTARA_CHANNEL === 'staging' &&
    new URLSearchParams(location.search).get('preview') === 'submitted'
  ) {
    return import('./qa/handwriting-preview').then(({ Preview }) => ({
      AuthenticatedApp: Preview,
    }));
  }
  return import('./workspace-entry');
}

function Workspace(props: ComponentProps<WorkspaceModule['AuthenticatedApp']>) {
  // Mount immediately on import completion. A Suspense fallback here delays
  // the course and conversation requests even when all scripts are cached.
  const [entry, setEntry] = useState<WorkspaceModule | 'failed'>();
  useEffect(() => {
    let active = true;
    void loadWorkspace().then(
      (module) => {
        if (active) setEntry(module);
      },
      () => {
        if (active) setEntry('failed');
      },
    );
    return () => {
      active = false;
    };
  }, []);
  if (!entry) return <NativeAuthLoading verifying={false} />;
  if (entry !== 'failed') return <entry.AuthenticatedApp {...props} />;

  // A stale chunk can stay rejected in the module cache. Preserve deep links.
  return (
    <main className="native-auth-gate is-loading">
      <div className="native-auth-loading">
        <p role="alert">工作区加载失败，请检查网络后重试。</p>
        <button
          type="button"
          className="native-account-secondary"
          onClick={() => location.reload()}
        >
          重新载入
        </button>
      </div>
    </main>
  );
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <NativeAuthGate workspace={Workspace} />
  </StrictMode>,
);
