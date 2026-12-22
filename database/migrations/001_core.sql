-- Portable across SQLite (development) and PostgreSQL (production).
-- Times are epoch milliseconds (BIGINT). Money is whole currency units (BIGINT). Booleans are INTEGER 0/1.

CREATE TABLE accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'player' CHECK (role IN ('owner','senior_admin','admin','moderator','staff','player')),
  banned_until BIGINT,
  ban_reason TEXT,
  muted_until BIGINT,
  mute_reason TEXT,
  created_at BIGINT NOT NULL,
  updated_at BIGINT NOT NULL,
  last_login_at BIGINT
);

CREATE TABLE recovery_codes (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  code_hash TEXT NOT NULL,
  expires_at BIGINT,
  used_at BIGINT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_recovery_account ON recovery_codes(account_id);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL CHECK (kind IN ('web','client')),
  remember INTEGER NOT NULL DEFAULT 0,
  ip TEXT,
  user_agent TEXT,
  created_at BIGINT NOT NULL,
  last_seen_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  revoked_at BIGINT
);
CREATE INDEX idx_sessions_account ON sessions(account_id);

CREATE TABLE minecraft_links (
  uuid TEXT PRIMARY KEY,
  account_id TEXT NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  linked_at BIGINT NOT NULL,
  last_seen_at BIGINT,
  last_ip TEXT
);

CREATE TABLE link_codes (
  code TEXT PRIMARY KEY,
  uuid TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL
);

CREATE TABLE join_tickets (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  uuid TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  expires_at BIGINT NOT NULL,
  consumed_at BIGINT
);
CREATE INDEX idx_tickets_uuid ON join_tickets(uuid);

-- A player currently authenticated in game (ended_at IS NULL) or the last session (for optional IP remember).
CREATE TABLE game_sessions (
  uuid TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  ip TEXT,
  method TEXT NOT NULL,
  authenticated_at BIGINT NOT NULL,
  ended_at BIGINT
);

CREATE TABLE characters (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,
  first_name TEXT NOT NULL,
  last_name TEXT NOT NULL,
  name_key TEXT NOT NULL,
  backstory TEXT NOT NULL DEFAULT '',
  xp BIGINT NOT NULL DEFAULT 0,
  playtime_seconds BIGINT NOT NULL DEFAULT 0,
  reputation INTEGER NOT NULL DEFAULT 0,
  created_at BIGINT NOT NULL,
  deleted_at BIGINT
);
CREATE UNIQUE INDEX idx_characters_name ON characters(name_key) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_characters_slot ON characters(account_id, slot) WHERE deleted_at IS NULL;

CREATE TABLE account_state (
  account_id TEXT PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  active_character_id TEXT REFERENCES characters(id)
);

CREATE TABLE wallets (
  character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  cash BIGINT NOT NULL DEFAULT 0 CHECK (cash >= 0),
  bank BIGINT NOT NULL DEFAULT 0 CHECK (bank >= 0)
);

CREATE TABLE transactions (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  from_character_id TEXT REFERENCES characters(id),
  to_character_id TEXT REFERENCES characters(id),
  amount BIGINT NOT NULL CHECK (amount > 0),
  memo TEXT NOT NULL DEFAULT '',
  actor_account_id TEXT,
  idempotency_key TEXT,
  created_at BIGINT NOT NULL
);
CREATE UNIQUE INDEX idx_transactions_idem ON transactions(actor_account_id, idempotency_key) WHERE idempotency_key IS NOT NULL;
CREATE INDEX idx_transactions_from ON transactions(from_character_id, created_at);
CREATE INDEX idx_transactions_to ON transactions(to_character_id, created_at);

CREATE TABLE jobs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  salary BIGINT NOT NULL CHECK (salary >= 0),
  max_slots INTEGER NOT NULL DEFAULT 20,
  requires_approval INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE character_jobs (
  character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  hired_at BIGINT NOT NULL,
  minutes_since_pay INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE job_applications (
  id TEXT PRIMARY KEY,
  job_id TEXT NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending','accepted','rejected')),
  created_at BIGINT NOT NULL,
  decided_at BIGINT,
  decided_by TEXT
);

CREATE TABLE properties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL DEFAULT '',
  price BIGINT NOT NULL CHECK (price >= 0),
  owner_character_id TEXT REFERENCES characters(id) ON DELETE SET NULL,
  purchased_at BIGINT,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE shop_items (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  price BIGINT NOT NULL CHECK (price >= 0),
  material TEXT NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity BETWEEN 1 AND 64),
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE deliveries (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  material TEXT NOT NULL,
  quantity INTEGER NOT NULL,
  label TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  delivered_at BIGINT
);
CREATE INDEX idx_deliveries_character ON deliveries(character_id, delivered_at);

CREATE TABLE contacts (
  owner_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  contact_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  PRIMARY KEY (owner_id, contact_id)
);

CREATE TABLE organizations (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL UNIQUE,
  tag TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('organization','faction')),
  description TEXT NOT NULL DEFAULT '',
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  created_at BIGINT NOT NULL
);

