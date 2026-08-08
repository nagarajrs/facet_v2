/**
 * next.config.ts
 *
 * Next.js configuration for the Archline frontend.
 * Standalone output mode is used so the Docker image contains only the
 * files needed to run the server — no node_modules in the final image.
 */

import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Produce a standalone server bundle for lean Docker images.
  // See: https://nextjs.org/docs/pages/api-reference/config/next-config-js/output
  output: "standalone",

  // All client-side environment variables must be prefixed NEXT_PUBLIC_.
  // They are inlined at build time — ensure they are set in the build environment.
  env: {
    NEXT_PUBLIC_API_URL: process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001",
  },

  images: {
    remotePatterns: [
      {
        // Allow Next.js Image to load tenant logos stored in any AWS S3 bucket.
        // Pattern covers: https://<bucket>.s3.<region>.amazonaws.com/<key>
        protocol: "https",
        hostname: "**.amazonaws.com",
      },
    ],
  },
};

export default nextConfig;
