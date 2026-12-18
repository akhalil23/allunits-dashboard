import { createClient } from "https://esm.sh/@supabase/supabase-js@2.49.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

// Generate a strong random password
function generatePassword(length = 16): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789!@#$%';
  const array = new Uint8Array(length);
  crypto.getRandomValues(array);
  return Array.from(array, (b) => chars[b % chars.length]).join('');
}

// Account-creation guard (restricted LAU sign-in pilot): the database refuses a new account unless this
// verified administrator action left a one-time ticket for it. Where the guard is not installed, the
// missing table is ignored; any other failure stops the creation.
// deno-lint-ignore no-explicit-any
async function issueProvisionTicket(client: any, email: string, actorId: string): Promise<void> {
  const { error } = await client.from("sp_hub_provision_ticket").upsert(
    { email: email.trim().toLowerCase(), created_by: actorId, expires_at: new Date(Date.now() + 5 * 60_000).toISOString() },
    { onConflict: "email" },
  );
  if (error && error.code !== "42P01" && error.code !== "PGRST205") {
    throw new Error("Account creation could not be authorized");
  }
}
// deno-lint-ignore no-explicit-any
async function clearProvisionTicket(client: any, email: string): Promise<void> {
  await client.from("sp_hub_provision_ticket").delete().eq("email", email.trim().toLowerCase());
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) {
      return new Response(JSON.stringify({ error: "Missing authorization" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

    const userClient = createClient(supabaseUrl, Deno.env.get("SUPABASE_ANON_KEY")!, {
      global: { headers: { Authorization: authHeader } },
    });

    const token = authHeader.replace("Bearer ", "");
    const { data: userData, error: authError } = await userClient.auth.getUser(token);
    if (authError || !userData?.user) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    const user = userData.user;

    const { data: isAdmin } = await userClient.rpc("has_role", {
      _user_id: user.id,
      _role: "admin",
    });

    if (!isAdmin) {
      return new Response(JSON.stringify({ error: "Admin access required" }), {
        status: 403,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const body = await req.json();
    const { action, user_id, password, username, role, unit_id } = body;

    const adminClient = createClient(supabaseUrl, supabaseServiceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "reset_password") {
      if (!user_id || !password) {
        return new Response(JSON.stringify({ error: "user_id and password required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { error } = await adminClient.auth.admin.updateUserById(user_id, { password });
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "list_users") {
      const { data, error } = await adminClient.auth.admin.listUsers();
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { data: roles } = await adminClient.from("user_roles").select("*");
      const { data: profiles } = await adminClient.from("profiles").select("*");

      const users = data.users.map((u) => {
        const userRole = roles?.find((r) => r.user_id === u.id);
        const profile = profiles?.find((p) => p.user_id === u.id);
        return {
          id: u.id,
          username: profile?.username || null,
          created_at: u.created_at,
          last_sign_in_at: u.last_sign_in_at,
          role: userRole?.role || null,
          unit_id: userRole?.unit_id || null,
          role_id: userRole?.id || null,
          is_active: userRole?.is_active ?? true,
        };
      });

      return new Response(JSON.stringify({ users }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "create_user") {
      if (!username || !role) {
        return new Response(JSON.stringify({ error: "username and role required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (role === 'unit_user' && !unit_id) {
        return new Response(JSON.stringify({ error: "unit_id required for unit_user" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const ALLOWED_ROLES = ['admin', 'unit_user', 'university_viewer', 'pillar_champion', 'board_member', 'healthcare_admin', 'healthcare_executive', 'healthcare_viewer'];
      if (!ALLOWED_ROLES.includes(role)) {
        return new Response(JSON.stringify({ error: `Invalid role. Must be one of: ${ALLOWED_ROLES.join(', ')}` }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const cleanUsername = username.trim().toLowerCase();
      const authEmail = `${cleanUsername}@spdashboard.lau`;
      const userPassword = password || generatePassword();

      await issueProvisionTicket(adminClient, authEmail, user.id);
      const { data: newUser, error: createError } = await adminClient.auth.admin.createUser({
        email: authEmail,
        password: userPassword,
        email_confirm: true,
      });
      await clearProvisionTicket(adminClient, authEmail);

      if (createError) {
        return new Response(JSON.stringify({ error: createError.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Create profile
      const { error: profileError } = await adminClient.from("profiles").insert({
        user_id: newUser.user.id,
        username: cleanUsername,
        auth_email: authEmail,
      });

      if (profileError) {
        // Rollback: delete the auth user
        await adminClient.auth.admin.deleteUser(newUser.user.id);
        return new Response(JSON.stringify({ error: profileError.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      // Assign role
      const { error: roleError } = await adminClient.from("user_roles").insert({
        user_id: newUser.user.id,
        role,
        unit_id: unit_id || null,
      });

      if (roleError) {
        return new Response(JSON.stringify({ error: roleError.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true, user_id: newUser.user.id, generated_password: userPassword }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "delete_user") {
      if (!user_id) {
        return new Response(JSON.stringify({ error: "user_id required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      if (user_id === user.id) {
        return new Response(JSON.stringify({ error: "Cannot delete your own account" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      await adminClient.from("profiles").delete().eq("user_id", user_id);
      await adminClient.from("user_roles").delete().eq("user_id", user_id);

      const { error } = await adminClient.auth.admin.deleteUser(user_id);
      if (error) {
        return new Response(JSON.stringify({ error: error.message }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Seed all default accounts
    if (action === "seed_accounts") {
      const units = body.units as { username: string; unit_id: string }[];
      const results: { username: string; password: string; role: string; unit_id: string | null }[] = [];

      // Create admin account
      const adminPassword = generatePassword();
      const adminEmail = "admin@spdashboard.lau";

      try {
        const { data: existingAdmin } = await adminClient.from("profiles").select("id").eq("username", "admin").maybeSingle();
        if (!existingAdmin) {
          await issueProvisionTicket(adminClient, adminEmail, user.id);
          const { data: adminUser, error: adminCreateErr } = await adminClient.auth.admin.createUser({
            email: adminEmail,
            password: adminPassword,
            email_confirm: true,
          });
          await clearProvisionTicket(adminClient, adminEmail);
          if (adminCreateErr) throw adminCreateErr;

          await adminClient.from("profiles").insert({
            user_id: adminUser.user.id,
            username: "admin",
            auth_email: adminEmail,
          });
          await adminClient.from("user_roles").insert({
            user_id: adminUser.user.id,
            role: "admin",
            unit_id: null,
          });
          results.push({ username: "admin", password: adminPassword, role: "admin", unit_id: null });
        }
      } catch (e) {
        console.error("Admin seed error:", e);
      }

      // Create unit accounts
      for (const unit of units) {
        try {
          const { data: existing } = await adminClient.from("profiles").select("id").eq("username", unit.username).maybeSingle();
          if (existing) continue;

          const unitPassword = generatePassword();
          const unitEmail = `${unit.username}@spdashboard.lau`;

          await issueProvisionTicket(adminClient, unitEmail, user.id);
          const { data: unitUser, error: unitCreateErr } = await adminClient.auth.admin.createUser({
            email: unitEmail,
            password: unitPassword,
            email_confirm: true,
          });
          await clearProvisionTicket(adminClient, unitEmail);
          if (unitCreateErr) throw unitCreateErr;

          await adminClient.from("profiles").insert({
            user_id: unitUser.user.id,
            username: unit.username,
            auth_email: unitEmail,
          });
          await adminClient.from("user_roles").insert({
            user_id: unitUser.user.id,
            role: "unit_user",
            unit_id: unit.unit_id,
          });
          results.push({ username: unit.username, password: unitPassword, role: "unit_user", unit_id: unit.unit_id });
        } catch (e) {
          console.error(`Seed error for ${unit.username}:`, e);
        }
      }

      return new Response(JSON.stringify({ success: true, seeded: results }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (action === "update_user") {
      if (!user_id) {
        return new Response(JSON.stringify({ error: "user_id required" }), {
          status: 400,
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }

      const { role: newRole, unit_id: newUnitId, is_active: newIsActive } = body;

      // Update user_roles
      const updates: Record<string, unknown> = {};
      if (newRole !== undefined) {
        const ALLOWED_ROLES = ['admin', 'unit_user', 'university_viewer', 'pillar_champion', 'board_member', 'healthcare_admin', 'healthcare_executive', 'healthcare_viewer'];
        if (!ALLOWED_ROLES.includes(newRole)) {
          return new Response(JSON.stringify({ error: "Invalid role" }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
        updates.role = newRole;
      }
      if (newUnitId !== undefined) updates.unit_id = newUnitId || null;
      if (newIsActive !== undefined) updates.is_active = newIsActive;

      if (Object.keys(updates).length > 0) {
        const { error: updateError } = await adminClient
          .from("user_roles")
          .update(updates)
          .eq("user_id", user_id);

        if (updateError) {
          return new Response(JSON.stringify({ error: updateError.message }), {
            status: 400,
            headers: { ...corsHeaders, "Content-Type": "application/json" },
          });
        }
      }

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    return new Response(JSON.stringify({ error: "Invalid action" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return new Response(JSON.stringify({ error: message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
