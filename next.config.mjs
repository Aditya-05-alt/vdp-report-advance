/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  experimental: {
    optimizePackageImports: ['@supabase/supabase-js', '@supabase/ssr'],
  },
  async redirects() {
    return [
      {
        source: '/reports/date-wise-views',
        destination: '/dashboard/admin/date-wise-views',
        permanent: false,
      },
    ];
  },
  async headers() {
    // Prevent CDN from caching auth HTML as a long-lived static 304 (breaks /login).
    const noStore = [
      {
        key: 'Cache-Control',
        value: 'private, no-cache, no-store, max-age=0, must-revalidate',
      },
    ];
    return [
      { source: '/login', headers: noStore },
      { source: '/admin/login', headers: noStore },
      { source: '/', headers: noStore },
    ];
  },
};

export default nextConfig;
