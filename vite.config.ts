import devServer from "@hono/vite-dev-server"
import path from "path"
const __dirname = import.meta.dirname
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'
import { VitePWA } from "vite-plugin-pwa"

const baseSegments = (process.env.VITE_BASE_PATH ?? process.env.APP_BASE_PATH ?? "/")
  .split("/")
  .filter(Boolean);
const basePath = baseSegments.length ? `/${baseSegments.join("/")}/` : "/";

// https://vite.dev/config/
export default defineConfig({
  base: basePath,
  plugins: [
    {
      name: "kimi-preview-host",
      config(config) {
        const hosts = config.server?.allowedHosts;
        if (hosts === true || hosts?.includes("3000.proxy.internal")) return;
        return { server: { allowedHosts: ["3000.proxy.internal"] } };
      },
    },
    devServer({ entry: "api/boot.ts", exclude: [/^\/(?!api\/).*$/] }),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["icons/icon-192.png", "icons/icon-512.png", "icons/maskable-512.png"],
      manifest: {
        id: basePath,
        name: "墨衡 AI 小说创作工作台",
        short_name: "墨衡",
        description: "从研究、设定、正文与正史到视觉资产的一站式 AI 小说创作工作台。",
        lang: "zh-CN",
        start_url: basePath,
        scope: basePath,
        display: "standalone",
        background_color: "#f8f7f3",
        theme_color: "#f8f7f3",
        icons: [
          { src: `${basePath}icons/icon-192.png`, sizes: "192x192", type: "image/png" },
          { src: `${basePath}icons/icon-512.png`, sizes: "512x512", type: "image/png" },
          { src: `${basePath}icons/maskable-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
        shortcuts: [
          { name: "研究中心", url: `${basePath}research` },
          { name: "任务与审批", url: `${basePath}tasks` },
        ],
      },
      workbox: {
        clientsClaim: true,
        skipWaiting: true,
        cleanupOutdatedCaches: true,
        globPatterns: ["**/*.{js,css,png,svg,ico,woff2}"],
        navigateFallback: null,
        runtimeCaching: [
          {
            urlPattern: ({ request }) => request.mode === "navigate",
            handler: "NetworkOnly",
          },
        ],
      },
    }),
    inspectAttr(), react()],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
      "@contracts": path.resolve(__dirname, "./contracts"),
      "@db": path.resolve(__dirname, "./db"),
      "db": path.resolve(__dirname, "./db"),
    },
  },
  envDir: path.resolve(__dirname),
  build: {
    outDir: path.resolve(__dirname, "dist/public"),
    emptyOutDir: true,
  },
});
