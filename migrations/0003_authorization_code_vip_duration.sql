ALTER TABLE registration_invites
ADD COLUMN duration_days INTEGER NOT NULL DEFAULT 30 CHECK (duration_days BETWEEN 1 AND 3650);
