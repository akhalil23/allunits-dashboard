/** Machine endpoint (owner authorization of 8 Dec 2026): no user session; every request must carry a valid Standard Webhooks signature. */
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handlePublicationRequest, type PublicationStorage } from './_shared/logic.ts';
Deno.serve(async (req: Request) => {
  const secret = Deno.env.get('HS_HUB_SIGNING_SECRET');
  const environment = Deno.env.get('HS_PUBLICATION_ENVIRONMENT');
  const url = Deno.env.get('SUPABASE_URL');
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!secret || environment !== 'production' || !url || !key) return new Response(JSON.stringify({ status: 'refused', code: 'receiver_unavailable' }), { status: 503, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
  const storage: PublicationStorage = {
    async accept(env, rawBody) {
      const { data, error } = await client.rpc('hc_receive_official_publication', { p_payload: env, p_raw_body: rawBody });
      if (error) throw new Error('storage unavailable');
      return data;
    },
  };
  return handlePublicationRequest(req, { secret, environment }, storage);
});
