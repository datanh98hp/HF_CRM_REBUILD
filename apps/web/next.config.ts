import type { NextConfig } from 'next';

const apiInternalBaseUrl = process.env.API_INTERNAL_BASE_URL ?? 'http://localhost:3001';
const apiDestination = new URL('/api/:path*', apiInternalBaseUrl).toString();

const nextConfig: NextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return [{ source: '/api/:path*', destination: apiDestination }];
  },
};

export default nextConfig;
