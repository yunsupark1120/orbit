-- An unfinished transfer is never a playable media record. Keep it visible for manual cleanup.
ALTER TABLE orbit_streams ADD COLUMN touched INTEGER NOT NULL DEFAULT 0;
ALTER TABLE orbit_streams ADD COLUMN received INTEGER NOT NULL DEFAULT 0;
UPDATE orbit_streams SET touched=created, received=min(size,max(next,0)*8388608) WHERE ready=0;
