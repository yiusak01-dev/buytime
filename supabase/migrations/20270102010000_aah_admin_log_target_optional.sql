-- 改商場條件冇 uuid 對象：target_id 可以留空
alter table public.aah_admin_actions alter column target_id drop not null;
