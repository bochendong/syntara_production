import type { Metadata } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import 'animate.css';
import 'katex/dist/katex.min.css';
import 'streamdown/styles.css';
import { ThemeProvider } from '@/lib/hooks/use-theme';
import { I18nProvider } from '@/lib/hooks/use-i18n';
import { Toaster } from '@/components/ui/sonner';
import { LayoutProviders } from './layout-providers';

const inter = localFont({
  src: '../node_modules/@fontsource-variable/inter/files/inter-latin-wght-normal.woff2',
  variable: '--font-sans',
  weight: '100 900',
});

// Keep Geist's original variables and fallbacks. Only fetch the files on pages that use them.
const GeistSans = localFont({
  src: '../node_modules/geist/dist/fonts/geist-sans/Geist-Variable.woff2',
  variable: '--font-geist-sans',
  weight: '100 900',
  preload: false,
});
const GeistMono = localFont({
  src: '../node_modules/geist/dist/fonts/geist-mono/GeistMono-Variable.woff2',
  variable: '--font-geist-mono',
  weight: '100 900',
  preload: false,
  adjustFontFallback: false,
  fallback: [
    'ui-monospace',
    'SFMono-Regular',
    'Roboto Mono',
    'Menlo',
    'Monaco',
    'Liberation Mono',
    'DejaVu Sans Mono',
    'Courier New',
    'monospace',
  ],
});

export const metadata: Metadata = {
  title: 'Syntara',
  applicationName: 'Syntara',
  description:
    'AI learning space for courses, notebooks, and agents. Upload a PDF or describe a topic to generate an immersive, multi-agent classroom.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const nativeStaging = process.env.SYNTARA_APP_ENV === 'staging';
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body
        className={`${GeistSans.variable} ${GeistMono.variable} antialiased`}
        suppressHydrationWarning
      >
        <ThemeProvider>
          <I18nProvider>
            <LayoutProviders nativeStaging={nativeStaging}>{children}</LayoutProviders>
            <Toaster position="top-right" />
          </I18nProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
