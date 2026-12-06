import { defineConfig } from 'vitest/config';
export default defineConfig({ test: { include: ['healthcare/candidate/tests/*.test.ts'], environment: 'node', setupFiles: [], maxWorkers: 2, testTimeout: 15000 } });
