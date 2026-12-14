import type { NextConfig } from "next";

const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
const strategy: "workerThreads" | "childProcesses" =
  nodeMajor >= 26 ? "childProcesses" : "workerThreads";

const nextConfig: NextConfig = {
  experimental: {
    turbopackPluginRuntimeStrategy: strategy,
  },
  images: {
    qualities: [75, 80],
    remotePatterns: [
      // Google profile photos (testimonials)
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "lh4.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "lh5.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "*.googleusercontent.com", pathname: "/**" },
      // Add more if needed
      // { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
    ],
  },
  typescript: { ignoreBuildErrors: true },
};

export default nextConfig;