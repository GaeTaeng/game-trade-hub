CREATE TABLE IF NOT EXISTS users (
 id uuid PRIMARY KEY, handle varchar(24) UNIQUE NOT NULL, nickname varchar(30) NOT NULL,
 bio varchar(400) NOT NULL DEFAULT '', password_hash text NOT NULL, recovery_hash text NOT NULL,
 role text NOT NULL DEFAULT 'member' CHECK(role IN ('member','admin')), suspended_at timestamptz,
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS sessions (
 token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS sessions_user ON sessions(user_id);
CREATE TABLE IF NOT EXISTS games (
 slug text PRIMARY KEY, name text NOT NULL, currency text NOT NULL, unit int NOT NULL DEFAULT 1000, active boolean NOT NULL DEFAULT true
);
CREATE TABLE IF NOT EXISTS servers (
 id serial PRIMARY KEY, game_id text NOT NULL REFERENCES games(slug), name text NOT NULL,
 active boolean NOT NULL DEFAULT true, UNIQUE(game_id,name)
);
CREATE TABLE IF NOT EXISTS listings (
 id uuid PRIMARY KEY, owner_id uuid NOT NULL REFERENCES users(id), game_id text NOT NULL REFERENCES games(slug),
 server_id int NOT NULL REFERENCES servers(id), kind text NOT NULL CHECK(kind IN('sell','buy')),
 title varchar(70) NOT NULL, description varchar(1500) NOT NULL DEFAULT '',
 quantity bigint NOT NULL CHECK(quantity>=0 AND quantity<=1000000000),
 total_price bigint NOT NULL CHECK(total_price>=0 AND total_price<=1000000000),
 divisible boolean NOT NULL DEFAULT false, contact_url text NOT NULL,
 status text NOT NULL DEFAULT 'active' CHECK(status IN('active','closed','hidden')),
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 expires_at timestamptz NOT NULL DEFAULT now()+interval '72 hours'
);
CREATE INDEX IF NOT EXISTS listings_search ON listings(game_id,server_id,kind,status,updated_at DESC);
CREATE INDEX IF NOT EXISTS listings_owner ON listings(owner_id);
-- Enforced by storage, not only by a browser button or a SELECT-before-INSERT check.
CREATE UNIQUE INDEX IF NOT EXISTS listings_one_active_per_server ON listings(owner_id,game_id,server_id) WHERE status='active';
CREATE TABLE IF NOT EXISTS trades (
 id uuid PRIMARY KEY, listing_id uuid NOT NULL REFERENCES listings(id), requester_id uuid NOT NULL REFERENCES users(id),
 owner_id uuid NOT NULL REFERENCES users(id), quantity bigint NOT NULL CHECK(quantity>0), price bigint NOT NULL CHECK(price>0),
 status text NOT NULL DEFAULT 'requested' CHECK(status IN('requested','accepted','completed','cancelled','disputed','void')),
 owner_confirmed boolean NOT NULL DEFAULT false, requester_confirmed boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK(requester_id<>owner_id)
);
CREATE UNIQUE INDEX IF NOT EXISTS trades_pending_unique ON trades(listing_id,requester_id) WHERE status IN('requested','accepted');
CREATE TABLE IF NOT EXISTS favorites (
 user_id uuid REFERENCES users(id), listing_id uuid REFERENCES listings(id), PRIMARY KEY(user_id,listing_id)
);
CREATE TABLE IF NOT EXISTS reports (
 id uuid PRIMARY KEY, reporter_id uuid NOT NULL REFERENCES users(id), listing_id uuid REFERENCES listings(id),
 trade_id uuid REFERENCES trades(id), reason varchar(40) NOT NULL, detail varchar(1000) NOT NULL,
 status text NOT NULL DEFAULT 'open' CHECK(status IN('open','resolved','dismissed')),
 resolution varchar(1000), resolved_by uuid REFERENCES users(id), created_at timestamptz NOT NULL DEFAULT now(), resolved_at timestamptz,
 CHECK ((listing_id IS NULL)<>(trade_id IS NULL))
);
CREATE TABLE IF NOT EXISTS audit_logs (
 id uuid PRIMARY KEY, actor_id uuid REFERENCES users(id), action text NOT NULL, target_id text NOT NULL,
 detail text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS events (
 event_type text NOT NULL, listing_id text NOT NULL DEFAULT '', day date NOT NULL DEFAULT current_date,
 count bigint NOT NULL DEFAULT 0, PRIMARY KEY(event_type,listing_id,day)
);
CREATE TABLE IF NOT EXISTS rate_limits (
 key text PRIMARY KEY, count int NOT NULL DEFAULT 1, expires_at timestamptz NOT NULL
);
INSERT INTO games(slug,name,currency,unit) VALUES ('dokkaebi','도깨비의 세계','금전',1000) ON CONFLICT DO NOTHING;
-- Individual server names from the supplied chat export; no unverified server-group mappings.
INSERT INTO servers(game_id,name)
SELECT 'dokkaebi',n||i FROM unnest(ARRAY['해월','무이','백운','유희','해일','괴량','묘롱','몽련','복분','소운','아산','홍미희','공월아','강이태','비영']) n CROSS JOIN generate_series(1,3) i
ON CONFLICT DO NOTHING;

-- 2026-12-02 new servers. Keep existing database IDs unchanged.
INSERT INTO servers(game_id,name) SELECT 'dokkaebi','이세'||i FROM generate_series(1,3) i ON CONFLICT DO NOTHING;
