import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Gym log", short_name: "Gym log", id: "/", start_url: "/", display: "standalone",
    background_color: "#f4f5f1", theme_color: "#f4f5f1",
    icons: [{ src: "/icon-192.png", sizes: "192x192", type: "image/png" }, { src: "/icon-512.png", sizes: "512x512", type: "image/png" }],
  };
}
