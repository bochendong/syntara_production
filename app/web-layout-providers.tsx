import { Suspense, type ReactNode } from 'react';
import { ServerProvidersInit } from '@/components/server-providers-init';
import { AppLayoutChrome } from '@/components/app-layout-chrome';
import { AuthSessionProvider } from '@/components/auth-session-provider';
import { NotificationCenterProvider } from '@/components/notifications/notification-center-provider';
import { WebOnboardingCoach } from '@/components/onboarding/web-onboarding-coach';

export default function WebLayoutProviders({ children }: { children: ReactNode }) {
  return (
    <>
      <ServerProvidersInit />
      <AuthSessionProvider>
        <Suspense fallback={<>{children}</>}>
          <AppLayoutChrome>{children}</AppLayoutChrome>
        </Suspense>
        <NotificationCenterProvider />
        <WebOnboardingCoach />
      </AuthSessionProvider>
    </>
  );
}
