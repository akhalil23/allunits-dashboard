/**
 * Active publication resolver (reader-side hotfix, 2026-12-02).
 *
 * The reader used to serve whichever publication row was newest, even when
 * that row had no unit or budget records behind it. It now serves the newest
 * publication that is actually complete: every expected unit record stored
 * and a budget snapshot attached.
 */
export interface PublicationRow {
  id: string;
  month: string; // YYYY-MM
  published_at: string;
  total_units: number;
  succeeded_units: number;
  budget_included: boolean;
}

export interface PublicationEvidence {
  unitRows: number;
  budgetRows: number;
}

export function isCompletePublication(pub: PublicationRow, ev: PublicationEvidence): boolean {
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

// deno-lint-ignore no-explicit-any
export async function resolveActivePublication(admin: any): Promise<PublicationRow | null> {
  const { data: pubs, error } = await admin
    .from('monthly_snapshot_publications')
    .select('id, month, published_at, total_units, succeeded_units, budget_included')
    .order('month', { ascending: false })
    .limit(24);
  if (error) throw new Error(`Could not read publications: ${error.message}`);

  const evidence: Record<string, PublicationEvidence> = {};
  for (const pub of (pubs ?? []) as PublicationRow[]) {
    const [units, budget] = await Promise.all([
      admin.from('monthly_unit_snapshots').select('unit_id', { count: 'exact', head: true })
        .eq('publication_id', pub.id).eq('view_type', 'all'),
      admin.from('monthly_budget_snapshots').select('id', { count: 'exact', head: true })
        .eq('publication_id', pub.id),
    ]);
    if (units.error) throw new Error(`Could not verify units: ${units.error.message}`);
    if (budget.error) throw new Error(`Could not verify budget: ${budget.error.message}`);
    evidence[pub.id] = { unitRows: units.count ?? 0, budgetRows: budget.count ?? 0 };
    // Rows arrive newest first, so the first complete one is the answer.
    if (isCompletePublication(pub, evidence[pub.id])) return pub;
  }
  return null;
}
