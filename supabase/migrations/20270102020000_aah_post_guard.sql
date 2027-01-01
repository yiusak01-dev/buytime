-- 堵漏洞：管理員收起咗嘅單唔可以自己開返；延長有規矩；過咗鐘再放，舊申請唔會復活；用唔到嘅飛取消後唔會自動放返。
alter table public.aah_posts add column if not exists admin_hidden_at timestamptz;
alter table public.aah_posts add column if not exists had_interest boolean not null default false;
alter table public.aah_posts add column if not exists extended_after int not null default 0;

-- 有人撳過有興趣就記低（之後收返都照計）
create or replace function public.aah__mark_had_interest()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  update aah_posts set had_interest = true where id = new.post_id and not had_interest;
  return null;
end $$;
drop trigger if exists aah_mark_had_interest on public.aah_interests;
create trigger aah_mark_had_interest after insert on public.aah_interests for each row execute function public.aah__mark_had_interest();
update public.aah_posts p set had_interest = true
 where p.status = 'open' and not p.had_interest and exists (select 1 from public.aah_interests i where i.post_id = p.id);

-- 管理員收起咗：邊條路都開唔返，除非管理員自己還原
create or replace function public.aah__guard_hidden()
returns trigger language plpgsql set search_path to 'public' as $$
begin
  if old.admin_hidden_at is not null and new.admin_hidden_at is not null and new.status in ('open', 'matched') then
    new.status := 'cancelled';
  end if;
  return new;
end $$;
drop trigger if exists aah_guard_hidden on public.aah_posts;
create trigger aah_guard_hidden before update on public.aah_posts for each row execute function public.aah__guard_hidden();

-- 用家直接改自己張單：淨係可以「收返」或者「延長」
create or replace function public.aah__guard_own_post()
returns trigger language plpgsql security definer set search_path to 'public' as $$
declare r record; v_until text;
begin
  if new.status = 'cancelled' then
    if old.status = 'matched' then raise exception 'post closed'; end if;
    new.leave_at := old.leave_at;
    return new;
  end if;
  if new.status <> 'open' or old.status not in ('open', 'expired') then
    if old.admin_hidden_at is not null then raise exception 'post hidden'; end if;
    raise exception 'post closed';
  end if;
  if old.admin_hidden_at is not null then raise exception 'post hidden'; end if;
  if new.leave_at <= now() then raise exception 'bad leave time'; end if;
  if new.leave_at <= old.leave_at then return new; end if;
  if new.leave_at > greatest(old.leave_at, now()) + interval '61 minutes' then raise exception 'bad leave time'; end if;
  if exists (select 1 from aah_profiles where id = old.author_id and banned_until > now()) then raise exception 'banned'; end if;
  if public.aah__is_paused(old.mall_id, old.scenario) then raise exception 'paused'; end if;
  if old.had_interest then
    if old.extended_after >= 1 then raise exception 'extend used'; end if;
    new.extended_after := old.extended_after + 1;
  end if;
  v_until := to_char(new.leave_at at time zone 'Asia/Hong_Kong', 'HH24:MI');
  if old.leave_at <= now() then
    -- 過咗鐘再放：之前嘅人唔會自動入返嚟，話佢知可以再撳
    for r in delete from aah_interests where post_id = old.id and status = 'pending' returning user_id loop
      perform aah__push(r.user_id, '張單又放返出嚟', coalesce(old.shop, '') || '・等到 ' || v_until || '，仲想要就再撳一次', '/post/' || old.id, 'again-' || old.id);
    end loop;
  else
    for r in select user_id from aah_interests where post_id = old.id and status = 'pending' loop
      perform aah__push(r.user_id, '對方等多陣，到 ' || v_until, coalesce(old.shop, '') || '・唔想等可以收返，唔會罰', '/post/' || old.id, 'longer-' || old.id);
    end loop;
  end if;
  return new;
end $$;
drop trigger if exists aah_guard_own_post on public.aah_posts;
create trigger aah_guard_own_post before update on public.aah_posts for each row
  when (current_user = 'authenticated') execute function public.aah__guard_own_post();

-- 管理員收起／還原：記低同清走標記
do $do$
declare d text; n text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah_admin_hide_post';
  n := replace(d, 'set status = ''cancelled'', pinned_until = null where id = p.id', 'set status = ''cancelled'', pinned_until = null, admin_hidden_at = now() where id = p.id');
  if n = d and d not like '%admin_hidden_at%' then raise exception 'patch hide failed'; end if;
  execute n;
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah_admin_remove_post';
  n := case when d like '%admin_hidden_at%' then d else replace(d, 'pinned_until = null,', 'pinned_until = null, admin_hidden_at = now(),') end;
  if n not like '%admin_hidden_at%' then raise exception 'patch remove failed'; end if;
  execute n;
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah_admin_undo';
  n := replace(d, 'update aah_posts set status = ''open'' where id = a.target_id', 'update aah_posts set status = ''open'', admin_hidden_at = null where id = a.target_id');
  if n = d and d not like '%admin_hidden_at%' then raise exception 'patch undo failed'; end if;
  execute n;
end $do$;

-- 張飛／單／券用唔到：取消配對，同時落架，唔會再累第二個（罰則同普通取消一樣）
create or replace function public.aah_cancel_match_void(p_match uuid, p_reason text)
returns void language plpgsql security definer set search_path to 'public' as $$
declare v_post uuid;
begin
  perform public.aah_cancel_match(p_match, p_reason);
  select post_id into v_post from aah_matches where id = p_match;
  update aah_posts set status = 'cancelled', match_id = null, pinned_until = null where id = v_post and status in ('open', 'expired') and match_id is null;
end $$;

revoke execute on function public.aah__mark_had_interest(), public.aah__guard_hidden(), public.aah__guard_own_post() from public, anon, authenticated;
revoke execute on function public.aah_cancel_match_void(uuid, text) from public, anon;
grant execute on function public.aah_cancel_match_void(uuid, text) to authenticated;
