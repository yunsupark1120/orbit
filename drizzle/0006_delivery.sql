-- A conversation may predate this table. Never infer a fetch from a last check.
CREATE TABLE orbit_delivery (
  message_id TEXT NOT NULL,
  agent_id TEXT NOT NULL,
  fetched INTEGER NOT NULL,
  PRIMARY KEY(message_id,agent_id)
);
