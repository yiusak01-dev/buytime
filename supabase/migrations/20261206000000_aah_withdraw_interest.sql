-- 撳咗「有興趣」但對方未揀：可以收返（唔罰）
create or replace function public.aah_withdraw_interest(p_post uuid)
returns int language plpgsql security definer set search_path to 'public' as $$
declare n int;
begin
  delete from aah_interests where post_id = p_post and user_id = auth.uid() and status = 'pending';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'nothing to withdraw'; end if;
  return n;
end $$;
revoke all on function public.aah_withdraw_interest(uuid) from public, anon;
grant execute on function public.aah_withdraw_interest(uuid) to authenticated;
