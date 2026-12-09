import { defineConfig } from "vitest/config";

// src/**/*.test.ts are `orca plugin test` files (they import orca/testing), not vitest ones.
export default defineConfig({ test: { include: ["test/**/*.test.ts"] } });
