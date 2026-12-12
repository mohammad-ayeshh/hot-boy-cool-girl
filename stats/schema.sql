-- Play stats (docs/GAME_DESIGN.md 13.9, docs/PLAY_STATS.md). Times are ms since 1970 (UTC).
-- Apply: npx wrangler@4 d1 execute hbcg-stats --remote --file=schema.sql   (or --local for the dev copy)

-- One row per page load (a "session"). pid = the anonymous player id made on the phone.
CREATE TABLE IF NOT EXISTS sessions (
  sid      TEXT PRIMARY KEY,
  pid      TEXT NOT NULL,
  first_t  INTEGER NOT NULL,
  last_t   INTEGER NOT NULL,
  app      TEXT NOT NULL,   -- web | app | test | site
  ver      TEXT,
  src      TEXT,            -- where they came from: room-link, website, utm:<source>, direct, referrer host
  country  TEXT,            -- two letters from Cloudflare; the IP address is never stored
  os       TEXT,
  osv      TEXT,
  model    TEXT,
  browser  TEXT,
  w        REAL,
  h        REAL,
  lang     TEXT
);
CREATE INDEX IF NOT EXISTS sessions_first ON sessions(first_t);
CREATE INDEX IF NOT EXISTS sessions_last ON sessions(last_t);
CREATE INDEX IF NOT EXISTS sessions_pid ON sessions(pid);

-- One row per event (the list is in docs/PLAY_STATS.md).
CREATE TABLE IF NOT EXISTS events (
  sid  TEXT NOT NULL,
  pid  TEXT NOT NULL,
  t    INTEGER NOT NULL,
  e    TEXT NOT NULL,
  lv   TEXT,
  a    REAL,
  b    REAL,
  c    REAL,
  s    TEXT
);
CREATE INDEX IF NOT EXISTS events_t ON events(t);
CREATE INDEX IF NOT EXISTS events_e_lv ON events(e, lv);
CREATE INDEX IF NOT EXISTS events_sid ON events(sid);

-- Best-time records (docs/GAME_DESIGN.md 13.10). One row per official level: the fastest pair.
-- Names are already filtered ('' = Anonymous); *_pid are the records ids made on the phones (not the stats ids).
CREATE TABLE IF NOT EXISTS records (
  lv        TEXT PRIMARY KEY,
  time      REAL NOT NULL,
  fire      TEXT,
  water     TEXT,
  fire_cc   TEXT,
  water_cc  TEXT,
  fire_pid  TEXT,
  water_pid TEXT,
  t         INTEGER NOT NULL
);

-- Each phone's claim of a run; a record needs both phones' claims. Deleted after a day.
CREATE TABLE IF NOT EXISTS claims (
  lv    TEXT NOT NULL,
  run   TEXT NOT NULL,
  pid   TEXT NOT NULL,
  elem  TEXT NOT NULL,
  name  TEXT,
  cc    TEXT,
  time  REAL NOT NULL,
  t     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS claims_run ON claims(lv, run);
CREATE INDEX IF NOT EXISTS claims_pid ON claims(pid, t);
