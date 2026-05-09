-- Street Reign Database Schema
-- Run: psql -U postgres -d streetreign -f 001_initial.sql

CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";

CREATE TABLE IF NOT EXISTS users (
    id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    username      VARCHAR(20)  NOT NULL UNIQUE,
    email         VARCHAR(255) NOT NULL UNIQUE,
    password_hash VARCHAR(72)  NOT NULL,
    created_at    TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    last_login    TIMESTAMPTZ,
    is_banned     BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_users_username ON users USING gin(username gin_trgm_ops);

CREATE TABLE IF NOT EXISTS player_stats (
    id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id          UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE UNIQUE,
    cash             BIGINT   NOT NULL DEFAULT 500,
    kills            INT      NOT NULL DEFAULT 0,
    deaths           INT      NOT NULL DEFAULT 0,
    vehicles_stolen  INT      NOT NULL DEFAULT 0,
    playtime_seconds BIGINT   NOT NULL DEFAULT 0,
    highest_wanted   SMALLINT NOT NULL DEFAULT 0,
    created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_ps_kills    ON player_stats(kills    DESC);
CREATE INDEX idx_ps_cash     ON player_stats(cash     DESC);
CREATE INDEX idx_ps_playtime ON player_stats(playtime_seconds DESC);

CREATE TABLE IF NOT EXISTS game_sessions (
    id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
    user_id     UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    started_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    ended_at    TIMESTAMPTZ,
    kills       INT NOT NULL DEFAULT 0,
    deaths      INT NOT NULL DEFAULT 0,
    cash_earned BIGINT NOT NULL DEFAULT 0
);
CREATE INDEX idx_sess_user ON game_sessions(user_id);

CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$ BEGIN NEW.updated_at=NOW(); RETURN NEW; END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_ps_updated BEFORE UPDATE ON player_stats
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
