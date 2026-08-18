import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // ship the CSV inside the chat function's bundle (it reads it at runtime)
  outputFileTracingIncludes: {
    '/api/chat': ['./data/**'],
  },
};

export default nextConfig;
