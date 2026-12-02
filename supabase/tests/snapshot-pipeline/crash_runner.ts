// Runs one synchronization slowly so the parent test can kill this process mid-ingestion.
import { runMonthlyRefresh } from "../../functions/monthly-refresh/orchestrator.ts";
import { FAST, makeDeps, restFor, rpcOf, sleep, unitPayload } from "./harness.ts";
const ttl = Number(Deno.args[0] ?? "2");
const rest = await restFor(55433, "service_role");
const { deps } = makeDeps(rpcOf(rest), { fetchUnit: async (u) => { await sleep(120); return unitPayload(u); } });
const r = await runMonthlyRefresh(deps, { ...FAST, ttlSeconds: ttl, fetchConcurrency: 1, triggeredBy: "cron" });
console.log(JSON.stringify(r));
