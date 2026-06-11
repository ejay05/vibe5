/** @type {import('next').NextConfig} */
const nextConfig = {
  // ffmpeg-static ships a native binary; keep it external so it isn't bundled.
  serverExternalPackages: ['ffmpeg-static'],
  experimental: {
    // Allow large video uploads to Server Actions / route handlers.
    serverActions: { bodySizeLimit: '1024mb' },
  },
};

export default nextConfig;
