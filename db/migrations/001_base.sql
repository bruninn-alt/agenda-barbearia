-- Casa Modelo · esquema inicial. Instantes em UTC, grade e datas em America/Sao_Paulo.

-- Relógio único da aplicação. Os testes trocam o corpo desta função por uma versão controlável.
CREATE FUNCTION ag_now() RETURNS timestamptz LANGUAGE sql STABLE AS $$ SELECT clock_timestamp() $$;

CREATE FUNCTION ag_normalize(value text) RETURNS text LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
  SELECT trim(regexp_replace(translate(lower(coalesce(value, '')),
    'áàâãäåéèêëíìîïóòôõöúùûüçñý', 'aaaaaaeeeeiiiiooooouuuucny'), '\s+', ' ', 'g'))
$$;

-- ---------- Contas ----------
CREATE TABLE accounts (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE CHECK (email = lower(email)),
  "emailVerified" boolean NOT NULL DEFAULT false,
  image text,
  username text NOT NULL UNIQUE CHECK (username ~ '^[a-z0-9._-]{3,30}$'),
  "displayUsername" text,
  "twoFactorEnabled" boolean NOT NULL DEFAULT false,
  role text NOT NULL DEFAULT 'customer' CHECK (role IN ('customer', 'owner')),
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX accounts_um_dono ON accounts (role) WHERE role = 'owner';

CREATE TABLE credentials (
  id text PRIMARY KEY,
  "accountId" text NOT NULL,
  "providerId" text NOT NULL,
  "userId" text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  "accessToken" text, "refreshToken" text, "idToken" text,
  "accessTokenExpiresAt" timestamptz, "refreshTokenExpiresAt" timestamptz, scope text,
  password text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE ("providerId", "accountId")
);
CREATE INDEX credentials_user ON credentials ("userId");

CREATE TABLE sessions (
  id text PRIMARY KEY,
  "expiresAt" timestamptz NOT NULL,
  token text NOT NULL UNIQUE,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now(),
  "ipAddress" text, "userAgent" text,
  "userId" text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  scope text NOT NULL DEFAULT 'customer' CHECK (scope IN ('customer', 'owner')),
  persistent boolean NOT NULL DEFAULT false
);
CREATE INDEX sessions_user ON sessions ("userId");

CREATE TABLE verification_tokens (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  "expiresAt" timestamptz NOT NULL,
  "createdAt" timestamptz NOT NULL DEFAULT now(),
  "updatedAt" timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX verification_identifier ON verification_tokens (identifier);

CREATE TABLE two_factor (
  id text PRIMARY KEY,
  secret text NOT NULL,
  "backupCodes" text NOT NULL,
  "userId" text NOT NULL REFERENCES accounts (id) ON DELETE CASCADE,
  verified boolean DEFAULT true,
  "failedVerificationCount" integer DEFAULT 0,
  "lockedUntil" timestamptz
);
CREATE INDEX two_factor_user ON two_factor ("userId");

-- ---------- Clientes ----------
CREATE TABLE customers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id text UNIQUE REFERENCES accounts (id) ON DELETE SET NULL,
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 80),
  name_search text GENERATED ALWAYS AS (ag_normalize(name)) STORED,
  phone text NOT NULL CHECK (phone ~ '^\+55[1-9][0-9]{9,10}$'),
  email text,
  origin text NOT NULL CHECK (origin IN ('web', 'manual')),
  merged_into uuid REFERENCES customers (id),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX customers_phone ON customers (phone);
CREATE INDEX customers_name ON customers (name_search text_pattern_ops);

-- ---------- Agenda ----------
-- Linha estável bloqueada (FOR UPDATE) antes de qualquer mudança na agenda.
CREATE TABLE agenda_lock (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  version bigint NOT NULL DEFAULT 1
);
INSERT INTO agenda_lock DEFAULT VALUES;

CREATE TABLE days (
  local_date date PRIMARY KEY,
  closed boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE slots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  local_date date NOT NULL REFERENCES days (local_date),
  local_hour smallint NOT NULL CHECK (local_hour BETWEEN 0 AND 23),
  starts_at timestamptz NOT NULL UNIQUE,
  ends_at timestamptz NOT NULL,
  enabled boolean NOT NULL DEFAULT false,
  blocked boolean NOT NULL DEFAULT false,
  version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (local_date, local_hour),
  CHECK (ends_at = starts_at + interval '60 minutes'),
  CHECK (NOT (enabled AND blocked)),
  CHECK ((starts_at AT TIME ZONE 'America/Sao_Paulo') = local_date + make_interval(hours => local_hour::int))
);

CREATE TABLE services (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (length(name) BETWEEN 2 AND 60),
  description text NOT NULL DEFAULT '' CHECK (length(description) <= 160),
  price_cents integer NOT NULL CHECK (price_cents BETWEEN 0 AND 1000000),
  category text NOT NULL DEFAULT 'Cabelo' CHECK (length(category) BETWEEN 2 AND 40),
  tool text NOT NULL DEFAULT 'nenhuma' CHECK (tool IN ('nenhuma', 'tesoura', 'maquina', 'pincel', 'navalha', 'pente')),
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'active', 'inactive')),
  is_example boolean NOT NULL DEFAULT false,
  sort integer NOT NULL DEFAULT 0,
  version integer NOT NULL DEFAULT 1,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE bookings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  slot_id uuid NOT NULL REFERENCES slots (id),
  starts_at timestamptz NOT NULL,
  customer_id uuid NOT NULL REFERENCES customers (id),
  origin text NOT NULL CHECK (origin IN ('web', 'telefone', 'balcao')),
  contact_name text NOT NULL,
  contact_phone text NOT NULL,
  status text NOT NULL DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'completed', 'no_show', 'cancelled')),
  version integer NOT NULL DEFAULT 1,
  service_id uuid REFERENCES services (id),
  service_name text,
  service_price_cents integer,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((service_name IS NULL) = (service_price_cents IS NULL))
);
CREATE UNIQUE INDEX bookings_uma_por_vaga ON bookings (slot_id) WHERE status = 'confirmed';
CREATE INDEX bookings_titular ON bookings (status, customer_id, starts_at);
CREATE INDEX bookings_contato ON bookings (status, contact_phone, starts_at);
CREATE INDEX bookings_inicio ON bookings (starts_at);

