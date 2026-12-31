import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Platen",
    short_name: "Platen",
    description: "Real-time collaborative document editor",
    start_url: "/",
    display: "standalone",
    background_color: "#141414",
    theme_color: "#141414",
    icons: [
      { src: "/brand/png/platen-app-icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/png/platen-app-icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/brand/png/platen-app-icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
