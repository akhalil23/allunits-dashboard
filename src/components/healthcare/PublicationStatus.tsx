import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { loadPublicationReceipts } from '@/lib/healthcare/delivery/source';
import type { ReceiptState } from '@/lib/healthcare/delivery/receipts';
import { useHealthcareData } from '@/lib/healthcare/HealthcareDataProvider';
export default function PublicationStatus() {
  const [open, setOpen] = useState(false); const [receipt, setReceipt] = useState<ReceiptState | null>(null); const [refresh, setRefresh] = useState(0);
  const { mode } = useHealthcareData();
  useEffect(() => { if (!open) return; let live = true; setReceipt(null); loadPublicationReceipts().then(r => { if (live) setReceipt(r); }); return () => { live = false; }; }, [open, refresh]);
  return <>
    <Button variant="outline" size="icon" aria-label="Publication status" title="Publication status" onClick={() => setOpen(true)} className="h-8 w-8"><RefreshCw className="h-3.5 w-3.5" /></Button>
    <Sheet open={open} onOpenChange={setOpen}><SheetContent className="overflow-y-auto"><SheetHeader><SheetTitle>Healthcare publication status</SheetTitle></SheetHeader>
      <p className="my-4 text-sm text-muted-foreground">{mode === 'official' ? 'Official publications active' : 'Demonstration active · official activation disabled'}</p>
      <Button size="sm" variant="outline" onClick={() => setRefresh(r => r+1)}><RefreshCw className="mr-2 h-3.5 w-3.5" />Refresh status</Button>
      {!receipt ? <p className="mt-4 text-sm text-muted-foreground">Loading receipts…</p> : receipt.state === 'unavailable' ? <p className="mt-4 text-sm text-muted-foreground">Publication receipts unavailable.</p> : receipt.receipts.length === 0 ? <p className="mt-4 text-sm text-muted-foreground">No delivery receipt recorded.</p> : <ul className="mt-4 divide-y divide-border">{receipt.receipts.map(r => <li key={r.id} className="py-3 text-sm"><div className="flex flex-wrap justify-between gap-2"><span className="font-medium text-foreground">{r.idempotency_key}</span><span className="capitalize text-muted-foreground">{r.status}{r.code ? ` · ${r.code}` : ''}</span></div><time className="text-xs text-muted-foreground">{new Date(r.received_at).toLocaleString()}</time></li>)}</ul>}
    </SheetContent></Sheet>
  </>;
}
