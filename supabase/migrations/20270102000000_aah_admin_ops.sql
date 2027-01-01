-- 管理員喺電話控制：收單、管用戶、緊急暫停、公告、改換泊車條件；全部有紀錄、可以還原。
-- 每個 function 都喺伺服器查 aah_is_admin()，普通人 call 唔到。

alter table public.aah_admin_actions add column if not exists undo jsonb;
alter table public.aah_admin_actions add column if not exists undone_at timestamptz;
alter table public.aah_profiles add column if not exists pause_reason text;
alter table public.aah_profiles add column if not exists pause_at timestamptz;
alter table public.malls add column if not exists cond_edited_at timestamptz;

-- ───────── 緊急暫停 ─────────
create table if not exists public.aah_pauses (
  id uuid primary key default gen_random_uuid(),
  mall_id text, mall_name text,
  scenario text check (scenario is null or scenario in ('parking', 'dining', 'offer', 'groupbuy')),
  until timestamptz,
  created_at timestamptz not null default now(),
  created_by uuid,
  ended_at timestamptz,
  reminded_at timestamptz
);
alter table public.aah_pauses enable row level security;
revoke all on public.aah_pauses from anon, authenticated;
grant select (id, mall_id, mall_name, scenario, until, created_at, ended_at) on public.aah_pauses to anon, authenticated;
drop policy if exists aah_pauses_read on public.aah_pauses;
create policy aah_pauses_read on public.aah_pauses for select to anon, authenticated
  using (ended_at is null and (until is null or until > now()));

-- ───────── 公告 ─────────
create table if not exists public.aah_notices (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(text) between 2 and 40),
  mall_id text, mall_name text,
  until timestamptz not null,
  created_at timestamptz not null default now(),
  created_by uuid,
  ended_at timestamptz
);
alter table public.aah_notices enable row level security;
revoke all on public.aah_notices from anon, authenticated;
grant select (id, text, mall_id, mall_name, until, created_at, ended_at) on public.aah_notices to anon, authenticated;
drop policy if exists aah_notices_read on public.aah_notices;
create policy aah_notices_read on public.aah_notices for select to anon, authenticated
  using (ended_at is null and until > now());

-- ───────── 暫停嘅時候：放唔到新單、撳唔到有興趣、配唔到新對；已經約好嘅照樣用 ─────────
create or replace function public.aah__is_paused(p_mall text, p_scenario text)
returns boolean language sql stable security definer set search_path to 'public' as $$
  select exists (
    select 1 from aah_pauses
    where ended_at is null and (until is null or until > now())
      and (mall_id is null or mall_id = p_mall)
      and (scenario is null or scenario = p_scenario))
$$;

create or replace function public.aah__guard_pause()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare v_mall text; v_sc text;
begin
  if auth.uid() is null then return new; end if;
  if tg_table_name = 'aah_interests' then
    select mall_id, scenario into v_mall, v_sc from aah_posts where id = new.post_id;
  else
    v_mall := new.mall_id; v_sc := new.scenario;
  end if;
  if public.aah__is_paused(v_mall, v_sc) then raise exception 'paused'; end if;
  return new;
end $$;
drop trigger if exists aah_guard_pause on public.aah_posts;
create trigger aah_guard_pause before insert on public.aah_posts for each row execute function public.aah__guard_pause();
drop trigger if exists aah_guard_pause on public.aah_interests;
create trigger aah_guard_pause before insert on public.aah_interests for each row execute function public.aah__guard_pause();
drop trigger if exists aah_guard_pause on public.aah_matches;
create trigger aah_guard_pause before insert on public.aah_matches for each row execute function public.aah__guard_pause();

