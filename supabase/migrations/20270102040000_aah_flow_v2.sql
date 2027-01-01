-- 夾單跟返約定時間；預設見面時間鬆啲；加時連見面一齊推；排隊飛改叫號；走咗會話俾放單人知
create or replace function public.aah__accept(p_interest uuid, p_price integer)
returns uuid language plpgsql security definer set search_path to 'public' as $$
declare
  i aah_interests%rowtype;
  p aah_posts%rowtype;
  m_id uuid;
  joined int;
  v_eta timestamptz;
  v_meet timestamptz;
  v_set boolean := false;
begin
  select * into i from aah_interests where id = p_interest for update;
  select * into p from aah_posts where id = i.post_id for update;
  if p.status <> 'open' or p.leave_at < now() then raise exception 'post closed'; end if;
  if i.status <> 'pending' then raise exception 'interest not pending'; end if;
  if i.en_route then
    v_eta := least(greatest(i.eta_at, now() + interval '5 minutes'), p.leave_at);
  end if;
  -- 放單嗰陣講好幾時見（夾單）：跟返嗰個時間，唔會自己出第二個
  if p.fields->>'meetAt' ~ '^[0-9]{13}$' then
    v_meet := to_timestamp((p.fields->>'meetAt')::bigint / 1000.0);
    if v_meet < now() + interval '2 minutes' or v_meet > now() + interval '12 hours' then v_meet := null; end if;
  end if;
  v_set := v_meet is not null and p.scenario = 'groupbuy' and coalesce(p.need_count, 1) = 1;
  if p.match_id is not null and p.scenario = 'groupbuy' then
    m_id := p.match_id;
    insert into aah_messages (match_id, from_id, text) values (m_id, null, coalesce(i.display_name, '有人') || ' 加入咗夾單');
  else
    insert into aah_matches (post_id, scenario, mall_id, mall_name, shop, price, pay_methods, author_id, meet_place, meet_at, en_route_user, eta_at)
    values (p.id, p.scenario, p.mall_id, p.mall_name, p.shop, case when p.price is null then null else coalesce(p_price, i.offer, p.price) end,
            p.pay_methods, p.author_id,
            case when p.scenario = 'parking' then coalesce((
               select left(concat_ws(' ', ml.redeem_floor, ml.redeem_place), 40) from malls ml
                where ml.id::text = p.mall_id and ml.redeem_source_url is not null and ml.redeem_place is not null),
               '詢問處／換泊車處') else p.shop || '門口' end,
            coalesce(v_eta, v_meet, greatest(least(now() + case when p.scenario = 'parking' then interval '5 minutes' else interval '10 minutes' end, p.leave_at), now() + interval '3 minutes')),
            case when i.en_route then i.user_id end,
            v_eta)
    returning id into m_id;
    -- 條件全部寫明咗，放單嗰個揀人就等於應承咗呢個時間；對方仲要確認
    insert into aah_match_participants (match_id, user_id, display_name, confirmed_at) values (m_id, p.author_id, coalesce(p.author_name, '用戶'), case when v_set then now() end);
    insert into aah_messages (match_id, from_id, text) values (m_id, null,
      case when i.en_route
        then '配對成功！' || coalesce(i.display_name, '對方') || ' 去緊，講咗 ' || to_char(v_eta at time zone 'Asia/Hong_Kong', 'HH24:MI') || ' 前到。確認見面地點，到咗撳「我到咗」。'
        else '配對成功！確認見面地點同時間，到咗撳「我到咗」。' end);
  end if;
  insert into aah_match_participants (match_id, user_id, display_name) values (m_id, i.user_id, coalesce(i.display_name, '用戶'))
  on conflict do nothing;
  update aah_interests set status = 'accepted' where id = i.id;
  insert into aah_interest_messages (interest_id, from_id, text)
    values (i.id, p.author_id, case when p.scenario = 'groupbuy' then '好呀，一齊夾' when p_price is not null and p_price <> p.price then 'OK，$' || p_price || ' 得' else '仲喺度，嚟啦' end);
  select count(*) - 1 into joined from aah_match_participants where match_id = m_id;
  if p.scenario <> 'groupbuy' or joined >= coalesce(p.need_count, 1) then
    update aah_posts set status = 'matched', match_id = m_id, pinned_until = null where id = p.id;
    -- 齊人嗰刻，原本個時間已經太趕：推後 10 分鐘，唔好一齊人就話過咗時間
    if p.scenario = 'groupbuy' then
      update aah_matches set meet_at = now() + interval '10 minutes' where id = m_id and meet_at < now() + interval '3 minutes';
    end if;
    insert into aah_interest_messages (interest_id, from_id, text)
      select id, p.author_id, '唔好意思，已經俾咗人' from aah_interests where post_id = p.id and status = 'pending';
    update aah_interests set status = 'declined', declined_by_match = true where post_id = p.id and status = 'pending';
  else
    update aah_posts set match_id = m_id where id = p.id;
  end if;
  return m_id;
