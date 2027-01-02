import { PHASE_DEVELOPMENT_SERVER } from "next/constants.js";

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "export",
  devIndicators: false,
  images: {
    unoptimized: true,
  },
  reactStrictMode: true,
};

// Let unlisted dynamic routes render the same 404 during local development.
export default function config(phase) {
  return phase === PHASE_DEVELOPMENT_SERVER
    ? { ...nextConfig, output: undefined }
    : nextConfig;
}
