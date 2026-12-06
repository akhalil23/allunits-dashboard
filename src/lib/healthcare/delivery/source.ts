/** The only Healthcare V3 file that holds the backend client: it hands the signed-in session to the dataset reader. */
import { supabase } from '@/integrations/supabase/client';
import { readDeliveredDataset, type DatasetClient, type Delivered } from './reader';

export const loadDeliveredDataset = (): Promise<Delivered> => readDeliveredDataset(supabase as unknown as DatasetClient);
