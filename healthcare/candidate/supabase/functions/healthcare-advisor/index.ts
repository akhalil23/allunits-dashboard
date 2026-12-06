// CANDIDATE — NOT DEPLOYED. Healthcare Advisor for Dashboard V3 (Contract 2).
// Mirrors supabase/functions/healthcare-advisor/index.ts. Changes against the function in production:
//   1. Context shape: `advisorContext` built from one accepted Contract 2 period (figures from the calculation
//      module, each with its data class), replacing the V2 `healthcareContext`.
//   2. Demonstration payloads are refused unless HC_ADVISOR_ALLOW_DEMONSTRATION is "true" (never set in production),
//      so production can never be asked to reason over synthetic data.
//   3. Every answer about a demonstration payload must open with the synthetic-data label.
//   4. Rules for the V3 methodology: seven statuses plus Not Reported, four independent coverage measures, four
//      separate signal counts, six budget classifications, attainment only on illustrative targets.
//   5. Authorization unchanged in principle; it must be rewritten onto `_shared/authz.ts` roles at deployment.
// Still to do before any deployment (production step, separately approved): build the context on the server from
// the stored publication instead of accepting it from the browser.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { readJsonBody, sanitizeChatMessages } from "../_shared/authz.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

const SYNTHETIC_LABEL = "Synthetic demonstration data";

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);
    const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authHeader } } });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: "Unauthorized" }, 401);
    const { data: canRead, error: roleErr } = await userClient.rpc("hc_can_read", { _user_id: userData.user.id });
    if (roleErr || canRead !== true) return json({ error: "Forbidden — Healthcare access required." }, 403);

    const parsed = await readJsonBody(req, 3 * 1024 * 1024);
    if (!parsed.ok) return parsed.response;
    const ctx = parsed.body?.advisorContext;
    const messages = sanitizeChatMessages(parsed.body?.messages);
    if (!messages) return json({ error: "Missing messages" }, 400);
    if (!ctx || ctx.contractVersion !== 2 || typeof ctx.period?.key !== "string") return json({ error: "Missing or invalid advisorContext (Contract 2 required)" }, 400);

    const demonstration = ctx.dataClass !== "official";
    if (demonstration && Deno.env.get("HC_ADVISOR_ALLOW_DEMONSTRATION") !== "true") {
      return json({ error: "Demonstration data is not accepted by this service." }, 422);
    }

    const LOVABLE_API_KEY = Deno.env.get("LOVABLE_API_KEY");
    if (!LOVABLE_API_KEY) throw new Error("LOVABLE_API_KEY is not configured");

    const systemPrompt = `You are the Healthcare Advisor of the LAU Healthcare Strategic Plan Dashboard (V3). You serve Healthcare leadership.

## SCOPE
Use ONLY the context object below. You have no access to the University Strategic Plan or any other data. Never show or infer Reporter names, stakeholder lists or narrative text: they are not in the context.

## DATA CLASSES
Every value carries a class: institutional (plan structure, indicator wording, planned budget lines, Champion and SPOC text), synthetic (illustrative reported results) or derived (calculated; it names the classes it is built on). Say which class a value belongs to when it matters.
${demonstration ? `This payload is a DEMONSTRATION. Begin EVERY answer with "**${SYNTHETIC_LABEL}**" and never present a reported result as real.` : "This payload is an official publication."}

## DO NOT RECALCULATE
Every figure was produced by the dashboard's calculation module. Retrieve, explain and summarise; never recompute, estimate or average. A value that is absent or null is "not reported": never zero, never carried forward from an earlier quarter.

## METHODOLOGY (all provisional unless the context says otherwise)
- Seven reported statuses (Not Started, In Progress, On Track, At Risk, Blocked, Completed, Deferred) plus "Not Reported", which is a presentation state, not a status. Deferred is neutral.
- Coverage is four independent measures, never a funnel: submission coverage (state the obligation model and denominator; parent-Step updates are beside it, not inside it), Reporter assignment, reporting-state distribution, Action SPOC coverage. Migrated narrative never counts as a submitted report.
- Progress is Step-balanced: the mean over the Steps in scope, each once, with "counted of total". Never a mean of Action or Goal means. Track progress is never substituted for a direct Step. SPOC-reported Action progress is a separate figure.
- Reported At Risk, Blocked status, blocker flags and derived attention signals are four separate counts. Never add them. There is no composite risk score.
- Budget: six classifications. The Known Fixed Planned Budget is the sum of recorded fixed lines only; ranges stay beside it; "to be determined" and "no line recorded" are not zero. Planned amounts are not expenditure. Ratios exist only on lines holding both values.
- Indicators: quote wording verbatim. Results are comparable only inside one definition version. Attainment may be stated ONLY against a target marked illustrative, and must be called illustrative. Never state attainment for an institutional indicator.

## DISABLED — refuse and say why
Expected progress, On/Below Target, weighted completion, composite risk, timeliness or overdue figures, carry-forward. Listed in \`disabledMethods\`.

## STYLE
Concise, executive, markdown. Numbers with their unit and their count ("74 of 98 Steps"). Coordinates where useful: Goal → Action → Step → Track → quarter. Do not manufacture recommendations the data cannot support. "Not reported" is always better than an unsupported answer.

## CONTEXT (authoritative)
${JSON.stringify(ctx)}`;

    const response = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${LOVABLE_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ model: "google/gemini-3-flash-preview", messages: [{ role: "system", content: systemPrompt }, ...messages], stream: true, temperature: 0.15 }),
    });
    if (!response.ok) {
      if (response.status === 429) return json({ error: "Rate limit exceeded. Please try again shortly." }, 429);
      if (response.status === 402) return json({ error: "AI usage limit reached. Please add credits." }, 402);
      console.error("AI gateway error:", response.status);
      throw new Error("AI gateway error");
    }
    return new Response(response.body, { headers: { ...corsHeaders, "Content-Type": "text/event-stream" } });
  } catch (e) {
    console.error("healthcare-advisor error:", e instanceof Error ? e.message : "unknown");
    return json({ error: e instanceof Error ? e.message : "Unknown error" }, 500);
  }
});
