import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import PwaSetup from '@/components/pwa/PwaSetup';

const inter = Inter({ subsets: ['latin'] });

export const metadata: Metadata = {
  title: 'Fine Dine',
  description: 'QR-based ordering platform for restaurants',
};

export const viewport: Viewport = {
  themeColor: '#FE740F',
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={inter.className}>
        {children}
        <PwaSetup />
      </body>
    </html>
  );
}
