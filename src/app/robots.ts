import type { MetadataRoute } from "next";
import { BASE_PATH } from "@/lib/utils";

export const dynamic = "force-static";

export default function robots(): MetadataRoute.Robots {
  const base = process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000";
  return { rules: { userAgent: "*", allow: "/", disallow: `${BASE_PATH}/datos/` }, sitemap: `${base}/sitemap.xml` };
}
