const createNextIntlPlugin = require('next-intl/plugin');

const withNextIntl = createNextIntlPlugin('./i18n/request.ts');

// Logos and menu photos are public Storage objects
const STORAGE_PATH = '/storage/v1/object/public/**';

/**
 * Also allow the Supabase this app talks to, so images work against a local
 * stack (http://127.0.0.1:54321) and a self-hosted one, not only *.supabase.co.
 */
function supabaseImagePattern() {
  try {
    const url = new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '');
    return {
      protocol: url.protocol.replace(':', ''),
      hostname: url.hostname,
      port: url.port,
      pathname: STORAGE_PATH,
    };
  } catch {
    return null;
  }
}

/** @type {import('next').NextConfig} */
const nextConfig = {
  transpilePackages: ['@restaurant-qr/shared'],
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '*.supabase.co',
        pathname: STORAGE_PATH,
      },
      supabaseImagePattern(),
    ].filter(Boolean),
  },
};

module.exports = withNextIntl(nextConfig);
