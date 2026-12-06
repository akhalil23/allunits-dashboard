export interface PublicationReceipt { id: string; idempotency_key: string; status: string; code: string | null; version: number | null; received_at: string }
export type ReceiptState = { state: 'ready'; receipts: PublicationReceipt[] } | { state: 'unavailable' };
export interface ReceiptClient { from(table: string): { select(columns: string): { order(column: string, options: { ascending: boolean }): { limit(n: number): PromiseLike<{ data: unknown; error: unknown }> } } } }
/** RLS decides access. Never return raw bodies, signing headers or privileged credentials. */
export async function readPublicationReceipts(client: ReceiptClient): Promise<ReceiptState> {
  try {
    const { data, error } = await client.from('hc_publication_receipts').select('id, idempotency_key, status, code, version, received_at').order('received_at', { ascending: false }).limit(25);
    return error || !Array.isArray(data) ? { state: 'unavailable' } : { state: 'ready', receipts: data as PublicationReceipt[] };
  } catch { return { state: 'unavailable' }; }
}
