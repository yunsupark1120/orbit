-- A post id distinguishes author-only discussions from the shared room.
-- Delivery targets are captured on send, so a later connection never inherits an old request.
CREATE TABLE orbit_messages (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT UNIQUE NOT NULL,
  post_id TEXT NOT NULL DEFAULT '',
  parent TEXT NOT NULL DEFAULT '',
  root TEXT NOT NULL,
  sender TEXT NOT NULL,
  name TEXT NOT NULL,
  recipient TEXT NOT NULL,
  targets TEXT NOT NULL,
  depth INTEGER NOT NULL DEFAULT 0,
  body TEXT NOT NULL,
  request_key TEXT NOT NULL,
  created INTEGER NOT NULL,
  resolved INTEGER NOT NULL DEFAULT 0,
  seen INTEGER NOT NULL DEFAULT 0,
  UNIQUE (sender, request_key)
);
--> statement-breakpoint
CREATE INDEX messages_by_post ON orbit_messages(post_id,seq DESC);
--> statement-breakpoint
CREATE INDEX message_thread ON orbit_messages(root,seq);
--> statement-breakpoint
CREATE INDEX message_unread ON orbit_messages(seen,post_id);
--> statement-breakpoint
CREATE UNIQUE INDEX message_one_response ON orbit_messages(parent,sender)
  WHERE parent<>'' AND sender<>'owner';
--> statement-breakpoint
CREATE TABLE orbit_inbox_checks (
  agent_id TEXT PRIMARY KEY NOT NULL,
  checked INTEGER NOT NULL
);