-- 自動解除前 5 分鐘提老闆；手動解除嗰啲每 3 個鐘提一次「仲停緊」
create or replace function public.aah__pause_remind()
returns void language plpgsql security definer set search_path to 'public' as $$
declare r record; v_what text;
begin
  for r in select * from aah_pauses where ended_at is null and (until is null or until > now()) for update loop
    v_what := coalesce(r.mall_name, '全港') || '・' || case r.scenario when 'parking' then '泊車單' when 'dining' then '排隊飛' when 'offer' then '優惠券' when 'groupbuy' then '夾單' else '全部' end;
    if r.until is not null and r.until <= now() + interval '5 minutes' and r.reminded_at is null then
      perform aah__push_admins('就快自動開返', v_what || '，未搞掂就入「管理」延長', 'pause-' || r.id);
      update aah_pauses set reminded_at = now() where id = r.id;
    elsif r.until is null and coalesce(r.reminded_at, r.created_at) < now() - interval '3 hours' then
      perform aah__push_admins('仲暫停緊', v_what || '，搞掂記得開返', 'pause-' || r.id);
      update aah_pauses set reminded_at = now() where id = r.id;
    end if;
  end loop;
end $$;

-- ───────── 管理員動作 ─────────
create or replace function public.aah__admin_log(p_action text, p_type text, p_target uuid, p_user uuid, p_note text, p_undo jsonb)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_id uuid;
begin
  insert into aah_admin_actions (admin_id, action, target_type, target_id, user_id, note, undo)
  values (auth.uid(), p_action, p_type, p_target, p_user, left(p_note, 200), p_undo) returning id into v_id;
  return v_id;
end $$;

-- 放緊嘅單（有人投訴排頂）
create or replace function public.aah_admin_posts()
returns table(id uuid, scenario text, shop text, mall_name text, price int, fields jsonb, author_id uuid, author_name text, leave_at timestamptz, created_at timestamptz, reports bigint, kinds text[], interested bigint)
language plpgsql stable security definer set search_path to 'public' as $$
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  return query
  select p.id, p.scenario, p.shop, p.mall_name, p.price, p.fields, p.author_id, p.author_name, p.leave_at, p.created_at,
    (select count(*) from aah_reports r where r.post_id = p.id and r.status = 'open'),
    (select array_agg(distinct r.kind) from aah_reports r where r.post_id = p.id and r.status = 'open'),
    (select count(*) from aah_interests i where i.post_id = p.id and i.status = 'pending')
  from aah_posts p
  where p.status = 'open' and p.leave_at > now() and not coalesce(p.review_only, false)
  order by 11 desc, p.created_at desc limit 200;
end $$;

