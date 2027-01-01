-- 夾單加時：通知寫明新舊見面時間；已經夾咗（未齊人）嗰啲都要知
do $do$
declare d text; n text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah__guard_own_post';
  if d like '%v_move%' then return; end if;
  n := replace(d, 'v_until text;', 'v_until text; v_move text := ''''; v_old text;');
  n := replace(n, '  if old.leave_at <= now() then', '  if old.fields->>''meetAt'' ~ ''^[0-9]{13}$'' and new.fields->>''meetAt'' is distinct from old.fields->>''meetAt'' then
    v_old := to_char(to_timestamp((old.fields->>''meetAt'')::bigint / 1000.0) at time zone ''Asia/Hong_Kong'', ''HH24:MI'');
    v_move := ''・見面由 '' || v_old || '' 改 '' || to_char(to_timestamp((new.fields->>''meetAt'')::bigint / 1000.0) at time zone ''Asia/Hong_Kong'', ''HH24:MI'');
    if old.match_id is not null then
      for r in select mp.user_id from aah_match_participants mp join aah_matches m on m.id = mp.match_id where m.id = old.match_id and m.status = ''active'' and mp.user_id <> old.author_id loop
        perform aah__push(r.user_id, ''對方想搵耐啲人'', coalesce(old.shop, '''') || v_move || ''・唔啱可以走，唔會罰'', ''/match/'' || old.match_id, ''longer-'' || old.id);
      end loop;
    end if;
  end if;
  if old.leave_at <= now() then');
  n := replace(n, 'coalesce(old.shop, '''') || ''・唔想等可以收返，唔會罰''', 'coalesce(old.shop, '''') || v_move || ''・唔想等可以收返，唔會罰''');
  if n not like '%v_move ||%' or n not like '%v_old text%' then raise exception 'patch notice failed'; end if;
  execute n;
end $do$;