end $$;

-- 加時：夾單嘅見面時間一齊推後
do $do$
declare d text; n text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah__guard_own_post';
  if d not like '%meetAt%' then
    n := replace(d, '  v_until := to_char(new.leave_at', '  if old.fields->>''meetAt'' ~ ''^[0-9]{13}$'' then
    new.fields := jsonb_set(old.fields, ''{meetAt}'', to_jsonb(((old.fields->>''meetAt'')::bigint + round(extract(epoch from new.leave_at - old.leave_at) * 1000))::bigint));
    if old.match_id is not null then
      update aah_matches set meet_at = to_timestamp((new.fields->>''meetAt'')::bigint / 1000.0) where id = old.match_id and status = ''active'';
    end if;
  end if;
  v_until := to_char(new.leave_at');
    if n = d then raise exception 'patch failed'; end if;
    execute n;
  end if;
end $do$;

-- 排隊飛：叫快咗就改叫號；預計叫號只可以改早（想遲啲要用加時，有次數規矩）
create or replace function public.aah_update_calling(p_post uuid, p_calling text, p_mins int default null)
returns void language plpgsql security definer set search_path to 'public' as $$
declare p aah_posts%rowtype; v_leave timestamptz; r record;
begin
  select * into p from aah_posts where id = p_post for update;
  if p.id is null or p.author_id is distinct from auth.uid() then raise exception 'not author'; end if;
  if p.scenario <> 'dining' or p.status <> 'open' or p.leave_at <= now() then raise exception 'post closed'; end if;
  if p_mins is not null then
    if p_mins < 1 then raise exception 'bad leave time'; end if;
    v_leave := least(now() + make_interval(mins => p_mins), p.leave_at);
  end if;
  update aah_posts set fields = case when coalesce(trim(p_calling), '') = '' then fields else jsonb_set(coalesce(fields, '{}'::jsonb), '{calling}', to_jsonb(left(trim(p_calling), 10))) end,
         leave_at = coalesce(v_leave, leave_at) where id = p_post;
  for r in select user_id from aah_interests where post_id = p_post and status = 'pending' loop
    perform aah__push(r.user_id, coalesce(p.shop, '') || ' 叫到 ' || left(trim(coalesce(p_calling, '')), 10), '預計 ' || to_char(coalesce(v_leave, p.leave_at) at time zone 'Asia/Hong_Kong', 'HH24:MI') || ' 叫到你想要嗰張', '/post/' || p_post, 'calling-' || p_post);
  end loop;
end $$;
revoke execute on function public.aah_update_calling(uuid, text, int) from public, anon;
grant execute on function public.aah_update_calling(uuid, text, int) to authenticated;

-- 有人收返：話俾放單嗰個知，唔會一路等佢
create or replace function public.aah_withdraw_interest(p_post uuid)
returns integer language plpgsql security definer set search_path to 'public' as $$
declare n int; v_name text; p aah_posts%rowtype;
begin
  select display_name into v_name from aah_interests where post_id = p_post and user_id = auth.uid() and status = 'pending';
  delete from aah_interests where post_id = p_post and user_id = auth.uid() and status = 'pending';
  get diagnostics n = row_count;
  if n = 0 then raise exception 'nothing to withdraw'; end if;
  select * into p from aah_posts where id = p_post;
  if p.status = 'open' and p.leave_at > now() then
    perform aah__push(p.author_id, coalesce(v_name, '對方') || ' 唔要喇', coalesce(p.shop, '') || '・張單仲喺度，繼續等人', '/post/' || p_post, 'int-' || p_post);
  end if;
  return n;
end $$;
