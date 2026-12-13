-- 「約定時間之前取消唔罰」：對方早到咗都好，約定時間未到取消唔當臨時取消（同 app 講法一致）
do $$
declare d text;
begin
  d := pg_get_functiondef('public.aah_cancel_match'::regproc);
  if position('v_late_arrived := v_me_arrived is null and exists (' in d) = 0 then
    raise exception 'aah_cancel_match changed; patch not applied';
  end if;
  d := replace(d, 'v_late_arrived := v_me_arrived is null and exists (',
                  'v_late_arrived := v_me_arrived is null and now() >= m.meet_at and exists (');
  execute d;
end $$;
