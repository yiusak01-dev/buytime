-- 有人寫意見：即刻彈通知俾管理員（投訴同申訴之前已經有）
create or replace function public.aah__push_on_feedback()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  perform aah__push_admins('有人寫咗意見', left(coalesce(new.text, ''), 100), 'feedback-' || new.id);
  return null;
end $$;
revoke execute on function public.aah__push_on_feedback() from public, anon, authenticated;
drop trigger if exists aah_push_feedback on public.aah_feedback;
create trigger aah_push_feedback after insert on public.aah_feedback
  for each row execute function public.aah__push_on_feedback();

-- 冇出現嘅通知：而家係逐次加重，第一次只係提醒，唔好再寫「停用 30 日」
create or replace function public.aah__push_on_report()
returns trigger language plpgsql security definer set search_path to 'public' as $$
begin
  if new.kind = 'noshow' then
    perform aah__push(new.accused_id, '對方報告你冇出現', '有誤會可以喺 48 小時內申訴', '/me', 'noshow-' || new.id);
  else
    perform aah__push_admins('有新投訴要處理', case new.kind when 'harass' then '騷擾／冒犯' when 'fake' then '假資料' when 'prepay' then '要求預先轉數' when 'scalping' then '炒飛／私下加價' else '其他' end
      || coalesce('：' || left(new.note, 60), ''), 'report-' || new.id);
  end if;
  return null;
end $$;

-- 管理員收件匣：未處理嘅數目。唔係管理員就回 null（app 用嚟決定顯唔顯示「管理」）
create or replace function public.aah_admin_inbox()
returns jsonb language plpgsql stable security definer set search_path to 'public' as $$
begin
  if auth.uid() is null or not public.aah_is_admin() then return null; end if;
  return jsonb_build_object(
    'reports', (select count(*) from aah_reports where status = 'open' and kind <> 'noshow'),
    'appeals', (select count(*) from aah_appeals where status = 'pending'),
    'feedback', (select count(*) from aah_feedback where status = 'new'),
    'done_today', (select count(*) from aah_matches where status = 'completed' and ended_at >= date_trunc('day', now() at time zone 'Asia/Hong_Kong') at time zone 'Asia/Hong_Kong'),
    'open_posts', (select count(*) from aah_posts where status = 'open' and leave_at > now()),
    'users', (select count(*) from aah_profiles)
  );
end $$;
revoke execute on function public.aah_admin_inbox() from public, anon;
grant execute on function public.aah_admin_inbox() to authenticated;
