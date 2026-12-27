-- Emails to patients, password reset and email confirmation. "sealed" and "blind" as in 0004.

ALTER TABLE bookings ADD COLUMN language TEXT; -- de, en or ar, chosen by the patient; NULL = German
ALTER TABLE bookings ADD COLUMN reminder INTEGER NOT NULL DEFAULT 0; -- 1 = the patient agreed to reminders by email
ALTER TABLE patient_accounts ADD COLUMN email_confirmed_at TEXT; -- information only, never needed to sign in

-- One row per message and booking. Address and content are wiped as soon as the message is sent or given up.
CREATE TABLE mail_outbox (
  id TEXT PRIMARY KEY, -- also the Idempotency-Key, so a repeated attempt is not a second email
  dedupe TEXT NOT NULL UNIQUE, -- names the event; the same event is never queued twice
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  booking_id TEXT REFERENCES bookings(id) ON DELETE CASCADE,
  account_id TEXT REFERENCES patient_accounts(id) ON DELETE CASCADE,
  with_id TEXT, -- a series goes out as one email: its other bookings point to the row that is sent
  kind TEXT NOT NULL,
  state TEXT, -- date, time and status the message speaks about; outdated messages are not sent
  recipient TEXT, -- sealed
  content TEXT, -- sealed JSON
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','sending','sent','failed','skipped')),
  attempts INTEGER NOT NULL DEFAULT 0,
  next_at TEXT NOT NULL, -- while sending: when another worker may take over
  expires_at TEXT NOT NULL,
  reason TEXT, -- a fixed word, never the provider's answer
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX idx_mail_due ON mail_outbox(status, next_at);
CREATE INDEX idx_mail_booking ON mail_outbox(booking_id, created_at);
CREATE INDEX idx_mail_account ON mail_outbox(account_id);
CREATE INDEX idx_mail_with ON mail_outbox(with_id);
CREATE INDEX idx_mail_age ON mail_outbox(created_at);

-- Single-use secrets: reset = link by email, code = given out by the clinic, confirm = email confirmation.
CREATE TABLE account_tokens (
  id TEXT PRIMARY KEY,
  purpose TEXT NOT NULL CHECK (purpose IN ('reset','code','confirm')),
  account_id TEXT REFERENCES patient_accounts(id) ON DELETE CASCADE, -- NULL = request for an unknown email, kept for rate limiting
  token_hash TEXT UNIQUE, -- blind
  email_hash TEXT, -- blind, for rate limiting only
  ip_hash TEXT, -- blind, for rate limiting only
  attempts INTEGER NOT NULL DEFAULT 0,
  created_by TEXT REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  used_at TEXT
);
CREATE INDEX idx_account_tokens_account ON account_tokens(account_id, purpose);
CREATE INDEX idx_account_tokens_email ON account_tokens(email_hash, created_at);
CREATE INDEX idx_account_tokens_ip ON account_tokens(ip_hash, created_at);
