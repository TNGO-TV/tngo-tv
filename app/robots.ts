import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: "/",
      disallow: [
        "/api/", "/studio", "/channel-studio", "/brand-studio", "/course-studio",
        "/account", "/sign-in", "/sign-up", "/activate", "/tv",
        "/brand-access", "/channel-access", "/academy/library",
        "/academy/learn/", "/academy/checkout/", "/academy/course-preview",
      ],
    },
    sitemap: "https://tngotv.com/sitemap.xml",
  };
}
