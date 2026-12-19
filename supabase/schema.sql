-- 수희의 AI가계부: Supabase 표와 함수 (지출 내역, 로그인 계정)
-- Supabase 대시보드의 SQL Editor에 전체를 붙여넣고 Run을 누르세요. 여러 번 실행해도 기존 데이터는 지워지지 않습니다.

-- 영수증 한 장이 한 줄
create table if not exists public.receipts (
  id           text primary key,
  store        text not null default '',
  purchased_on date not null,
  purchased_at time,
  payment      text not null default '',
  created_at   timestamptz not null default now()
);

-- 영수증에 들어 있는 품목 하나가 한 줄
create table if not exists public.receipt_items (
  receipt_id text not null references public.receipts (id) on delete cascade,
  position   integer not null,
  name       text not null,
  quantity   integer not null default 1 check (quantity > 0),
  amount     integer not null,
  category   text not null,
  primary key (receipt_id, position)
);

create index if not exists receipts_purchased_on_idx on public.receipts (purchased_on);

-- 비밀 키를 가진 앱 서버만 접근할 수 있습니다. RLS를 켜고 정책을 만들지 않아 공개 키로는 읽을 수 없습니다.
alter table public.receipts enable row level security;
alter table public.receipt_items enable row level security;
revoke all on public.receipts, public.receipt_items from anon, authenticated;
grant select, insert, update, delete on public.receipts, public.receipt_items to service_role;

-- 전체 목록: 최근에 입력한 영수증이 먼저
create or replace function public.list_receipts()
returns jsonb language sql stable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', r.id,
    'store', r.store,
    'date', to_char(r.purchased_on, 'YYYY-MM-DD'),
    'time', coalesce(to_char(r.purchased_at, 'HH24:MI'), ''),
    'payment', r.payment,
    'items', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', i.name, 'quantity', i.quantity, 'amount', i.amount, 'category', i.category
      ) order by i.position), '[]'::jsonb)
      from public.receipt_items i where i.receipt_id = r.id
    )
  ) order by r.created_at desc, r.id desc), '[]'::jsonb)
  from public.receipts r;
$$;

-- 영수증과 품목을 한 번에 저장합니다. 중간에 실패하면 아무것도 바뀌지 않습니다.
create or replace function public.save_receipt(receipt jsonb)
returns void language plpgsql set search_path = '' as $$
begin
  insert into public.receipts (id, store, purchased_on, purchased_at, payment, created_at)
  values (
    receipt->>'id', receipt->>'store', (receipt->>'date')::date, nullif(receipt->>'time', '')::time,
    receipt->>'payment', coalesce((receipt->>'created_at')::timestamptz, now())
  )
  on conflict (id) do update set
    store = excluded.store, purchased_on = excluded.purchased_on,
    purchased_at = excluded.purchased_at, payment = excluded.payment;

  delete from public.receipt_items where receipt_id = receipt->>'id';

  insert into public.receipt_items (receipt_id, position, name, quantity, amount, category)
  select receipt->>'id', t.n, t.item->>'name', (t.item->>'quantity')::integer, (t.item->>'amount')::integer, t.item->>'category'
  from jsonb_array_elements(receipt->'items') with ordinality as t(item, n);
end;
$$;

create or replace function public.delete_receipt(receipt_id text)
returns void language sql set search_path = '' as $$
  delete from public.receipts where id = delete_receipt.receipt_id;
$$;

revoke execute on function public.list_receipts(), public.save_receipt(jsonb), public.delete_receipt(text) from public, anon, authenticated;
grant execute on function public.list_receipts(), public.save_receipt(jsonb), public.delete_receipt(text) to service_role;

-- 로그인 계정(Better Auth). 비밀번호는 원래 글자가 아니라 암호화된 값(해시)으로 app_accounts에 저장됩니다.
create table if not exists public.app_users (
  id                text primary key,
  name              text not null,
  username          text unique,
  "displayUsername" text,
  email             text not null unique,
  "emailVerified"   boolean not null default false,
  image             text,
  "createdAt"       timestamptz not null default now(),
  "updatedAt"       timestamptz not null default now()
);

create table if not exists public.app_accounts (
  id                      text primary key,
  "userId"                text not null references public.app_users (id) on delete cascade,
  "accountId"             text not null,
  "providerId"            text not null,
  password                text,
  "accessToken"           text,
  "refreshToken"          text,
  "idToken"               text,
  "accessTokenExpiresAt"  timestamptz,
  "refreshTokenExpiresAt" timestamptz,
  scope                   text,
  "createdAt"             timestamptz not null default now(),
  "updatedAt"             timestamptz not null default now(),
  unique ("providerId", "accountId")
);

-- 로그인한 기기 하나가 한 줄
create table if not exists public.app_sessions (
  id          text primary key,
  "userId"    text not null references public.app_users (id) on delete cascade,
  token       text not null unique,
  "expiresAt" timestamptz not null,
  "ipAddress" text,
  "userAgent" text,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create table if not exists public.app_verifications (
  id          text primary key,
  identifier  text not null,
  value       text not null,
  "expiresAt" timestamptz not null,
  "createdAt" timestamptz not null default now(),
  "updatedAt" timestamptz not null default now()
);

create index if not exists app_accounts_user_idx on public.app_accounts ("userId");
create index if not exists app_sessions_user_idx on public.app_sessions ("userId");

alter table public.app_users enable row level security;
alter table public.app_accounts enable row level security;
alter table public.app_sessions enable row level security;
alter table public.app_verifications enable row level security;
revoke all on public.app_users, public.app_accounts, public.app_sessions, public.app_verifications from anon, authenticated;
grant select, insert, update, delete on public.app_users, public.app_accounts, public.app_sessions, public.app_verifications to service_role;

-- 새 표와 함수를 API가 바로 알아보게 합니다.
notify pgrst, 'reload schema';
