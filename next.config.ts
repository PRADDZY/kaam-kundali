import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  env: { RELEASE_SHA: process.env.RELEASE_SHA ?? "local" },
  turbopack: { root: process.cwd() },
};

export default config;
