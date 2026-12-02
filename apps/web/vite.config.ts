import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    inspectAttr(),
    react(),
    ...(process.env.KINGSTAR_DESKTOP_WATCH === "1" ? [{
      name: "kingstar-desktop-dev",
      transformIndexHtml(html: string) {
        return html.replace("</head>", '<meta name="kingstar-desktop" content="1" /></head>')
      },
    }] : []),
  ],
  server: {
    host: "127.0.0.1",
    port: Number(process.env.KINGSTAR_DESKTOP_WEB_PORT || "3000"),
    strictPort: process.env.KINGSTAR_DESKTOP_WATCH === "1",
    headers: {
      // Avoid Edge/Chrome ERR_CACHE_READ_FAILURE on Vite 304 module fetches
      'Cache-Control': 'no-store',
    },
    proxy: {
      '/api': {
        target: `http://127.0.0.1:${process.env.KINGSTAR_DESKTOP_API_PORT || "8080"}`,
        changeOrigin: true,
        // AI chat SSE can run long
        timeout: 0,
        proxyTimeout: 0,
      },
      ...(process.env.KINGSTAR_DESKTOP_WATCH === "1" ? {
        '/__kingstar': {
          target: `http://127.0.0.1:${process.env.KINGSTAR_DESKTOP_API_PORT}`,
          changeOrigin: true,
          configure(proxy) {
            proxy.on("proxyReq", (request) => {
              if (request.getHeader("origin")) {
                request.setHeader("origin", `http://127.0.0.1:${process.env.KINGSTAR_DESKTOP_API_PORT}`)
              }
            })
          },
        },
      } : {}),
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
