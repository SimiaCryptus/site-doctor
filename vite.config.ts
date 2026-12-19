import path from "node:path";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwind from "@tailwindcss/vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig(({ mode }) => {
  const isServerMode =
    process.env.VITE_SITEDR_MODE === "server" || mode === "server";
  const base = process.env.VITE_BASE_PATH || "/";
  const outDir =
    process.env.VITE_OUT_DIR || (isServerMode ? "dist-server" : "dist");
  const apiOrigin = process.env.VITE_API_ORIGIN || "http://127.0.0.1:7880";

  return {
    base,
    define: {
      __APP_VERSION__: JSON.stringify("0.1.0"),
      ...(isServerMode
        ? { "import.meta.env.VITE_SITEDR_MODE": JSON.stringify("server") }
        : {}),
    },
    resolve: {
      alias: {
        ...(isServerMode
          ? {
              "virtual:pwa-register": path.resolve(
                import.meta.dirname,
                "src/pwa-noop.ts",
              ),
            }
          : {}),
      },
    },
    plugins: [
      react(),
      tailwind(),
      ...(!isServerMode
        ? [
            VitePWA({
              registerType: "autoUpdate",
              includeAssets: ["favicon.svg", "sitedr.wasm"],
              manifest: {
                id: base,
                name: "Site Doctor — Website Visibility & Identity Inspector",
                short_name: "Site Doctor",
                description:
                  "Debugger for how search engines, social platforms, AI crawlers, privacy auditors, and mobile visitors see your website.",
                start_url: base,
                scope: base,
                theme_color: "#0b1120",
                background_color: "#0b1120",
                display: "standalone",
                categories: ["developer tools", "utilities"],
                icons: [
                  {
                    src: "favicon.svg",
                    sizes: "any",
                    type: "image/svg+xml",
                    purpose: "any",
                  },
                ],
              },
              workbox: {
                maximumFileSizeToCacheInBytes: 12 * 1024 * 1024,
                globPatterns: ["**/*.{js,css,html,svg,png,wasm}"],
                globIgnores: ["demos/**"],
                navigateFallbackDenylist: [/^\/demos\//],
              },
            }),
          ]
        : []),
    ],
    build: {
      outDir,
      chunkSizeWarningLimit: 1200,
    },
    server: {
      proxy: isServerMode
        ? {
            "/api": {
              target: apiOrigin,
              changeOrigin: true,
            },
          }
        : undefined,
    },
  };
});
