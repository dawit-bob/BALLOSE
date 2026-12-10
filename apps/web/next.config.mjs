/** @type {import('next').NextConfig} */
const API = process.env.API_URL ?? 'http://localhost:4000';

const securityHeaders = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
];

export default {
  reactStrictMode: true,
  poweredByHeader: false,
  output: 'standalone',
  async rewrites() {
    return [
      { source: '/v1/:path*', destination: `${API}/v1/:path*` },
      { source: '/builds/:path*', destination: `${API}/builds/:path*` },
    ];
  },
  async headers() {
    return [
      // The app shell may not be framed by other sites (clickjacking); games are framed only by us.
      { source: '/((?!games/|builds/|sdk/).*)', headers: [...securityHeaders, { key: 'X-Frame-Options', value: 'DENY' }] },
      { source: '/games/:path*', headers: [...securityHeaders, { key: 'Content-Security-Policy', value: "frame-ancestors 'self'" }] },
    ];
  },
};
