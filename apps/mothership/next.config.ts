import type { NextConfig } from "next";

// Experimental mothership app. Do not point GitHub Pages or Render at this
// folder. The live site remains the root static shell on the main branch.
const nextConfig: NextConfig = {
  reactStrictMode: true,
  // PGlite loads its own WebAssembly files from node_modules, so it must not be bundled.
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // The hosted-database check reads the migration file names at run time, so ship them with the API routes.
  outputFileTracingIncludes: { "/api/**": ["./db/migrations/**"] },
};

export default nextConfig;
