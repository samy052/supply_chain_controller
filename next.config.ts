import type { NextConfig } from 'next';
const config: NextConfig = {
  // Keep a production build from replacing chunks used by the running dev server.
  distDir: process.env.NODE_ENV === 'development' ? '.next-dev' : '.next',
  // In dev, missing assets can match /[module] and trigger export-only path checks.
  output: process.env.NODE_ENV === 'production' ? 'export' : undefined,
  trailingSlash: true,
  devIndicators: false,
};
export default config;
