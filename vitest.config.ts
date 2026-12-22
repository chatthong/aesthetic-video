import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    alias: {
      // the playground's app names its own files from "@", as its Vite config does
      "@": fileURLToPath(new URL("./playground", import.meta.url)),
      // the few icons the app uses, in place of the whole icon package (see test/icons.tsx)
      "lucide-react": fileURLToPath(new URL("./test/icons.tsx", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    environment: "node",
  },
})