CREATE TABLE org_members (
  character_id TEXT PRIMARY KEY REFERENCES characters(id) ON DELETE CASCADE,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  rank TEXT NOT NULL CHECK (rank IN ('owner','officer','member')),
  joined_at BIGINT NOT NULL
);

CREATE TABLE org_invites (
  id TEXT PRIMARY KEY,
  org_id TEXT NOT NULL REFERENCES organizations(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  invited_by TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  UNIQUE (org_id, character_id)
);

CREATE TABLE conversations (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('direct','group','org')),
  title TEXT NOT NULL DEFAULT '',
  direct_key TEXT UNIQUE,
  org_id TEXT UNIQUE REFERENCES organizations(id) ON DELETE CASCADE,
  created_at BIGINT NOT NULL,
  last_message_at BIGINT NOT NULL DEFAULT 0
);

CREATE TABLE conversation_members (
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  joined_at BIGINT NOT NULL,
  last_read_at BIGINT NOT NULL DEFAULT 0,
  PRIMARY KEY (conversation_id, character_id)
);

CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  conversation_id TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  read_at BIGINT
);
CREATE INDEX idx_notifications_character ON notifications(character_id, created_at);

CREATE TABLE posts (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'feed',
  created_at BIGINT NOT NULL,
  deleted_at BIGINT
);
CREATE INDEX idx_posts_created ON posts(created_at);

CREATE TABLE comments (
  id TEXT PRIMARY KEY,
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  author_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE reactions (
  post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('like','love','laugh','wow')),
  created_at BIGINT NOT NULL,
  PRIMARY KEY (post_id, character_id)
);

CREATE TABLE missions (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  objective TEXT NOT NULL,
  target INTEGER NOT NULL CHECK (target > 0),
  reward_cash BIGINT NOT NULL DEFAULT 0,
  reward_xp BIGINT NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE character_missions (
  character_id TEXT NOT NULL REFERENCES characters(id) ON DELETE CASCADE,
  mission_id TEXT NOT NULL REFERENCES missions(id) ON DELETE CASCADE,
  progress INTEGER NOT NULL DEFAULT 0,
  completed_at BIGINT,
  claimed_at BIGINT,
  PRIMARY KEY (character_id, mission_id)
);

CREATE TABLE moderation_actions (
  id TEXT PRIMARY KEY,
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  action TEXT NOT NULL,
  reason TEXT NOT NULL DEFAULT '',
  duration_minutes INTEGER,
  created_by TEXT NOT NULL,
  created_at BIGINT NOT NULL
);

CREATE TABLE chat_log (
  id TEXT PRIMARY KEY,
  uuid TEXT NOT NULL,
  account_id TEXT,
  character_name TEXT NOT NULL DEFAULT '',
  channel TEXT NOT NULL,
  message TEXT NOT NULL,
  blocked_reason TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_chat_created ON chat_log(created_at);

CREATE TABLE ui_documents (
  surface TEXT PRIMARY KEY,
  draft_json TEXT NOT NULL,
  published_json TEXT NOT NULL,
  published_version INTEGER NOT NULL,
  updated_at BIGINT NOT NULL,
  updated_by TEXT
);

CREATE TABLE ui_versions (
  surface TEXT NOT NULL,
  version INTEGER NOT NULL,
  json TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at BIGINT NOT NULL,
  created_by TEXT NOT NULL,
  PRIMARY KEY (surface, version)
);

CREATE TABLE player_settings (
  account_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  surface TEXT NOT NULL,
  json TEXT NOT NULL,
  updated_at BIGINT NOT NULL,
  PRIMARY KEY (account_id, surface)
);

CREATE TABLE server_config (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE server_status (
  server_id TEXT PRIMARY KEY,
  data_json TEXT NOT NULL,
  updated_at BIGINT NOT NULL
);

CREATE TABLE events (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_events_created ON events(created_at);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_name TEXT NOT NULL,
  action TEXT NOT NULL,
  target TEXT NOT NULL DEFAULT '',
  details_json TEXT NOT NULL DEFAULT '{}',
  ip TEXT,
  created_at BIGINT NOT NULL
);
CREATE INDEX idx_audit_created ON audit_log(created_at);

CREATE TABLE announcements (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  created_at BIGINT NOT NULL,
  created_by TEXT NOT NULL
);
