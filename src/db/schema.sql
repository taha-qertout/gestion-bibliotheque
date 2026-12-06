CREATE TABLE IF NOT EXISTS books (
  id               SERIAL PRIMARY KEY,
  title            TEXT        NOT NULL,
  author           TEXT        NOT NULL,
  isbn             TEXT        NOT NULL UNIQUE,
  year             INTEGER,
  copies_total     INTEGER     NOT NULL CHECK (copies_total >= 1),
  copies_available INTEGER     NOT NULL CHECK (copies_available >= 0),
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS members (
  id         SERIAL PRIMARY KEY,
  name       TEXT        NOT NULL,
  email      TEXT        NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS loans (
  id          SERIAL PRIMARY KEY,
  book_id     INTEGER     NOT NULL REFERENCES books(id),
  member_id   INTEGER     NOT NULL REFERENCES members(id),
  borrowed_at TIMESTAMPTZ NOT NULL,
  due_at      TIMESTAMPTZ NOT NULL,
  returned_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS loans_active_idx ON loans (member_id) WHERE returned_at IS NULL;