-- Consulta canônica: página inicial, reserva e painel leem a disponibilidade só daqui.
CREATE VIEW free_slots AS
  SELECT s.id, s.local_date, s.local_hour, s.starts_at, s.ends_at, s.version
  FROM slots s JOIN days d USING (local_date)
  WHERE s.enabled AND NOT d.closed AND s.starts_at > ag_now()
    AND NOT EXISTS (SELECT 1 FROM bookings b WHERE b.slot_id = s.id AND b.status = 'confirmed');

CREATE TABLE booking_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  booking_id uuid NOT NULL REFERENCES bookings (id),
  kind text NOT NULL,
  actor text NOT NULL CHECK (actor IN ('customer', 'owner', 'system')),
  previous_starts_at timestamptz,
  starts_at timestamptz,
  reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX booking_events_booking ON booking_events (booking_id, id);

CREATE TABLE audit_log (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  actor text NOT NULL,
  action text NOT NULL,
  entity text NOT NULL,
  entity_id text,
  detail jsonb NOT NULL DEFAULT '{}',
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Conteúdo ----------
CREATE TABLE settings (
  id smallint PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  average_price_cents integer CHECK (average_price_cents BETWEEN 0 AND 1000000),
  reminder_hours integer[] NOT NULL DEFAULT '{24,3}',
  reminders_enabled boolean NOT NULL DEFAULT true,
  content_version bigint NOT NULL DEFAULT 1,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE page_revisions (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  status text NOT NULL CHECK (status IN ('draft', 'published', 'archived')),
  content jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  published_at timestamptz
);
CREATE UNIQUE INDEX page_um_rascunho ON page_revisions (status) WHERE status = 'draft';
CREATE UNIQUE INDEX page_uma_publicada ON page_revisions (status) WHERE status = 'published';

CREATE TABLE media (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_key text NOT NULL UNIQUE,
  width integer NOT NULL,
  height integer NOT NULL,
  bytes integer NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  deleted_at timestamptz
);

-- ---------- Confiabilidade e mensagens ----------
CREATE TABLE idempotency_keys (
  actor text NOT NULL,
  operation text NOT NULL,
  key text NOT NULL CHECK (length(key) BETWEEN 16 AND 100),
  request_hash text NOT NULL,
  status_code integer NOT NULL,
  response jsonb NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (actor, operation, key)
);

CREATE TABLE consents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_id uuid NOT NULL REFERENCES customers (id),
  purpose text NOT NULL DEFAULT 'lembrete_atendimento',
  channel text NOT NULL DEFAULT 'whatsapp',
  destination text NOT NULL,
  origin text NOT NULL CHECK (origin IN ('conta', 'reserva', 'balcao', 'telefone')),
  text_version text NOT NULL,
  granted_at timestamptz NOT NULL DEFAULT now(),
  revoked_at timestamptz,
  revoked_origin text
);
CREATE UNIQUE INDEX consents_ativo ON consents (customer_id, purpose, channel) WHERE revoked_at IS NULL;
CREATE INDEX consents_destino ON consents (destination) WHERE revoked_at IS NULL;

CREATE TABLE outbox (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  kind text NOT NULL CHECK (kind IN ('whatsapp_lembrete')),
  booking_id uuid NOT NULL REFERENCES bookings (id),
  booking_version integer NOT NULL,
  window_hours integer NOT NULL,
  run_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'accepted', 'reconciling', 'cancelled', 'failed')),
  attempts integer NOT NULL DEFAULT 0,
  locked_until timestamptz,
  provider_message_id text,
  delivery_status text,
  delivery_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (booking_id, booking_version, window_hours)
);
CREATE INDEX outbox_fila ON outbox (run_at) WHERE status IN ('pending', 'processing', 'reconciling');
CREATE INDEX outbox_mensagem ON outbox (provider_message_id);

CREATE TABLE notification_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  dedupe_key text NOT NULL UNIQUE,
  kind text NOT NULL,
  payload jsonb NOT NULL,
  received_at timestamptz NOT NULL DEFAULT now(),
  processed_at timestamptz
);

CREATE TABLE rate_limits (
  key text PRIMARY KEY,
  hits integer NOT NULL,
  resets_at timestamptz NOT NULL
);

-- Caixa local de desenvolvimento e teste. Em produção permanece vazia.
CREATE TABLE local_messages (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  channel text NOT NULL CHECK (channel IN ('email', 'whatsapp')),
  destination text NOT NULL,
  subject text,
  body text NOT NULL,
  reference text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- ---------- Avisos entre processos ----------
CREATE FUNCTION ag_notify_content() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v bigint;
BEGIN
  UPDATE settings SET content_version = content_version + 1, updated_at = now() WHERE id = 1 RETURNING content_version INTO v;
  PERFORM pg_notify('ag_events', json_build_object('type', 'content', 'version', v)::text);
  RETURN NULL;
END $$;
CREATE TRIGGER services_aviso AFTER INSERT OR UPDATE OR DELETE ON services FOR EACH STATEMENT EXECUTE FUNCTION ag_notify_content();
