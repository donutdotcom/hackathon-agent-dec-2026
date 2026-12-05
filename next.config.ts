import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Prompt files are read at runtime; make sure they ship with the serverless bundle on Vercel.
  outputFileTracingIncludes: { "/**": ["./prompts/**/*"] },
  experimental: {
    // Logo uploads go through server actions; default limit is 1MB.
    serverActions: { bodySizeLimit: "3mb" },
  },
};

export default nextConfig;
