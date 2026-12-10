import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/",
        "/studio",
        "/channel-studio",
        "/course-studio",
        "/account",
        "/sign-in",
        "/sign-up",
        "/activate",
        "/tv",
        "/channel-access",
        "/academy/library",
        "/academy/learn/",
        "/academy/checkout/",
        "/academy/course-preview",
      ],
    },
    sitemap: "https://tngo.tv/sitemap.xml",
  };
}
