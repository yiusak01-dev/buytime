-- 「第一次只係提醒」：第一次唔扣分（以前講提醒但照扣，用家覺得俾人呃）。30 日內第二次起先扣分。
do $$
declare d text;
begin
  d := pg_get_functiondef('public.aah__record_late_cancel'::regproc);
  if position('select least(30, points) into v_ded from aah_profiles where id = p_user;' in d) = 0 then raise exception 'late_cancel changed'; end if;
  d := replace(d, 'select least(30, points) into v_ded from aah_profiles where id = p_user;',
    'select case when exists (select 1 from aah_point_ledger where user_id = p_user and reason = ''late_cancel'' and created_at > now() - interval ''30 days'') then least(30, points) else 0 end into v_ded from aah_profiles where id = p_user;');
  execute d;

  d := pg_get_functiondef('public.aah__record_late_arrival'::regproc);
  if position('select least(10, points) into v_ded from aah_profiles where id = p_user;' in d) = 0 then raise exception 'late_arrival changed'; end if;
  d := replace(d, 'select least(10, points) into v_ded from aah_profiles where id = p_user;',
    'select case when exists (select 1 from aah_point_ledger where user_id = p_user and reason = ''late_arrival'' and created_at > now() - interval ''30 days'') then least(10, points) else 0 end into v_ded from aah_profiles where id = p_user;');
  execute d;

  d := pg_get_functiondef('public.aah_report_no_show'::regproc);
  if position('select least(30, points) into v_ded from aah_profiles where id = p_accused;' in d) = 0 then raise exception 'no_show changed'; end if;
  d := replace(d, 'select least(30, points) into v_ded from aah_profiles where id = p_accused;',
    'select case when (select count(*) from aah_reports where accused_id = p_accused and kind = ''noshow'' and note is null and status <> ''dismissed'' and created_at > now() - interval ''30 days'') >= 2 then least(30, points) else 0 end into v_ded from aah_profiles where id = p_accused;');
  execute d;
end $$;
