/**
 * tailwind.config.ts
 *
 * Tailwind CSS configuration for the Archline admin console.
 * Extends the default theme with Archline's brand colours.
 */

import type { Config } from "tailwindcss";

const config: Config = {
  // Only include CSS for classes that are actually used (tree-shaking)
  content: [
    "./src/pages/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/components/**/*.{js,ts,jsx,tsx,mdx}",
    "./src/app/**/*.{js,ts,jsx,tsx,mdx}",
  ],
  theme: {
    extend: {
      colors: {
        // Xovo Systems brand palette used throughout the admin console
        brand: {
          50: "#f0f4ff",
          100: "#dde8ff",
          200: "#c3d4ff",
          300: "#9ab5ff",
          400: "#6a8dff",
          500: "#4361ff",   // Primary brand colour
          600: "#2c3ee0",
          700: "#2330c0",
          800: "#1e289a",
          900: "#1c2677",
          950: "#111449",
        },
        // Neutral grey scale for UI surfaces
        surface: {
          50: "#f8fafc",
          100: "#f1f5f9",
          200: "#e2e8f0",
          800: "#1e293b",
          900: "#0f172a",
          950: "#020617",
        },
      },
      fontFamily: {
        // System font stack — no external font requests
        sans: [
          "Inter",
          "ui-sans-serif",
          "system-ui",
          "-apple-system",
          "sans-serif",
        ],
      },
    },
  },
  plugins: [],
};

export default config;
