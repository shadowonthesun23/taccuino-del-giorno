import type { NextConfig } from "next";
import { networkInterfaces } from 'node:os';
import { localDevOrigins } from './lib/local-dev-origins';

const nextConfig: NextConfig = {
  ...(process.env.NODE_ENV === 'development' ? { allowedDevOrigins: localDevOrigins(networkInterfaces()) } : {}),
  turbopack: {
    root: process.cwd(),
  },
};

export default nextConfig;
