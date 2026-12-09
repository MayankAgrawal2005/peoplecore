import type { NextConfig } from 'next';

const backendUrl = process.env.BACKEND_URL || 'http://localhost:4000';

const nextConfig: NextConfig = {
  output: 'standalone',
  async rewrites() {
    return [
      {
        source: '/api/v1/:path*',
        destination: `${backendUrl}/api/v1/:path*`,
      },
      {
        source: '/api/docs',
        destination: `${backendUrl}/api/docs`,
      },
      {
        source: '/api/openapi.json',
        destination: `${backendUrl}/api/openapi.json`,
      },
    ];
  },
};

export default nextConfig;
