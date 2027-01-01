-- 管理頁：每個商場放咗幾多、交收成功幾多（淨係總數，冇個人資料）
create or replace function public.aah_admin_mall_stats(p_days int default 30)
returns table(mall_id text, mall_name text, posts bigint, completed bigint, people bigint, parking bigint, dining bigint, offer bigint, groupbuy bigint)
language plpgsql stable security definer set search_path to 'public' as $$
declare v_from timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 3650));
begin
  if not public.aah_is_admin() then raise exception 'not admin'; end if;
  return query
  with p as (
    select x.mall_id, max(x.mall_name) n, count(*) c from aah_posts x
    where x.created_at >= v_from and not coalesce(x.review_only, false) group by 1
  ), m as (
    select y.mall_id, max(y.mall_name) n, count(*) c,
      count(*) filter (where y.scenario = 'parking') a, count(*) filter (where y.scenario = 'dining') b,
      count(*) filter (where y.scenario = 'offer') o, count(*) filter (where y.scenario = 'groupbuy') g
    from aah_matches y where y.status = 'completed' and y.ended_at >= v_from group by 1
  ), u as (
    select y.mall_id, count(distinct q.user_id) c from aah_matches y join aah_match_participants q on q.match_id = y.id
    where y.status = 'completed' and y.ended_at >= v_from group by 1
  )
  select coalesce(p.mall_id, m.mall_id), coalesce(p.n, m.n), coalesce(p.c, 0), coalesce(m.c, 0), coalesce(u.c, 0),
         coalesce(m.a, 0), coalesce(m.b, 0), coalesce(m.o, 0), coalesce(m.g, 0)
  from p full join m on m.mall_id = p.mall_id left join u on u.mall_id = m.mall_id
  order by 4 desc, 3 desc;
end $$;
revoke execute on function public.aah_admin_mall_stats(int) from public, anon;
grant execute on function public.aah_admin_mall_stats(int) to authenticated;
