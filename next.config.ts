import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Logo uploads go through server actions; default limit is 1MB.
    serverActions: { bodySizeLimit: "3mb" },
  },
};

export default nextConfig;
