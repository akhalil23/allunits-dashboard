-- Time-limited fallback if sign-in continuity is affected: reopen the lookup for the old login page.
-- This restores the account-disclosure weakness S3 and must be closed again as soon as possible.
GRANT EXECUTE ON FUNCTION public.get_auth_email_by_username(text) TO anon, authenticated;
