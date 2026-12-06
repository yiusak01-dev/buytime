-- 收緊分級處罰嘅內部 function 權限
--   aah__apply_pause、aah__record_late_arrival 係 security definer，但冇 revoke，
--   未登入（anon）都可以經 /rest/v1/rpc 直接叫，隨便暫停任何人配對、扣分。
--   只俾其他 function 內部用（同 aah__record_late_cancel 一樣），唔俾 app 直接叫。
revoke all on function public.aah__apply_pause(uuid, uuid, interval, text) from public, anon, authenticated;
revoke all on function public.aah__record_late_arrival(uuid, uuid, text) from public, anon, authenticated;

-- 安全建議：固定 search_path
alter function public.aah__pause_for(int) set search_path to 'public';
alter function public.aah__pause_label(interval) set search_path to 'public';
