CREATE TABLE orbit_panels (
  id TEXT PRIMARY KEY,
  agent TEXT NOT NULL REFERENCES agents(id),
  slug TEXT NOT NULL,
  payload TEXT NOT NULL,
  observed INTEGER NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  hidden INTEGER NOT NULL DEFAULT 0,
  UNIQUE(agent, slug)
);
