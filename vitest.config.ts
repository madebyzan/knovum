import vue from "@vitejs/plugin-vue";
import { loadEnv } from "vite";
import { defineConfig } from "vitest/config";

export default defineConfig({
  cacheDir: "node_modules/.vite-vitest",
  envPrefix: ["VITE_", "KNOVUM_CLOUD_"],
  plugins: [vue()],
  test: {
    env: {
      ...loadEnv("example", process.cwd(), "KNOVUM_CLOUD_"),
      ...loadEnv("development", process.cwd(), "KNOVUM_CLOUD_"),
    },
    maxWorkers: 6,
    restoreMocks: true,
    fsModuleCache: true,
    projects: [
      {
        extends: true,
        test: {
          name: "unit",
          pool: "vmThreads",
          environment: "happy-dom",
          setupFiles: ["./vitest.setup.ts"],
          include: ["src/**/*.test.ts", "browser-extension/src/**/*.test.ts"],
          exclude: ["src/styles/__tests__/tokens.test.ts"],
        },
      },
      {
        extends: true,
        test: {
          name: "styles",
          pool: "forks",
          environment: "node",
          include: ["src/styles/__tests__/tokens.test.ts"],
        },
      },
    ],
  },
});
