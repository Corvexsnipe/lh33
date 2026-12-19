import path from 'path';
import type { NextConfig } from 'next';

const backendInternalUrl = process.env.BACKEND_INTERNAL_URL || 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: 'standalone',
  outputFileTracingRoot: path.join(process.cwd(), '..'),
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${backendInternalUrl}/api/:path*` },
    ];
  },
};

export default nextConfig;
