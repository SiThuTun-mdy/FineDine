import type { Metadata, Viewport } from 'next';
import { Inter, Noto_Sans_Myanmar } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getLocale } from 'next-intl/server';
import './globals.css';
import PwaSetup from '@/components/pwa/PwaSetup';
import InviteLinkForwarder from '@/components/auth/InviteLinkForwarder';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });
// Ships the Burmese font with the app instead of relying on the phone's own
const myanmar = Noto_Sans_Myanmar({
  subsets: ['myanmar'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-myanmar',
  preload: false,
});

export const metadata: Metadata = {
  title: 'Fine Dine',
  description: 'QR-based ordering platform for restaurants',
};

export const viewport: Viewport = {
  themeColor: '#FE740F',
  // Lets bottom bars keep clear of a phone's home indicator
  viewportFit: 'cover',
};

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const locale = await getLocale();

  return (
    <html lang={locale}>
      <body className={`${inter.variable} ${myanmar.variable} font-app`}>
        <NextIntlClientProvider>
          <InviteLinkForwarder />
          {children}
          <PwaSetup />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
