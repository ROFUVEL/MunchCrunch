-- Apply once to an existing database; new databases use database.sql.
ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(254);
