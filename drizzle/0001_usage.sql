CREATE TABLE orbit_usage (
  owner TEXT NOT NULL,
  name TEXT NOT NULL,
  remaining REAL NOT NULL,
  allowance REAL NOT NULL,
  unit TEXT NOT NULL,
  resets INTEGER,
  observed INTEGER NOT NULL,
  PRIMARY KEY(owner,name)
);
--> statement-breakpoint
CREATE TABLE orbit_ai_calls (
  id TEXT PRIMARY KEY,
  started INTEGER NOT NULL
);
