/**
 * Refresh Status (Admin Monitor)
 * ------------------------------
 * Returns the current monthly refresh state plus the recent attempt history.
 * Admin-only.
 */
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";
import { authorize } from "../_shared/authz.ts";

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Authentication required' }), {
        status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }
    const SUPABASE_URL = Deno.env.get('SUPABASE_URL')!;
    const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')!;
    const SERVICE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

    // Active administrators only.
    const caller = await authorize(req, ['admin']);
    if (caller instanceof Response) return caller;

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const [{ data: state }, { data: pub }, { data: attempts }] = await Promise.all([
      admin.from('monthly_refresh_state').select('*').eq('id', 'singleton').maybeSingle(),
      admin.rpc('snapshot_active_publication'),
      admin.from('monthly_refresh_attempts').select('*').order('started_at', { ascending: false }).limit(20),
    ]);

    return new Response(JSON.stringify({
      state, activePublication: pub, recentAttempts: attempts ?? [],
    }), { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Unknown error' }), {
      status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
