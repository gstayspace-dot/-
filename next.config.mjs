/** @type {import('next').NextConfig} */
const nextConfig = {
  output: 'standalone',
  ...(process.env.LIVE_OVERLAY_LOCAL_PREVIEW === 'true' ? { distDir: '.next-live-overlay' } : {}),
  ...(process.env.MARKETING_LOCAL_PREVIEW === 'true' ? { distDir: '.next-marketing-preview' } : {}),
  ...(process.env.SUPPLIER_LOCAL_PREVIEW === 'true' ? { distDir: '.next-supplier-preview' } : {}),
};

export default nextConfig;

