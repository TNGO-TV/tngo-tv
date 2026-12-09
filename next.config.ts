import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // vinext checks every multipart POST against this limit before the route handler runs,
      // even though this app has no server actions. Each upload route enforces its own, smaller
      // cap; this only has to clear the largest of them (a News story: two 25 MB photos + form).
      bodySizeLimit: "52mb",
    },
  },
};

export default nextConfig;
