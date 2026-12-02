// Development server of the test harness ONLY (never used by the project's own preview or build).
// It serves the app with the isolated mode of the staging area switched on, and forwards the same-origin
// path /__isolated to the local "candidate" stack built by setup.sh. The app's normal backend address is
// replaced by a dead local address, so nothing started from here can reach the live backend.
import { defineConfig, mergeConfig, type ConfigEnv, type UserConfig } from "vite";
import base from "../../../vite.config";

const STACK = "http://127.0.0.1:55653";
export default defineConfig(async (env: ConfigEnv) => {
  const project = (typeof base === "function" ? await base(env) : base) as UserConfig;
  const keys = (await (await fetch(`${STACK}/test/keys`)).json()) as { anon: string };
  return mergeConfig(project, {
    cacheDir: "/tmp/integrated/vite-cache",
    define: {
      "import.meta.env.VITE_ISOLATED_STACK": JSON.stringify("1"),
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("http://127.0.0.1:9"),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify("isolated-harness-no-key"),
      "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify("isolated-harness"),
    },
    server: {
      host: "127.0.0.1", port: 55580, strictPort: true, hmr: false,
      proxy: {
        "/__isolated": {
          target: STACK, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/__isolated/, ""),
          // The public key of the isolated stack is added here, so the browser code never holds one.
          configure: (proxy: any) => proxy.on("proxyReq", (req: any) => { if (!req.getHeader("apikey")) req.setHeader("apikey", keys.anon); }),
        },
      },
    },
  } as UserConfig);
});
