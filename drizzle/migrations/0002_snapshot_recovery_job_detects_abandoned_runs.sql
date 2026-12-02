SELECT cron.alter_job(
  job_id := (SELECT jobid FROM cron.job WHERE jobname = 'monthly-snapshot-retry'),
  command := $cmd$
  select case when public.snapshot_recovery_tick()
    then net.http_post(
      url := 'https://slmskfdoinjqtuagaoky.supabase.co/functions/v1/monthly-refresh',
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'x-internal-service', (select token from public.internal_job_tokens where name = 'monthly-refresh')
      ),
      body := jsonb_build_object('triggeredBy', 'cron-retry')
    )
    else null
  end;
$cmd$
);