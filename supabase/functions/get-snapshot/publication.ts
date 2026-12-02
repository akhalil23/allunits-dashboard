/**
 * Active publication resolver: the single answer to "which monthly snapshot
 * do the dashboards read?", shared by every reader (units, all-units, budget,
 * freshness label, admin monitor).
 *
 * Normal path: the database function snapshot_active_publication(), which
 * returns the publication the active pointer names and only if it is published
 * (validated: every registered unit and the budget stored).
 *
 * Safety net: if that function is not available (database change rolled back),
 * the reader verifies completeness itself. It never serves "the newest row".
 */
export interface PublicationRow {
  id: string;
  month: string; // YYYY-MM
  published_at: string;
  total_units: number;
  succeeded_units: number;
  budget_included: boolean;
  /** Present on the normal path. */
  current_month?: string;
  is_current?: boolean;
  refresh_status?: string;
  next_retry_at?: string | null;
  /** Present only when the lifecycle column exists and the safety net is used. */
  status?: string;
}

export interface PublicationEvidence {
  unitRows: number;
  budgetRows: number;
}

export function isCompletePublication(pub: PublicationRow, ev: PublicationEvidence): boolean {
  if (pub.status !== undefined && pub.status !== 'published') return false;
  return pub.total_units > 0 && ev.unitRows === pub.total_units && ev.budgetRows === 1;
}

/** Newest (by month) publication whose stored records are complete, or null. */
export function pickCompletePublication(
  pubs: PublicationRow[],
  evidence: Record<string, PublicationEvidence>,
): PublicationRow | null {
  const ordered = [...pubs].sort((a, b) => (a.month < b.month ? 1 : a.month > b.month ? -1 : 0));
  for (const pub of ordered) {
    const ev = evidence[pub.id];
    if (ev && isCompletePublication(pub, ev)) return pub;
  }
  return null;
}

function currentMonthUtc(): string {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

// deno-lint-ignore no-explicit-any
export async function resolveByCompleteness(admin: any): Promise<PublicationRow | null> {
  const { data: pubs, error } = await admin
    .from('monthly_snapshot_publications')
    .select('*')
    .order('month', { ascending: false })
    .limit(36);
  if (error) throw new Error(`Could not read publications: ${error.message}`);

  for (const pub of (pubs ?? []) as PublicationRow[]) {
    if (pub.status !== undefined && pub.status !== 'published') continue;
    const [units, budget] = await Promise.all([
      admin.from('monthly_unit_snapshots').select('unit_id', { count: 'exact', head: true })
        .eq('publication_id', pub.id).eq('view_type', 'all'),
      admin.from('monthly_budget_snapshots').select('id', { count: 'exact', head: true })
        .eq('publication_id', pub.id),
    ]);
    if (units.error) throw new Error(`Could not verify units: ${units.error.message}`);
    if (budget.error) throw new Error(`Could not verify budget: ${budget.error.message}`);
    // Rows arrive newest first, so the first complete one is the answer.
    if (isCompletePublication(pub, { unitRows: units.count ?? 0, budgetRows: budget.count ?? 0 })) {
      const current = currentMonthUtc();
      return {
        id: pub.id, month: pub.month, published_at: pub.published_at, total_units: pub.total_units,
        succeeded_units: pub.succeeded_units, budget_included: pub.budget_included,
        current_month: current, is_current: pub.month === current,
      };
    }
  }
  return null;
}

// deno-lint-ignore no-explicit-any
export async function resolveActivePublication(admin: any): Promise<PublicationRow | null> {
  const { data, error } = await admin.rpc('snapshot_active_publication');
  if (!error) return (data as PublicationRow | null) ?? null;
  const missing = error.code === 'PGRST202' || error.code === '42883' || /could not find the function/i.test(error.message ?? '');
  if (!missing) throw new Error(`Could not resolve the active publication: ${error.message}`);
  return await resolveByCompleteness(admin);
}
