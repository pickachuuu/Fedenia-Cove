import type { NextConfig } from 'next';

const config: NextConfig = {
  agentRules: false,
  devIndicators: false,
  experimental: { agentUpgrade: false },
  async redirects() {
    return [
      { source: '/accommodations/settings', destination: '/settings', permanent: false },
      { source: '/reservations/calendar', destination: '/reservations?view=calendar', permanent: false },
      { source: '/reservations/:path+', destination: '/reservations', permanent: false },
    ];
  },
};

export default config;
