import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "YucaApp — piloto de campo",
    short_name: "YucaApp",
    description: "Planificación y registro de labores agrícolas.",
    start_url: "/hoy",
    display: "standalone",
    background_color: "#f5f1e7",
    theme_color: "#0d4635",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
    ],
  };
}
