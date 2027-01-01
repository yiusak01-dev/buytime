-- 管理員收起咗嘅單：用家想改都會見到原因（唔係靜靜雞冇反應）
do $do$
declare d text; n text;
begin
  select pg_get_functiondef(oid) into d from pg_proc where pronamespace = 'public'::regnamespace and proname = 'aah__guard_own_post';
  n := replace(d, 'if new.status = ''cancelled'' then
    if old.status', 'if old.admin_hidden_at is not null then raise exception ''post hidden''; end if;
  if new.status = ''cancelled'' then
    if old.status');
  if n = d then raise exception 'patch failed'; end if;
  execute n;
end $do$;
