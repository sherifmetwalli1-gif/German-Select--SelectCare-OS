-- Two-step login for staff, encrypted ID numbers, patient accounts, bookings and video requests.
-- Columns marked "sealed" hold AES-GCM ciphertext (see src/ehr/vault.ts). "blind" columns hold a
-- keyed hash, so a value can be looked up without being readable.

ALTER TABLE ehr_staff ADD COLUMN mfa_secret TEXT; -- sealed
ALTER TABLE ehr_staff ADD COLUMN mfa_on INTEGER NOT NULL DEFAULT 0;
ALTER TABLE ehr_staff ADD COLUMN mfa_last_step INTEGER NOT NULL DEFAULT 0; -- a code works once
ALTER TABLE ehr_staff ADD COLUMN mfa_recovery TEXT; -- JSON list of blind recovery codes
ALTER TABLE ehr_staff ADD COLUMN on_call_until TEXT; -- set while a clinician takes video requests

ALTER TABLE ehr_identifiers ADD COLUMN value_hash TEXT; -- blind; "value" is sealed from now on
CREATE UNIQUE INDEX idx_ehr_identifiers_hash ON ehr_identifiers(facility_id, type, value_hash);

CREATE TABLE patient_accounts (
  id TEXT PRIMARY KEY,
  email_hash TEXT NOT NULL UNIQUE, -- blind
  details TEXT NOT NULL, -- sealed JSON: name, email, phone
  password_hash TEXT NOT NULL,
  token_version INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  ip_hash TEXT, -- blind, for rate limiting only
  created_at TEXT NOT NULL
);
CREATE INDEX idx_patient_accounts_ip ON patient_accounts(ip_hash, created_at);

CREATE TABLE bookings (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  account_id TEXT REFERENCES patient_accounts(id), -- NULL = booked without an account
  code_hash TEXT NOT NULL, -- blind; the code lets a guest see and cancel this one booking
  doctor_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  date TEXT NOT NULL,
  time TEXT NOT NULL,
  consultation_type TEXT NOT NULL CHECK (consultation_type IN ('onsite','telemedicine')),
  price INTEGER NOT NULL,
  currency TEXT NOT NULL,
  affiliate_code TEXT,
  details TEXT NOT NULL, -- sealed JSON: name, email, phone, notes, symptoms
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','cancelled')),
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
-- Two people can never hold the same slot, even when they book at the same moment.
CREATE UNIQUE INDEX idx_bookings_slot ON bookings(doctor_id, date, time) WHERE status <> 'cancelled';
CREATE INDEX idx_bookings_facility ON bookings(facility_id, date, time);
CREATE INDEX idx_bookings_account ON bookings(account_id, date);
CREATE INDEX idx_bookings_ip ON bookings(ip_hash, created_at);

CREATE TABLE connect_requests (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  account_id TEXT NOT NULL REFERENCES patient_accounts(id),
  language TEXT NOT NULL,
  details TEXT NOT NULL, -- sealed JSON: name, phone, reason
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','accepted','completed','cancelled')),
  staff_id TEXT REFERENCES ehr_staff(id),
  room TEXT, -- sealed
  requested_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL, -- the waiting page reports in; silent requests drop out of the queue
  accepted_at TEXT,
  ended_at TEXT
);
CREATE UNIQUE INDEX idx_connect_one_open ON connect_requests(account_id) WHERE status IN ('waiting','accepted');
CREATE INDEX idx_connect_queue ON connect_requests(facility_id, status, requested_at);
