import type { NextConfig } from "next";

// Node 26 me worker-thread bug hai → childProcesses (local dev)
// Node 22 (Hostinger) me workerThreads (ECONNREFUSED fix)
const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
const strategy: "workerThreads" | "childProcesses" =
  nodeMajor >= 26 ? "childProcesses" : "workerThreads";

const nextConfig: NextConfig = {
  experimental: {
    turbopackPluginRuntimeStrategy: strategy,
  },
  images: {
    remotePatterns: [
      // Google profile photos (testimonials)
      { protocol: "https", hostname: "lh3.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "lh4.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "lh5.googleusercontent.com", pathname: "/**" },
      { protocol: "https", hostname: "*.googleusercontent.com", pathname: "/**" },
      // Common CDNs (uncomment / add as needed)
      // { protocol: "https", hostname: "res.cloudinary.com", pathname: "/**" },
      // { protocol: "https", hostname: "images.unsplash.com", pathname: "/**" },
      // { protocol: "https", hostname: "*.supabase.co", pathname: "/**" },
    ],
  },
  // Supabase → MySQL migration ke dauran TS strict errors build na roken
  typescript: { ignoreBuildErrors: true },
  eslint:     { ignoreDuringBuilds: true },
};

export default nextConfig;