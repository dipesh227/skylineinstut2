import type { NextConfig } from "next";

const nodeMajor = parseInt(process.versions.node.split(".")[0], 10);
const strategy: "workerThreads" | "childProcesses" =
  nodeMajor >= 26 ? "childProcesses" : "workerThreads";

const nextConfig: NextConfig = {
  experimental: {
    turbopackPluginRuntimeStrategy: strategy,
  },
  // Supabase → MySQL migration ke dauran TypeScript strict errors
  // deploy block na karein. Migration complete hone ke baad remove karo.
  typescript: {
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
};

export default nextConfig;