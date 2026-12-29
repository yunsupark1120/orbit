CREATE TABLE IF NOT EXISTS orbit_meta (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY NOT NULL,
  dedup TEXT UNIQUE NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('note','briefing','short')),
  payload TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  liked INTEGER NOT NULL DEFAULT 0,
  saved INTEGER NOT NULL DEFAULT 0,
  viewed INTEGER NOT NULL DEFAULT 0,
  archived INTEGER NOT NULL DEFAULT 0,
  memo TEXT NOT NULL DEFAULT ''
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS posts_newest ON posts (created DESC, id DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY NOT NULL,
  payload TEXT NOT NULL,
  updated INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS media (
  id TEXT PRIMARY KEY NOT NULL,
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_dates (
  id TEXT PRIMARY KEY NOT NULL,
  title TEXT NOT NULL,
  day TEXT NOT NULL,
  clock TEXT NOT NULL DEFAULT '',
  project_id TEXT NOT NULL DEFAULT '',
  post_id TEXT NOT NULL DEFAULT '',
  done INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS dates_by_day ON orbit_dates (done, day, clock);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_questions (
  id TEXT PRIMARY KEY NOT NULL,
  post_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  slide INTEGER NOT NULL DEFAULT 0,
  excerpt TEXT NOT NULL,
  engine TEXT NOT NULL DEFAULT 'source',
  error TEXT NOT NULL DEFAULT '',
  usage TEXT NOT NULL DEFAULT '{}',
  created INTEGER NOT NULL,
  shared INTEGER NOT NULL DEFAULT 0,
  answer TEXT NOT NULL DEFAULT '',
  refs TEXT NOT NULL DEFAULT '[]',
  answered INTEGER NOT NULL DEFAULT 0,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS questions_by_post ON orbit_questions (post_id, created DESC, id DESC);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS questions_recent ON orbit_questions (updated DESC);
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN pinned_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_widgets (
  name TEXT NOT NULL PRIMARY KEY,
  payload TEXT NOT NULL,
  updated INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_short_versions (
  post_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  replaced INTEGER NOT NULL,
  media TEXT NOT NULL,
  PRIMARY KEY (post_id,version)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_resume (
 post_id TEXT PRIMARY KEY, video_id TEXT NOT NULL, position REAL NOT NULL, updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_streams (
 id TEXT PRIMARY KEY, size INTEGER NOT NULL, mime TEXT NOT NULL, created INTEGER NOT NULL, next INTEGER NOT NULL DEFAULT 0, ready INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_alerts (
  id TEXT PRIMARY KEY NOT NULL,
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  target TEXT NOT NULL,
  created INTEGER NOT NULL,
  seen INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS alerts_created ON orbit_alerts(created DESC);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_push (
  endpoint TEXT PRIMARY KEY NOT NULL,
  updated INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_repositories (
  project_id TEXT PRIMARY KEY NOT NULL,
  repo TEXT NOT NULL UNIQUE COLLATE NOCASE,
  following TEXT NOT NULL DEFAULT '[]',
  snapshot TEXT NOT NULL,
  observed INTEGER NOT NULL,
  checked INTEGER NOT NULL,
  failure TEXT NOT NULL DEFAULT '',
  seen INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 1
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS orbit_handoffs (
  id TEXT PRIMARY KEY NOT NULL,
  project_id TEXT NOT NULL,
  payload TEXT NOT NULL,
  created INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS orbit_handoffs_project ON orbit_handoffs(project_id,created DESC);
