const BASE = process.env.NEXT_PUBLIC_SITE_URL || "https://emotion-tameness-cringe.ngrok-free.dev";

export default function robots() {
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/dashboard", "/checkout", "/cart"] }],
    sitemap: `${BASE}/sitemap.xml`,
  };
}
