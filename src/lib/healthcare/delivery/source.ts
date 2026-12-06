/** The only Healthcare V3 file that holds the backend client: it hands the signed-in session to the dataset reader. */
import { supabase } from '@/integrations/supabase/client';
import { readDeliveredDataset, type DatasetClient, type Delivered } from './reader';

export const loadDeliveredDataset = (): Promise<Delivered> => readDeliveredDataset(supabase as unknown as DatasetClient);

import { readPublicationReceipts, type ReceiptClient } from './receipts';
export const loadPublicationReceipts = () => readPublicationReceipts(supabase as unknown as ReceiptClient);
