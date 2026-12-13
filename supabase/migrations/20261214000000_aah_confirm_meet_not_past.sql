-- 約定時間已經過咗就唔可以「確認」舊時間（費事一確認就即刻被報冇出現）；要先改時間
create or replace function public.aah_confirm_meet(p_match uuid)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.aah_is_participant(p_match) then raise exception 'not participant'; end if;
  if exists (select 1 from aah_matches where id = p_match and meet_at < now() - interval '1 minute') then
    raise exception 'meet time passed';
  end if;
  update aah_match_participants set confirmed_at = coalesce(confirmed_at, now()) where match_id = p_match and user_id = auth.uid();
end $function$;
