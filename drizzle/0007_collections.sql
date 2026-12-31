-- Organization is owner-only. Existing saved flags and post versions stay intact.
ALTER TABLE posts ADD COLUMN saved_at INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE posts ADD COLUMN saved_groups TEXT NOT NULL DEFAULT '[]';
--> statement-breakpoint
CREATE TABLE orbit_collections (
 id TEXT PRIMARY KEY NOT NULL,
 title TEXT NOT NULL,
 normalized TEXT NOT NULL UNIQUE,
 created INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX saved_posts ON posts(saved_at DESC) WHERE saved=1;
