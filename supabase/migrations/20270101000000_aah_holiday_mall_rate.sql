-- 公眾假期同星期六日一樣用假日時租（同 app 嘅 HK_PUBLIC_HOLIDAYS 一致；每年 5 月公佈下一年要補）
create or replace function public.aah__is_hk_holiday(p_day date)
returns boolean language sql immutable set search_path to 'public' as $$
  select extract(isodow from p_day) in (6, 7) or p_day = any (array[
    '2026-01-01','2026-02-17','2026-02-18','2026-02-19','2026-04-03','2026-04-04','2026-04-06','2026-04-07',
    '2026-05-01','2026-05-25','2026-06-19','2026-07-01','2026-09-26','2026-10-01','2026-10-19','2026-12-25','2026-12-26',
    '2027-01-01','2027-02-06','2027-02-08','2027-02-09','2027-03-26','2027-03-27','2027-03-29','2027-04-05',
    '2027-05-01','2027-05-13','2027-06-09','2027-07-01','2027-09-16','2027-10-01','2027-10-08','2027-12-25','2027-12-27'
  ]::date[])
$$;

create or replace function public.aah__mall_rate(p_mall text)
returns numeric language sql stable security definer set search_path to 'public' as $function$
  with m as (
    select
      case
        when hourly_rate_weekday_num > 0 then hourly_rate_weekday_num
        when hourly_rate_weekday ~ '^\s*\$?\d+(\.\d+)?\s*$' then regexp_replace(hourly_rate_weekday, '[^0-9.]', '', 'g')::numeric
      end as wd,
      case
        when hourly_rate_holiday_num > 0 then hourly_rate_holiday_num
        when hourly_rate_holiday_num is null and hourly_rate_weekend > 0 then hourly_rate_weekend
      end as we
    from public.malls
    where id::text = p_mall
  )
  select case
    when public.aah__is_hk_holiday((now() at time zone 'Asia/Hong_Kong')::date) and m.we is not null then m.we
    else m.wd
  end
  from m
$function$;
revoke execute on function public.aah__is_hk_holiday(date) from public, anon, authenticated;
