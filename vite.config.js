import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { createHandler } from "./lib/recommendation-api.js";

export default defineConfig({
  plugins: [react(), tailwindcss(), {
    name: "local-recommendation-api",
    configureServer(server) {
      const handler = createHandler();
      server.middlewares.use("/api/chat", (req, res) => {
        res.status = code => { res.statusCode = code; return res; };
        res.json = data => { res.setHeader("Content-Type", "application/json"); res.end(JSON.stringify(data)); };
        handler(req, res).catch(() => { if (!res.writableEnded) res.status(500).json({ error: "Request unavailable." }); });
      });
    },
  }],
});
