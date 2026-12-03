// Owner decision of 3 Dec 2026: from the cut-over a report link is valid for five minutes.
import { describe, expect, it, vi } from 'vitest';

const createSignedUrl = vi.fn(async (_path: string, _seconds: number) => ({ data: { signedUrl: 'https://files.invalid/x' }, error: null }));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { storage: { from: () => ({ createSignedUrl }) } } }));

import { getReportFileUrl, REPORT_LINK_SECONDS } from '@/hooks/use-reports';

describe('report links', () => {
  it('are issued for five minutes', async () => {
    await getReportFileUrl('university/report.pdf');
    expect(REPORT_LINK_SECONDS).toBe(300);
    expect(createSignedUrl).toHaveBeenCalledWith('university/report.pdf', 300);
  });
});
