-- 改地點／時間：系統訊息講明要對方再確認
create or replace function public.aah_change_meet(p_match uuid, p_place text, p_at timestamptz)
returns void language plpgsql security definer set search_path to 'public' as $function$
begin
  if not public.aah_is_participant(p_match) then raise exception 'not participant'; end if;
  if not exists (select 1 from aah_matches where id = p_match and status = 'active') then raise exception 'match not active'; end if;
  update aah_matches set meet_place = left(p_place, 40), meet_at = p_at where id = p_match;
  update aah_match_participants set confirmed_at = case when user_id = auth.uid() then now() else null end where match_id = p_match;
  insert into aah_messages (match_id, from_id, text)
    values (p_match, null, '見面改咗：' || left(p_place, 40) || '・' || to_char(p_at at time zone 'Asia/Hong_Kong', 'HH24:MI') || '。等對方再撳「OK，就喺度見」先算約好。');
end $function$;
