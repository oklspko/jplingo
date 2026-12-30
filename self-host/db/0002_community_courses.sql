-- 社区课程（上传 → 审核 → 上架 → 下载/导入 → 后续版本自动更新）—— 未来接 Supabase 用的表结构草案
-- ⚠️ 目前前端用的是本机 localStorage 版（useJpCommunity.ts）；此文件尚未在线上执行。
-- 用法（有服务器权限时）：docker compose exec -T db psql -U postgres -d postgres < db/0002_community_courses.sql

create table if not exists public.community_courses (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  owner_email text not null default '',
  title text not null,
  description text not null default '',
  author text not null default '匿名作者',
  level text not null default '',
  payload jsonb not null,                         -- { coursePacks: [...], courses: {...} }
  version integer not null default 1,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  review_note text not null default '',
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  downloads integer not null default 0,
  course_count integer not null default 0,
  statement_count integer not null default 0,
  pack_ids text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists community_courses_status_idx on public.community_courses (status, updated_at desc);
create index if not exists community_courses_owner_idx on public.community_courses (owner_id);

-- 管理员名单
create table if not exists public.community_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create or replace function public.is_community_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.community_admins a where a.user_id = auth.uid());
$$;

alter table public.community_courses enable row level security;
alter table public.community_admins enable row level security;

drop policy if exists "community read approved or own or admin" on public.community_courses;
create policy "community read approved or own or admin"
  on public.community_courses for select
  using (status = 'approved' or owner_id = auth.uid() or public.is_community_admin());

drop policy if exists "community insert own" on public.community_courses;
create policy "community insert own"
  on public.community_courses for insert
  with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists "community update own or admin" on public.community_courses;
create policy "community update own or admin"
  on public.community_courses for update
  using (owner_id = auth.uid() or public.is_community_admin())
  with check (owner_id = auth.uid() or public.is_community_admin());

drop policy if exists "community delete own or admin" on public.community_courses;
create policy "community delete own or admin"
  on public.community_courses for delete
  using (owner_id = auth.uid() or public.is_community_admin());

drop policy if exists "community admins read self" on public.community_admins;
create policy "community admins read self"
  on public.community_admins for select
  using (user_id = auth.uid());

-- 非管理员不能自己改 status / review_*；上传者改内容时自动重新进入待审核并 +1 版本
create or replace function public.community_courses_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_community_admin() then
    new.status := 'pending';
    new.review_note := '';
    new.reviewed_by := null;
    new.reviewed_at := null;
    if new.payload is distinct from old.payload then
      new.version := old.version + 1;
      new.updated_at := now();
    end if;
  end if;
  return new;
end;
$$;
drop trigger if exists community_courses_guard_trg on public.community_courses;
create trigger community_courses_guard_trg
  before update on public.community_courses
  for each row execute function public.community_courses_guard();

-- 下载计数：任何人（含未登录）都能给「已通过」的课程 +1（SECURITY DEFINER 绕过 update 的 RLS 限制）
create or replace function public.increment_community_download(cid uuid)
returns integer
language sql
security definer
set search_path = public
as $$
  update public.community_courses
     set downloads = downloads + 1
   where id = cid and status = 'approved'
  returning downloads;
$$;
grant execute on function public.increment_community_download(uuid) to anon, authenticated;

-- 自托管需显式授权
grant select, insert, update, delete on table public.community_courses to anon, authenticated;
grant select on table public.community_admins to authenticated;
grant all on table public.community_courses, public.community_admins to service_role;

-- 管理账号（已在服务器 GoTrue 建好：admin@jplingo.cn）→ 加入管理员名单
insert into public.community_admins (user_id)
values ('f4aded84-adf8-4225-b215-bfb5fc26f270')
on conflict do nothing;

-- 以后要加管理员：
--   insert into public.community_admins (user_id) values ('<auth.users.id>') on conflict do nothing;
