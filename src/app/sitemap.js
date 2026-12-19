const BASE = process.env.NEXT_PUBLIC_SITE_URL || "https://emotion-tameness-cringe.ngrok-free.dev";

export default function sitemap() {
  const routes = ["", "/products", "/promo", "/artikel", "/about", "/contacts"];
  return routes.map((path) => ({
    url: `${BASE}${path}`,
    lastModified: new Date(),
    changeFrequency: path === "" || path === "/products" ? "daily" : "weekly",
    priority: path === "" ? 1 : 0.7,
  }));
}