create or replace function public.aah_admin_hide_post(p_post uuid, p_reason text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare p aah_posts%rowtype; v_reports uuid[];
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into p from aah_posts where id = p_post for update;
  if p.id is null or p.status <> 'open' then raise exception 'post closed'; end if;
  select coalesce(array_agg(id), '{}') into v_reports from aah_reports where post_id = p.id and status = 'open';
  update aah_posts set status = 'cancelled', pinned_until = null where id = p.id;
  update aah_reports set status = 'upheld' where id = any (v_reports);
  perform aah__push(p.author_id, '你張單被收起', '原因：' || left(coalesce(p_reason, '其他'), 20) || '。有誤會可以喺「我的」話我哋知', '/me', 'hide-' || p.id);
  return aah__admin_log('post_hide', 'post', p.id, p.author_id, p_reason, jsonb_build_object('reports', to_jsonb(v_reports), 'name', p.shop));
end $$;

-- 搵用戶：暱稱或者編號（編號＝帳戶尾 6 個字）
create or replace function public.aah_admin_users(p_q text default null)
returns table(id uuid, nickname text, code text, completed int, no_shows int, warnings int, banned_until timestamptz, pause_reason text, created_at timestamptz, reports bigint, is_admin boolean)
language plpgsql stable security definer set search_path to 'public' as $$
declare v text := lower(trim(coalesce(p_q, '')));
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  return query
  select u.id, u.nickname, upper(right(u.id::text, 6)), u.completed, u.no_shows, u.warnings, u.banned_until, u.pause_reason, u.created_at,
    (select count(*) from aah_reports r where r.accused_id = u.id and r.kind <> 'noshow' and r.status in ('open', 'upheld')),
    exists (select 1 from user_roles ur where ur.user_id::text = u.id::text)
  from aah_profiles u
  where u.id::text not like '00000000-%'
    and (v = '' or strpos(lower(coalesce(u.nickname, '')), v) > 0 or lower(right(u.id::text, 6)) = v or u.id::text = v)
  order by (u.banned_until is not null and u.banned_until > now()) desc, 10 desc, u.no_shows desc, u.created_at desc
  limit 40;
end $$;

create or replace function public.aah_admin_pause_user(p_user uuid, p_days int, p_reason text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare u aah_profiles%rowtype; v_until timestamptz;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  if p_days not in (1, 7, 30) then raise exception 'bad days'; end if;
  select * into u from aah_profiles where id = p_user for update;
  if u.id is null then raise exception 'bad user'; end if;
  if exists (select 1 from user_roles where user_id::text = p_user::text) then raise exception 'cannot pause admin'; end if;
  v_until := now() + make_interval(days => p_days);
  update aah_profiles set banned_until = v_until, pause_reason = left(coalesce(p_reason, '其他'), 20), pause_at = now() where id = p_user;
  perform aah__push(p_user, '你暫停咗 ' || p_days || ' 日', '原因：' || left(coalesce(p_reason, '其他'), 20) || '。有誤會可以喺「我的」申訴', '/me', 'pause-user-' || p_user);
  return aah__admin_log('user_pause', 'user', p_user, p_user, p_reason || '・' || p_days || ' 日',
    jsonb_build_object('set', v_until, 'was', u.banned_until, 'reason', u.pause_reason, 'pat', u.pause_at));
end $$;

create or replace function public.aah_admin_unpause_user(p_user uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare u aah_profiles%rowtype;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into u from aah_profiles where id = p_user for update;
  if u.id is null then raise exception 'bad user'; end if;
  update aah_profiles set banned_until = null, pause_reason = null, pause_at = null where id = p_user;
  perform aah__push(p_user, '已經解除暫停', '可以照用喇', '/me', 'pause-user-' || p_user);
  return aah__admin_log('user_unpause', 'user', p_user, p_user, null,
    jsonb_build_object('set', null, 'was', u.banned_until, 'reason', u.pause_reason, 'pat', u.pause_at));
end $$;

create or replace function public.aah__rename(p_user uuid, p_name text)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  update aah_profiles set nickname = p_name, nickname_changed_at = null where id = p_user;
  update aah_posts set author_name = p_name where author_id = p_user and status in ('open', 'matched');
  update aah_interests set display_name = p_name where user_id = p_user and status in ('pending', 'accepted');
  update aah_match_participants mp set display_name = p_name from aah_matches m
    where m.id = mp.match_id and mp.user_id = p_user and m.status = 'active';
end $$;

create or replace function public.aah_admin_reset_name(p_user uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_old text; v_new text;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select nickname into v_old from aah_profiles where id = p_user for update;
  if v_old is null then raise exception 'bad user'; end if;
  v_new := '用戶' || upper(right(p_user::text, 4));
  perform aah__rename(p_user, v_new);
  perform aah__push(p_user, '你嘅暱稱重設咗', '原本嗰個唔啱用，入「我的」改過個', '/me', 'rename-' || p_user);
  return aah__admin_log('user_rename', 'user', p_user, p_user, v_old || ' → ' || v_new, jsonb_build_object('set', v_new, 'was', v_old));
end $$;

create or replace function public.aah_admin_pause(p_mall text, p_scenario text, p_minutes int)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_name text; v_id uuid; v_until timestamptz;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  if p_mall is not null then
    select name into v_name from malls where id::text = p_mall;
    if v_name is null then raise exception 'bad mall'; end if;
  end if;
  if p_minutes is not null and (p_minutes < 5 or p_minutes > 10080) then raise exception 'bad time'; end if;
  v_until := case when p_minutes is not null then now() + make_interval(mins => p_minutes) end;
  insert into aah_pauses (mall_id, mall_name, scenario, until, created_by) values (p_mall, v_name, p_scenario, v_until, auth.uid()) returning id into v_id;
  return aah__admin_log('pause_on', 'pause', v_id, null, coalesce(v_name, '全港') || '・' || coalesce(p_scenario, '全部'), '{}'::jsonb);
end $$;

create or replace function public.aah_admin_resume(p_id uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare r aah_pauses%rowtype;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into r from aah_pauses where id = p_id for update;
  if r.id is null or r.ended_at is not null then raise exception 'changed'; end if;
  update aah_pauses set ended_at = now() where id = p_id;
  return aah__admin_log('pause_off', 'pause', p_id, null, coalesce(r.mall_name, '全港') || '・' || coalesce(r.scenario, '全部'), '{}'::jsonb);
end $$;

create or replace function public.aah_admin_pause_extend(p_id uuid, p_minutes int)
returns void language plpgsql security definer set search_path to 'public' as $$
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  if p_minutes < 5 or p_minutes > 10080 then raise exception 'bad time'; end if;
  update aah_pauses set until = greatest(until, now()) + make_interval(mins => p_minutes), reminded_at = null
   where id = p_id and ended_at is null and until is not null;
  if not found then raise exception 'changed'; end if;
end $$;

create or replace function public.aah_admin_notice(p_text text, p_mall text, p_until timestamptz)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare v_name text; v_id uuid;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  if char_length(trim(coalesce(p_text, ''))) not between 2 and 40 then raise exception 'bad text'; end if;
  if p_until is null or p_until <= now() or p_until > now() + interval '31 days' then raise exception 'bad time'; end if;
  if p_mall is not null then
    select name into v_name from malls where id::text = p_mall;
    if v_name is null then raise exception 'bad mall'; end if;
  end if;
  insert into aah_notices (text, mall_id, mall_name, until, created_by) values (trim(p_text), p_mall, v_name, p_until, auth.uid()) returning id into v_id;
  return aah__admin_log('notice_on', 'notice', v_id, null, coalesce(v_name || '：', '') || trim(p_text), '{}'::jsonb);
end $$;

create or replace function public.aah_admin_notice_end(p_id uuid)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare r aah_notices%rowtype;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into r from aah_notices where id = p_id for update;
  if r.id is null or r.ended_at is not null then raise exception 'changed'; end if;
  update aah_notices set ended_at = now() where id = p_id;
  return aah__admin_log('notice_off', 'notice', p_id, null, r.text, '{}'::jsonb);
end $$;

-- 改換泊車條件：要帶埋「改之前」嘅內容，費事蓋咗第二個人啱啱改嘅嘢
create or replace function public.aah_admin_save_mall(p_mall int, p_weekday text, p_holiday text, p_old_weekday text, p_old_holiday text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare m malls%rowtype; v_wd text := nullif(trim(p_weekday), ''); v_hd text := nullif(trim(p_holiday), '');
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into m from malls where id = p_mall for update;
  if m.id is null then raise exception 'bad mall'; end if;
  if m.weekday_parking_cond is distinct from p_old_weekday or m.holiday_parking_cond is distinct from p_old_holiday then raise exception 'changed'; end if;
  if char_length(coalesce(v_wd, '')) > 300 or char_length(coalesce(v_hd, '')) > 300 then raise exception 'bad text'; end if;
  update malls set weekday_parking_cond = v_wd, holiday_parking_cond = v_hd, cond_edited_at = now() where id = p_mall;
  return aah__admin_log('mall_cond', 'mall', null, null, m.name,
    jsonb_build_object('mall', p_mall, 'wd', m.weekday_parking_cond, 'hd', m.holiday_parking_cond, 'nwd', v_wd, 'nhd', v_hd, 'edited', m.cond_edited_at));
end $$;

-- 還原：之後有人再改過、或者張單已經過咗時間，就唔會亂蓋
create or replace function public.aah_admin_undo(p_action uuid)
returns void language plpgsql security definer set search_path to 'public' as $$
declare a aah_admin_actions%rowtype; n int;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into a from aah_admin_actions where id = p_action for update;
  if a.id is null or a.undo is null then raise exception 'cannot undo'; end if;
  if a.undone_at is not null then raise exception 'already undone'; end if;
  if a.created_at < now() - interval '7 days' then raise exception 'too old'; end if;

  if a.action = 'post_hide' then
    if exists (select 1 from aah_posts where id = a.target_id and leave_at <= now()) then raise exception 'post expired'; end if;
    update aah_posts set status = 'open' where id = a.target_id and status = 'cancelled' and match_id is null;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'changed'; end if;
    update aah_reports set status = 'open' where status = 'upheld' and id in (select (jsonb_array_elements_text(a.undo->'reports'))::uuid);
    perform aah__push(a.user_id, '你張單放返出嚟喇', '頭先收錯咗，唔好意思', '/post/' || a.target_id, 'hide-' || a.target_id);
  elsif a.action in ('user_pause', 'user_unpause') then
    update aah_profiles set banned_until = (a.undo->>'was')::timestamptz, pause_reason = a.undo->>'reason', pause_at = (a.undo->>'pat')::timestamptz
     where id = a.target_id and banned_until is not distinct from (a.undo->>'set')::timestamptz;
    get diagnostics n = row_count;
    if n = 0 then raise exception 'changed'; end if;
    if a.action = 'user_pause' then perform aah__push(a.target_id, '已經解除暫停', '頭先搞錯咗，唔好意思', '/me', 'pause-user-' || a.target_id); end if;
  elsif a.action = 'user_rename' then
    if not exists (select 1 from aah_profiles where id = a.target_id and nickname = a.undo->>'set') then raise exception 'changed'; end if;
    perform aah__rename(a.target_id, a.undo->>'was');
  elsif a.action = 'pause_on' then
    update aah_pauses set ended_at = now() where id = a.target_id and ended_at is null;
  elsif a.action = 'pause_off' then
    update aah_pauses set ended_at = null, reminded_at = null where id = a.target_id and (until is null or until > now());
    get diagnostics n = row_count;
    if n = 0 then raise exception 'changed'; end if;
  elsif a.action = 'notice_on' then
    update aah_notices set ended_at = now() where id = a.target_id and ended_at is null;
  elsif a.action = 'notice_off' then
    update aah_notices set ended_at = null where id = a.target_id and until > now();
    get diagnostics n = row_count;
    if n = 0 then raise exception 'changed'; end if;
  elsif a.action = 'mall_cond' then
    update malls set weekday_parking_cond = a.undo->>'wd', holiday_parking_cond = a.undo->>'hd', cond_edited_at = (a.undo->>'edited')::timestamptz
     where id = (a.undo->>'mall')::int and weekday_parking_cond is not distinct from a.undo->>'nwd' and holiday_parking_cond is not distinct from a.undo->>'nhd';
    get diagnostics n = row_count;
    if n = 0 then raise exception 'changed'; end if;
  else
    raise exception 'cannot undo';
  end if;
  update aah_admin_actions set undone_at = now() where id = a.id;
end $$;

-- ───────── 申訴：管理員暫停都申訴得 ─────────
create or replace function public.aah_submit_appeal(p_text text)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare r aah_reports%rowtype; u aah_profiles%rowtype; a_id uuid;
begin
  select * into r from aah_reports
    where accused_id = auth.uid() and kind = 'noshow' and status = 'open'
    order by created_at desc limit 1;
  select * into u from aah_profiles where id = auth.uid();
  if u.pause_at is not null and u.banned_until > now() and (r.id is null or u.pause_at > r.created_at) then
    if u.pause_at < now() - interval '48 hours' then raise exception 'appeal window closed'; end if;
    if exists (select 1 from aah_appeals where user_id = u.id and report_id is null and created_at > u.pause_at) then raise exception 'already appealed'; end if;
    insert into aah_appeals (user_id, report_id, text) values (u.id, null, left(p_text, 300)) returning id into a_id;
    return a_id;
  end if;
  if r.id is null then raise exception 'no open no-show report'; end if;
  if r.created_at < now() - interval '48 hours' then raise exception 'appeal window closed'; end if;
  if exists (select 1 from aah_appeals where report_id = r.id) then raise exception 'already appealed'; end if;
  insert into aah_appeals (user_id, report_id, text) values (auth.uid(), r.id, left(p_text, 300)) returning id into a_id;
  return a_id;
end $$;

create or replace function public.aah_admin_decide_appeal(p_appeal uuid, p_approve boolean, p_note text default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare a aah_appeals%rowtype; v_restore int;
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  select * into a from aah_appeals where id = p_appeal for update;
  if a.id is null or a.status <> 'pending' then raise exception 'already decided'; end if;
  if p_approve then
    update aah_appeals set status = 'approved' where id = a.id;
    if a.report_id is null then
      -- 管理員暫停：淨係解除，唔郁失約次數同分數
      update aah_profiles set banned_until = null, pause_reason = null, pause_at = null where id = a.user_id;
    else
      update aah_reports set status = 'dismissed' where id = a.report_id;
      select coalesce(-l.pts, 0) into v_restore from aah_point_ledger l join aah_reports r on r.match_id = l.match_id
        where r.id = a.report_id and l.user_id = a.user_id and l.reason = 'noshow' order by l.created_at desc limit 1;
      v_restore := coalesce(v_restore, 0);
      update aah_profiles set banned_until = null, no_shows = greatest(0, no_shows - 1), points = points + v_restore where id = a.user_id;
      insert into aah_point_ledger (user_id, pts, reason) values (a.user_id, v_restore, 'appeal_restore');
    end if;
  else
    update aah_appeals set status = 'rejected' where id = a.id;
    if a.report_id is not null then update aah_reports set status = 'upheld' where id = a.report_id; end if;
  end if;
  insert into aah_admin_actions (admin_id, action, target_type, target_id, user_id, note)
  values (auth.uid(), case when p_approve then 'appeal_approve' else 'appeal_reject' end, 'appeal', a.id, a.user_id, p_note);
end $$;

-- ───────── 每週同步：電話改過嘅條件，要試算表核實日期新過先可以蓋 ─────────
create or replace function public.aah__sheet_newer(p_verified text, p_edited timestamptz)
returns boolean language plpgsql immutable set search_path to 'public' as $$
begin
  if p_edited is null then return true; end if;
  return coalesce(nullif(p_verified, '')::date > (p_edited at time zone 'Asia/Hong_Kong')::date, false);
exception when others then return false;
end $$;
do $do$
declare d text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'mall_sync_from_sheet';
  if d not like '%aah__sheet_newer%' then
    d := replace(d, 'v_txt is distinct from m.weekday_parking_cond then', 'v_txt is distinct from m.weekday_parking_cond and aah__sheet_newer(r->>''verified_at'', m.cond_edited_at) then');
    d := replace(d, 'v_txt is distinct from m.holiday_parking_cond then', 'v_txt is distinct from m.holiday_parking_cond and aah__sheet_newer(r->>''verified_at'', m.cond_edited_at) then');
    execute d;
  end if;
end $do$;

-- ───────── 權限 ─────────
revoke execute on function public.aah__is_paused(text, text), public.aah__guard_pause(), public.aah__pause_remind(),
  public.aah__admin_log(text, text, uuid, uuid, text, jsonb), public.aah__rename(uuid, text) from public, anon, authenticated;
do $do$
declare f text;
begin
  foreach f in array array['aah_admin_posts()', 'aah_admin_hide_post(uuid,text)', 'aah_admin_users(text)', 'aah_admin_pause_user(uuid,int,text)',
    'aah_admin_unpause_user(uuid)', 'aah_admin_reset_name(uuid)', 'aah_admin_pause(text,text,int)', 'aah_admin_resume(uuid)', 'aah_admin_pause_extend(uuid,int)',
    'aah_admin_notice(text,text,timestamptz)', 'aah_admin_notice_end(uuid)', 'aah_admin_save_mall(int,text,text,text,text)', 'aah_admin_undo(uuid)'] loop
    execute 'revoke execute on function public.' || f || ' from public, anon';
    execute 'grant execute on function public.' || f || ' to authenticated';
  end loop;
end $do$;

select cron.schedule('aah-pause-remind', '* * * * *', 'select public.aah__pause_remind()');
