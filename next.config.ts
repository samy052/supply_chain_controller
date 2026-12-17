import type { NextConfig } from 'next';
const config: NextConfig = {
  // In dev, missing assets can match /[module] and trigger export-only path checks.
  output: process.env.NODE_ENV === 'production' ? 'export' : undefined,
  trailingSlash: true,
  devIndicators: false,
};
export default config;
