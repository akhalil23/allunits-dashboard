DROP POLICY IF EXISTS "Anyone can submit contact request" ON public.contact_requests;

CREATE POLICY "Anyone can submit contact request"
ON public.contact_requests
FOR INSERT
TO anon, authenticated
WITH CHECK (
  status = 'pending'
  AND char_length(btrim(name)) BETWEEN 1 AND 200
  AND char_length(btrim(email)) BETWEEN 1 AND 320
  AND char_length(btrim(message)) BETWEEN 1 AND 5000
);