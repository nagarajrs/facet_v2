import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produce a standalone server bundle — required by the production stage
  // of tenant-app/Dockerfile, which copies .next/standalone into the image.
  output: "standalone",

  images: {
    remotePatterns: [
      {
        protocol: "https",
        hostname: "**",
      },
      {
        protocol: "http",
        hostname: "**",
      },
    ],
  },
};

export default nextConfig;
