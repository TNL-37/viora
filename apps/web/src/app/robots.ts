import type { MetadataRoute } from "next";

function getBaseUrl(): string {
  const explicit = process.env["NEXT_PUBLIC_APP_URL"]?.trim();
  if (explicit) return explicit.replace(/\/+$/, "");
  const vercelProd = process.env["VERCEL_PROJECT_PRODUCTION_URL"]?.trim();
  if (vercelProd) {
    return `https://${vercelProd.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  const vercelUrl = process.env["VERCEL_URL"]?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }
  return "http://localhost:3000";
}

export default function robots(): MetadataRoute.Robots {
  const baseUrl = getBaseUrl();
  return {
    rules: [
      {
        userAgent: "*",
        allow: ["/", "/login", "/privacy", "/terms"],
        disallow: [
          "/api/",
          "/dashboard",
          "/nutrition",
          "/planner",
          "/workouts",
          "/coach",
          "/analytics",
          "/logs",
          "/measurements",
          "/settings",
          "/onboarding",
          "/feedback",
        ],
      },
    ],
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
