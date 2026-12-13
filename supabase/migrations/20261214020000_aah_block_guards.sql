-- 封鎖咗就唔可以再互動：撳有興趣、接受有興趣都要擋（以前淨係 feed 收埋，舊連結仲撳得）
do $$
declare d text; f text;
begin
  foreach f in array array['aah_express_interest_v2', 'aah_express_interest'] loop
    d := pg_get_functiondef(('public.' || f)::regproc);
    if position('if p.author_id = me.id then raise exception ''own post''; end if;' in d) > 0
       and position('aah__blocked_pair' in d) = 0 then
      d := replace(d, 'if p.author_id = me.id then raise exception ''own post''; end if;',
        'if p.author_id = me.id then raise exception ''own post''; end if;' || chr(10) ||
        '  if public.aah__blocked_pair(me.id, p.author_id) then raise exception ''blocked''; end if;');
      execute d;
    end if;
  end loop;
end $$;

create or replace function public.aah_accept_interest(p_interest uuid, p_price integer default null)
returns uuid language plpgsql security definer set search_path to 'public' as $function$
begin
  if not exists (select 1 from aah_interests i join aah_posts p on p.id = i.post_id where i.id = p_interest and p.author_id = auth.uid()) then
    raise exception 'not author';
  end if;
  if exists (select 1 from aah_interests i where i.id = p_interest and public.aah__blocked_pair(auth.uid(), i.user_id)) then
    raise exception 'blocked';
  end if;
  return public.aah__accept(p_interest, p_price);
end $function$;

-- 封鎖嗰陣：雙方喺對方 post 嘅 pending 有興趣一律清走
create or replace function public.aah__drop_interests_on_block()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  delete from aah_interests i using aah_posts p
   where i.post_id = p.id and i.status = 'pending'
     and ((p.author_id = new.blocker_id and i.user_id = new.blocked_id)
       or (p.author_id = new.blocked_id and i.user_id = new.blocker_id));
  return null;
end $function$;
revoke all on function public.aah__drop_interests_on_block() from public, anon, authenticated;
drop trigger if exists aah_blocks_drop_interests on public.aah_blocks;
create trigger aah_blocks_drop_interests after insert on public.aah_blocks
  for each row execute function public.aah__drop_interests_on_block();
