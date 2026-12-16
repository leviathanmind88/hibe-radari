-- Yenile düğmesi: GitHub'daki tarama işini başlatır.
-- Supabase > SQL Editor'a yapıştırıp Run edin. 'BURAYA_TOKEN' yerine GitHub erişim anahtarını yazın.
-- Anahtar yalnızca bu veritabanında, dışarıdan okunamayan bir tabloda durur; sayfada ve depoda yoktur.

create extension if not exists pg_net;

create table if not exists public.private_cfg (key text primary key, value text not null);
alter table public.private_cfg enable row level security;
revoke all on public.private_cfg from anon, authenticated;

create table if not exists public.scan_log (
  id bigserial primary key,
  user_id uuid,
  at timestamptz not null default now(),
  req_id bigint
);
alter table public.scan_log enable row level security;
revoke all on public.scan_log from anon, authenticated;

insert into public.private_cfg(key, value) values ('gh_token', 'BURAYA_TOKEN')
on conflict (key) do update set value = excluded.value;

create or replace function public.request_scan() returns jsonb
language plpgsql security definer set search_path = public
as $$
declare tok text; rid bigint;
begin
  if auth.uid() is null then return jsonb_build_object('ok', false, 'reason', 'auth'); end if;
  select value into tok from public.private_cfg where key = 'gh_token';
  if tok is null or tok = 'BURAYA_TOKEN' then return jsonb_build_object('ok', false, 'reason', 'no_token'); end if;
  -- aşırı kullanımı sınırla: 3 dakikada 1, saatte en çok 10
  if exists (select 1 from public.scan_log where at > now() - interval '3 minutes')
     or (select count(*) from public.scan_log where at > now() - interval '1 hour') >= 10 then
    return jsonb_build_object('ok', false, 'reason', 'recent');
  end if;
  select net.http_post(
    url := 'https://api.github.com/repos/leviathanmind88/hibe-radari/actions/workflows/collect.yml/dispatches',
    headers := jsonb_build_object(
      'Authorization', 'Bearer ' || tok,
      'Accept', 'application/vnd.github+json',
      'X-GitHub-Api-Version', '2022-11-28',
      'User-Agent', 'hibe-radari',
      'Content-Type', 'application/json'),
    body := jsonb_build_object('ref', 'main', 'inputs', jsonb_build_object('manual', 'true'))
  ) into rid;
  insert into public.scan_log(user_id, req_id) values (auth.uid(), rid);
  return jsonb_build_object('ok', true);
end $$;

-- GitHub isteği kabul etti mi (204 = evet)?
create or replace function public.scan_status() returns jsonb
language plpgsql security definer set search_path = public
as $$
declare code int;
begin
  if auth.uid() is null then return jsonb_build_object('status', null); end if;
  select r.status_code into code from net._http_response r
   where r.id = (select req_id from public.scan_log order by id desc limit 1);
  return jsonb_build_object('status', code);
end $$;

revoke all on function public.request_scan() from public, anon;
revoke all on function public.scan_status() from public, anon;
grant execute on function public.request_scan() to authenticated;
grant execute on function public.scan_status() to authenticated;
