import { defineConfig } from "vitest/config";

// One file at a time: they share a database, and one deletes people while another writes to them.
export default defineConfig({ test: { include: ["tests/**/*.test.ts"], fileParallelism: false } });
