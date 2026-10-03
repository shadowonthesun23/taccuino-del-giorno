import type { NextConfig } from "next";
import { networkInterfaces } from 'node:os';
import { localDevOrigins } from './lib/local-dev-origins';

const supabaseBaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/u, '');

const nextConfig: NextConfig = {
  images: {
    qualities: [60, 75],
    localPatterns: [
      // The proxy validates its upstream URL; allow its per-image query string.
      { pathname: '/api/image-proxy' },
      { pathname: '/images/**', search: '' },
    ],
    remotePatterns: supabaseBaseUrl
      ? [new URL(`${supabaseBaseUrl}/storage/v1/object/public/daily-trace-media/**`)]
      : [],
  },
  ...(process.env.NODE_ENV === 'development' ? { allowedDevOrigins: localDevOrigins(networkInterfaces()) } : {}),
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
