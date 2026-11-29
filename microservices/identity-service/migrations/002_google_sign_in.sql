-- Google sign-in: accounts created through Google have no password, and every linked account
-- remembers its Google subject id (stable across email changes).
ALTER TABLE users ALTER COLUMN password_hash DROP NOT NULL;
ALTER TABLE users ADD COLUMN google_sub varchar(255);
CREATE UNIQUE INDEX uq_users_google_sub ON users (google_sub) WHERE google_sub IS NOT NULL;
