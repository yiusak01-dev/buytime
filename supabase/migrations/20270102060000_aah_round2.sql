-- 第二轉之前執：未約實取消唔罰、三人夾單走一個唔拆散、夾單改自己件貨價錢要重新確認、今日到期嘅券唔可以加時過夜
do $do$
declare d text; n text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah_cancel_match';
  if d not like '%v_leave boolean%' then
    n := replace(d, '  v_late boolean;', '  v_late boolean;
  v_leave boolean;');
    -- 全部人約實咗（或者已經到咗）先有「臨時取消」
    n := replace(n, 'v_late_arrived := v_me_arrived is null and now() >= m.meet_at and exists (', 'v_late_arrived := v_me_arrived is null and now() >= m.meet_at
    and not exists (select 1 from aah_match_participants where match_id = p_match and confirmed_at is null and arrived_at is null)
    and exists (select 1 from aah_match_participants where match_id = p_match and user_id = auth.uid() and confirmed_at is not null)
    and exists (');
    n := replace(n, 'v_late_en_route := m.en_route_user is not null', 'v_late_en_route := m.en_route_user is not null
    and not exists (select 1 from aah_match_participants where match_id = p_match and confirmed_at is null and arrived_at is null)');
    n := replace(n, '  insert into aah_messages (match_id, from_id, text) values (p_match, auth.uid(), left(p_reason, 80));', '  v_leave := m.scenario = ''groupbuy'' and m.author_id <> auth.uid() and (select count(*) from aah_match_participants where match_id = p_match) > 2;
  if v_leave then
    -- 多人夾單：走一個，其他人留低，重新搵人；見面要再約過
    insert into aah_messages (match_id, from_id, text) values (p_match, null, coalesce(v_name, ''有人'') || '' 退出咗，未齊人，見面要再確認過'');
    if v_late then
      for r in select user_id from aah_match_participants where match_id = p_match and user_id <> auth.uid() and arrived_at is not null loop
        update aah_profiles set points = points + 20 where id = r.user_id;
        insert into aah_point_ledger (user_id, partner_id, match_id, pts, reason) values (r.user_id, auth.uid(), p_match, 20, ''late_cancel_comp'');
      end loop;
      perform public.aah__record_late_cancel(p_match, auth.uid(), v_name);
    end if;
    delete from aah_match_participants where match_id = p_match and user_id = auth.uid();
    update aah_match_participants set confirmed_at = null where match_id = p_match;
    update aah_matches set meet_at = meet_at where id = p_match;
    delete from aah_interests where post_id = m.post_id and user_id = auth.uid();
    update aah_posts set status = ''open'' where id = m.post_id and status = ''matched'' and leave_at > now();
    for r in select user_id from aah_match_participants where match_id = p_match loop
      perform aah__push(r.user_id, coalesce(v_name, ''有人'') || '' 退出咗夾單'', m.shop || ''・未齊人，唔好出發住'', ''/match/'' || p_match, ''match-'' || p_match);
    end loop;
    return;
  end if;
  insert into aah_messages (match_id, from_id, text) values (p_match, auth.uid(), left(p_reason, 80));');
    -- 未齊人嘅夾單張 post 仲係 open，都要甩開已取消嘅配對
    n := replace(n, 'where id = m.post_id and leave_at > now() and status = ''matched''', 'where id = m.post_id and leave_at > now() and status in (''matched'', ''open'')');
    if n not like '%v_leave :=%' or n not like '%confirmed_at is null and arrived_at is null%' or n not like '%in (''matched'', ''open'')%' then raise exception 'patch cancel failed'; end if;
    execute n;
  end if;

  -- 去緊嗰位未確認就唔記遲到
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah_release_late';
  if d not like '%accused not confirmed%' then
    n := replace(d, '  if them_arrived is not null then raise exception ''accused arrived''; end if;', '  if them_arrived is not null then raise exception ''accused arrived''; end if;
  if exists (select 1 from aah_match_participants where match_id = p_match and user_id = m.en_route_user and confirmed_at is null) then raise exception ''accused not confirmed''; end if;');
    if n = d then raise exception 'patch release failed'; end if;
    execute n;
  end if;

  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah__guard_own_post';
  if d not like '%expires today%' then
    n := replace(d, '  if old.had_interest then', '  if old.fields->>''today'' = ''1'' and (new.leave_at at time zone ''Asia/Hong_Kong'')::date > (old.created_at at time zone ''Asia/Hong_Kong'')::date then raise exception ''expires today''; end if;
  if old.had_interest then');
    if n = d then raise exception 'patch today failed'; end if;
    execute n;
  end if;
end $do$;

-- 夾單：改自己件貨價錢，其他人要重新確認
create or replace function public.aah_group_reprice(p_match uuid, p_price int)
returns void language plpgsql security definer set search_path to 'public' as $$
declare m aah_matches%rowtype; v_name text; r record;
begin
  select * into m from aah_matches where id = p_match for update;
  if m.id is null or not public.aah_is_participant(p_match) then raise exception 'not participant'; end if;
  if m.status <> 'active' or m.scenario <> 'groupbuy' then raise exception 'match not active'; end if;
  if p_price is null or p_price < 1 or p_price > 99999 then raise exception 'bad price'; end if;
  if not exists (select 1 from aah_match_participants where match_id = p_match and arrived_at is null) then raise exception 'match not active'; end if;
  if m.author_id = auth.uid() then
    update aah_posts set fields = jsonb_set(coalesce(fields, '{}'::jsonb), '{mine}', to_jsonb(p_price)) where id = m.post_id;
  else
    update aah_interests set offer = p_price where post_id = m.post_id and user_id = auth.uid() and status = 'accepted';
  end if;
  update aah_match_participants set confirmed_at = case when user_id = auth.uid() then now() end where match_id = p_match;
  update aah_matches set meet_at = meet_at where id = p_match;
  select display_name into v_name from aah_match_participants where match_id = p_match and user_id = auth.uid();
  insert into aah_messages (match_id, from_id, text) values (p_match, null, coalesce(v_name, '對方') || ' 件貨改做 $' || p_price || '，要重新確認先算約好');
  for r in select user_id from aah_match_participants where match_id = p_match and user_id <> auth.uid() loop
    perform aah__push(r.user_id, coalesce(v_name, '對方') || ' 件貨改做 $' || p_price, coalesce(m.shop, '') || '・睇返你俾幾多，再確認', '/match/' || p_match, 'match-' || p_match);
  end loop;
end $$;
revoke execute on function public.aah_group_reprice(uuid, int) from public, anon;
grant execute on function public.aah_group_reprice(uuid, int) to authenticated;
