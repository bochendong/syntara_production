'use client';

import dynamic from 'next/dynamic';
import { SessionProvider } from 'next-auth/react';
import type { ReactNode } from 'react';

// Split at the client boundary so staging never loads the web shell or its profile stores.
// Default SSR keeps the web shell in the initial HTML on other deployments.
const WebLayoutProviders = dynamic(() => import('./web-layout-providers'));

export function LayoutProviders({
  nativeStaging,
  children,
}: {
  nativeStaging: boolean;
  children: ReactNode;
}) {
  if (nativeStaging) return <SessionProvider>{children}</SessionProvider>;
  return <WebLayoutProviders>{children}</WebLayoutProviders>;
}
