-- 分級處罰：唔再一次就停用 30 日；改做「暫停配對」逐級加
--   冇出現（對方報告，30 日內計）：第 1 次提醒；第 2 次暫停 1 日；第 3 次 7 日；第 4 次起 30 日
--   臨時取消（30 日內計）：同上
--   遲到（去緊嘅人過咗講好時間 5 分鐘都未到，30 日內計）：唔再當臨時取消；第 3 次暫停 1 日；第 4 次 7 日；第 5 次起 30 日
--   申訴成功嘅冇出現唔計

create or replace function public.aah__pause_for(p_count int)
returns interval language sql immutable as $$
  select case
    when p_count >= 4 then interval '30 days'
    when p_count = 3 then interval '7 days'
    when p_count = 2 then interval '1 day'
    else null end
$$;

create or replace function public.aah__pause_label(p_pause interval)
returns text language sql immutable as $$
  select case when p_pause is null then null else extract(day from p_pause)::int || ' 日' end
$$;

-- 套用暫停（唔會縮短本身更長嘅暫停）；有暫停就開一張系統報告俾佢 48 小時內申訴
create or replace function public.aah__apply_pause(p_match uuid, p_user uuid, p_pause interval, p_note text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if p_pause is null then return; end if;
  update aah_profiles
    set banned_until = greatest(coalesce(banned_until, now()), now() + p_pause),
        no_shows = no_shows + 1
    where id = p_user;
  insert into aah_reports (match_id, reporter_id, accused_id, kind, note)
    select p_match, user_id, p_user, 'noshow', p_note
    from aah_match_participants where match_id = p_match and user_id <> p_user limit 1;
end $$;

create or replace function public.aah__record_late_cancel(p_match uuid, p_user uuid, p_name text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_ded int;
  v_count int;
  v_pause interval;
begin
  select least(30, points) into v_ded from aah_profiles where id = p_user;
  update aah_profiles set points = points - coalesce(v_ded, 0) where id = p_user;
  insert into aah_point_ledger (user_id, match_id, pts, reason) values (p_user, p_match, -coalesce(v_ded, 0), 'late_cancel');
  select count(*) into v_count from aah_point_ledger
    where user_id = p_user and reason = 'late_cancel' and created_at > now() - interval '30 days';
  v_pause := public.aah__pause_for(v_count);
  if v_pause is not null then
    perform public.aah__apply_pause(p_match, p_user, v_pause,
      '30 日內第 ' || v_count || ' 次臨時取消（系統自動暫停配對 ' || public.aah__pause_label(v_pause) || '）');
    insert into aah_messages (match_id, from_id, text)
      values (p_match, null, coalesce(p_name, '對方') || ' 30 日內第 ' || v_count || ' 次臨時取消，暫停配對 ' || public.aah__pause_label(v_pause) || '。');
  end if;
end $$;

create or replace function public.aah__record_late_arrival(p_match uuid, p_user uuid, p_name text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  v_ded int;
  v_count int;
  v_pause interval;
begin
  select least(10, points) into v_ded from aah_profiles where id = p_user;
  update aah_profiles set points = points - coalesce(v_ded, 0) where id = p_user;
  insert into aah_point_ledger (user_id, match_id, pts, reason) values (p_user, p_match, -coalesce(v_ded, 0), 'late_arrival');
  select count(*) into v_count from aah_point_ledger
    where user_id = p_user and reason = 'late_arrival' and created_at > now() - interval '30 days';
  v_pause := public.aah__pause_for(v_count - 1);
  if v_pause is not null then
    perform public.aah__apply_pause(p_match, p_user, v_pause,
      '30 日內第 ' || v_count || ' 次遲到（系統自動暫停配對 ' || public.aah__pause_label(v_pause) || '）');
    insert into aah_messages (match_id, from_id, text)
      values (p_match, null, coalesce(p_name, '對方') || ' 30 日內第 ' || v_count || ' 次遲到，暫停配對 ' || public.aah__pause_label(v_pause) || '。');
  end if;
end $$;

-- 去緊嘅人遲到：記「遲到」，唔再當臨時取消
create or replace function public.aah_release_late(p_match uuid)
returns text language plpgsql security definer set search_path to 'public' as $$
declare
  m aah_matches%rowtype;
  p aah_posts%rowtype;
  me_arrived timestamptz;
  them_arrived timestamptz;
  v_late_name text;
  v_status text;
begin
  select * into m from aah_matches where id = p_match for update;
  if m.id is null or m.status <> 'active' then raise exception 'match not active'; end if;
  if m.en_route_user is null then raise exception 'not en route'; end if;
  if not public.aah_is_participant(p_match) or auth.uid() = m.en_route_user then raise exception 'not participant'; end if;
  if now() < m.eta_at + interval '5 minutes' then raise exception 'too early'; end if;
  select arrived_at into me_arrived from aah_match_participants where match_id = p_match and user_id = auth.uid();
  if me_arrived is null then raise exception 'reporter has not arrived'; end if;
  select arrived_at, display_name into them_arrived, v_late_name from aah_match_participants where match_id = p_match and user_id = m.en_route_user;
  if them_arrived is not null then raise exception 'accused arrived'; end if;

  insert into aah_messages (match_id, from_id, text)
    values (p_match, auth.uid(), '你過咗講好嘅時間都未到，我取消咗，個 post 重新放出');
  update aah_matches set status = 'cancelled', ended_at = now(), cancelled_by = auth.uid(), late_cancel = false where id = p_match;
  insert into aah_messages (match_id, from_id, text)
    values (p_match, null, coalesce(v_late_name, '對方') || ' 過咗講好嘅時間 5 分鐘都未到，記一次遲到。');
  update aah_profiles set points = points + 20 where id = auth.uid();
  insert into aah_point_ledger (user_id, partner_id, match_id, pts, reason) values (auth.uid(), m.en_route_user, p_match, 20, 'late_cancel_comp');
  perform public.aah__record_late_arrival(p_match, m.en_route_user, v_late_name);

  select * into p from aah_posts where id = m.post_id for update;
  v_status := case when p.leave_at > now() + interval '2 minutes' then 'open' else 'expired' end;
  update aah_posts set status = v_status, match_id = null where id = p.id;
  update aah_interests set status = 'declined', declined_by_match = false where post_id = p.id and user_id = m.en_route_user;
  if v_status = 'open' then
    perform public.aah__restore_interests(p.id);
  end if;
  return v_status;
end $$;

-- 冇出現：約好時間 5 分鐘後先報得；第一次只係提醒，之後逐級暫停配對
create or replace function public.aah_report_no_show(p_match uuid, p_accused uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare
  m aah_matches%rowtype;
  me_arrived timestamptz;
  them_arrived timestamptz;
  them_confirmed timestamptz;
  v_name text;
  v_ded int;
  v_count int;
  v_pause interval;
begin
  select * into m from aah_matches where id = p_match for update;
  if m.status <> 'active' or now() < m.meet_at + interval '5 minutes' then raise exception 'too early'; end if;
  if m.en_route_user = p_accused then raise exception 'en route use release'; end if;
  select arrived_at into me_arrived from aah_match_participants where match_id = p_match and user_id = auth.uid();
  select arrived_at, confirmed_at, display_name into them_arrived, them_confirmed, v_name
    from aah_match_participants where match_id = p_match and user_id = p_accused;
  if me_arrived is null then raise exception 'reporter has not arrived'; end if;
  if them_arrived is not null then raise exception 'accused arrived'; end if;
  if them_confirmed is null then raise exception 'accused not confirmed'; end if;

  insert into aah_reports (match_id, reporter_id, accused_id, kind) values (p_match, auth.uid(), p_accused, 'noshow');
  update aah_matches set status = 'noshow', ended_at = now() where id = p_match;
  select least(30, points) into v_ded from aah_profiles where id = p_accused;
  update aah_profiles set points = points - coalesce(v_ded, 0) where id = p_accused;
  insert into aah_point_ledger (user_id, match_id, pts, reason) values (p_accused, p_match, -coalesce(v_ded, 0), 'noshow');

  -- 只計對方報告、而且未被申訴推翻嘅
  select count(*) into v_count from aah_reports
    where accused_id = p_accused and kind = 'noshow' and note is null
      and status <> 'dismissed' and created_at > now() - interval '30 days';
  v_pause := public.aah__pause_for(v_count);
  if v_pause is not null then
    update aah_profiles
      set banned_until = greatest(coalesce(banned_until, now()), now() + v_pause), no_shows = no_shows + 1
      where id = p_accused;
    insert into aah_messages (match_id, from_id, text)
      values (p_match, null, coalesce(v_name, '對方') || ' 冇出現（30 日內第 ' || v_count || ' 次），暫停配對 ' || public.aah__pause_label(v_pause) || '。佢可以申訴。');
  else
    insert into aah_messages (match_id, from_id, text)
      values (p_match, null, '已記錄 ' || coalesce(v_name, '對方') || ' 冇出現。第一次只係提醒；佢有誤會可以申訴。');
  end if;
end $$;

-- 推送文字：停用 → 暫停配對
create or replace function public.aah__push_on_appeal()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.status = old.status then return null; end if;
  if new.status = 'approved' then
    perform aah__push(new.user_id, '申訴成功', '已經撤銷紀錄，可以照常配對', '/me', 'appeal-' || new.id);
  elsif new.status = 'rejected' then
    perform aah__push(new.user_id, '申訴審核咗', '維持紀錄；有暫停嘅話到期會自動恢復', '/me', 'appeal-' || new.id);
  end if;
  return null;
end $$;
