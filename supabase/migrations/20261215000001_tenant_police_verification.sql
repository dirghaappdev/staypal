-- Add tenant police verification tracking fields & allow 'police_verification' KYC document uploads

alter table public.tenants
  add column if not exists police_verification_status text not null default 'pending'
    check (police_verification_status in ('pending', 'submitted', 'verified')),
  add column if not exists police_station text,
  add column if not exists police_verification_number text,
  add column if not exists police_submitted_at date,
  add column if not exists police_verified_at date,
  add column if not exists police_notes text;

create index if not exists tenants_owner_police_status_idx
  on public.tenants (owner_id, police_verification_status);

alter table public.tenant_documents
  drop constraint if exists tenant_documents_doc_type_check;

alter table public.tenant_documents
  add constraint tenant_documents_doc_type_check
  check (doc_type in ('aadhaar', 'pan', 'passport', 'voter_id', 'driving_license', 'police_verification', 'photo', 'other'));
