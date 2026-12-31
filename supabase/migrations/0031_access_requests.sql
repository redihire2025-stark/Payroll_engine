-- Invitation-only onboarding: a prospective customer asks for access and a
-- Redihire administrator creates the workspace. Only the service role
-- (request-access / platform-admin functions) touches this table: RLS is
-- enabled with no policies, so every browser client is denied.
create table access_requests (
  id uuid primary key default gen_random_uuid(),
  company_name text not null,
  contact_name text not null,
  email text not null,
  phone text not null,
  employee_count int,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  company_id uuid references companies(id) on delete set null,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index idx_access_requests_one_pending on access_requests(email) where status = 'pending';

alter table access_requests enable row level security;
