// Development server of the test harness ONLY, for the assembled release-candidate app (app.sh copies this
// file into the temporary tree). The app's backend address is the harness's own origin under /__isolated,
// which is forwarded to the local "st_candidate" stack (isolated database, real sign-in service, local
// functions, real storage service). The live backend address and key are replaced, so nothing can reach it.
import { defineConfig, mergeConfig, type ConfigEnv, type UserConfig } from "vite";
import base from "./vite.config";

const STACK = "http://127.0.0.1:55657";
export default defineConfig(async (env: ConfigEnv) => {
  const project = (typeof base === "function" ? await base(env) : base) as UserConfig;
  const keys = (await (await fetch(`${STACK}/test/keys`)).json()) as { anon: string };
  return mergeConfig(project, {
    cacheDir: "/tmp/integrated/vite-cache-candidate",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": JSON.stringify("http://127.0.0.1:55581/__isolated"),
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": JSON.stringify(keys.anon),   // public key of the local test stack only
      "import.meta.env.VITE_SUPABASE_PROJECT_ID": JSON.stringify("isolated-harness"),
    },
    server: {
      host: "127.0.0.1", port: 55581, strictPort: true, hmr: false,
      proxy: { "/__isolated": { target: STACK, changeOrigin: true, rewrite: (p: string) => p.replace(/^\/__isolated/, "") } },
    },
  } as UserConfig);
});
