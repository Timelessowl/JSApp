import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Open the app at http://localhost:8088: passkeys and Google sign-in need the "localhost" host name.
export default defineConfig({
  plugins: [react()],
  server: {
    host: "localhost",
    port: 8088,
    strictPort: true,
    proxy: { "/api": "http://localhost:3000" },
  },
});
