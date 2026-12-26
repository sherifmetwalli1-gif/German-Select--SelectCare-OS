-- Practice calendar, video consultations without a patient account, questionnaires, text modules, letters.
-- "sealed" and "blind" as in 0004.

-- What patients can book. Duration and price belong to the type, not to the slot.
CREATE TABLE visit_types (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  name_de TEXT NOT NULL,
  name_en TEXT NOT NULL,
  minutes INTEGER NOT NULL CHECK (minutes BETWEEN 5 AND 480),
  mode TEXT NOT NULL CHECK (mode IN ('onsite','telemedicine')),
  price INTEGER, -- whole euros; NULL = no price shown
  online INTEGER NOT NULL DEFAULT 1, -- 0 = staff only
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_visit_types ON visit_types(facility_id, active);

-- A doctor without hours has no online times.
CREATE TABLE doctor_hours (
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  doctor_id TEXT NOT NULL,
  weekday INTEGER NOT NULL CHECK (weekday BETWEEN 1 AND 7), -- 1 = Monday
  from_time TEXT NOT NULL,
  to_time TEXT NOT NULL,
  CHECK (from_time < to_time)
);
CREATE INDEX idx_doctor_hours ON doctor_hours(doctor_id, weekday);

CREATE TABLE doctor_absences (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  doctor_id TEXT NOT NULL,
  from_date TEXT NOT NULL,
  to_date TEXT NOT NULL,
  created_at TEXT NOT NULL,
  CHECK (from_date <= to_date)
);
CREATE INDEX idx_doctor_absences ON doctor_absences(doctor_id, to_date);

ALTER TABLE ehr_staff ADD COLUMN doctor_id TEXT; -- the public profile this person works under
CREATE UNIQUE INDEX idx_ehr_staff_doctor ON ehr_staff(facility_id, doctor_id) WHERE doctor_id IS NOT NULL;

-- Bookings: real duration, arrival states, link to the record, questionnaire.
CREATE TABLE bookings_new (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  account_id TEXT REFERENCES patient_accounts(id), -- NULL = booked without an account
  patient_id TEXT REFERENCES ehr_patients(id), -- set by staff
  code_hash TEXT NOT NULL, -- blind; the code lets a guest see and cancel this one booking
  doctor_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  visit_type_id TEXT REFERENCES visit_types(id),
  visit_name TEXT NOT NULL,
  date TEXT NOT NULL, -- date and times are local to the clinic
  time TEXT NOT NULL,
  end_time TEXT NOT NULL,
  consultation_type TEXT NOT NULL CHECK (consultation_type IN ('onsite','telemedicine')),
  price INTEGER,
  currency TEXT NOT NULL,
  affiliate_code TEXT,
  details TEXT NOT NULL, -- sealed JSON: name, email, phone, notes, symptoms
  questionnaire TEXT, -- sealed JSON
  questionnaire_at TEXT,
  status TEXT NOT NULL DEFAULT 'requested' CHECK (status IN ('requested','confirmed','arrived','done','no_show','cancelled')),
  created_by TEXT REFERENCES ehr_staff(id), -- NULL = booked online
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK (time < end_time)
);
INSERT INTO bookings_new (id, facility_id, account_id, code_hash, doctor_id, doctor_name, visit_name, date, time, end_time, consultation_type, price, currency, affiliate_code, details, status, ip_hash, created_at, updated_at)
  SELECT id, facility_id, account_id, code_hash, doctor_id, doctor_name, CASE consultation_type WHEN 'onsite' THEN 'Sprechstunde' ELSE 'Videosprechstunde' END, date, time, strftime('%H:%M', '2000-01-01 ' || time, '+30 minutes'), consultation_type, price, currency, affiliate_code, details, status, ip_hash, created_at, updated_at FROM bookings;
DROP TABLE bookings;
ALTER TABLE bookings_new RENAME TO bookings;
-- Two people can never hold the same start; overlaps are refused when writing (src/platform/schedule.ts).
CREATE UNIQUE INDEX idx_bookings_slot ON bookings(doctor_id, date, time) WHERE status <> 'cancelled';
CREATE INDEX idx_bookings_facility ON bookings(facility_id, date, time);
CREATE INDEX idx_bookings_account ON bookings(account_id, date);
CREATE INDEX idx_bookings_patient ON bookings(patient_id, date);
CREATE INDEX idx_bookings_ip ON bookings(ip_hash, created_at);

CREATE TABLE waitlist (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  account_id TEXT REFERENCES patient_accounts(id),
  doctor_id TEXT NOT NULL,
  doctor_name TEXT NOT NULL,
  visit_type_id TEXT NOT NULL REFERENCES visit_types(id),
  details TEXT NOT NULL, -- sealed JSON: name, email, phone, note
  ip_hash TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_waitlist ON waitlist(facility_id, doctor_id, created_at);
CREATE INDEX idx_waitlist_ip ON waitlist(ip_hash, created_at);

-- Video consultations run directly between the two browsers. The server only introduces them.
DROP TABLE connect_requests;
CREATE TABLE video_visits (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  booking_id TEXT REFERENCES bookings(id), -- NULL = came without an appointment
  doctor_id TEXT, -- NULL = any doctor on call
  token_hash TEXT NOT NULL, -- blind; the patient's browser holds the token, no account needed
  language TEXT NOT NULL,
  details TEXT NOT NULL, -- sealed JSON: name, phone, reason
  consent_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'waiting' CHECK (status IN ('waiting','accepted','completed','cancelled')),
  staff_id TEXT REFERENCES ehr_staff(id),
  ip_hash TEXT,
  requested_at TEXT NOT NULL,
  last_seen_at TEXT NOT NULL, -- the waiting page reports in; silent requests drop out of the queue
  accepted_at TEXT,
  ended_at TEXT
);
CREATE INDEX idx_video_queue ON video_visits(facility_id, status, requested_at);
CREATE INDEX idx_video_ip ON video_visits(ip_hash, requested_at);

-- Connection set-up messages. Deleted when the call ends.
CREATE TABLE video_signals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  visit_id TEXT NOT NULL REFERENCES video_visits(id) ON DELETE CASCADE,
  side TEXT NOT NULL CHECK (side IN ('staff','patient')),
  payload TEXT NOT NULL, -- sealed
  created_at TEXT NOT NULL
);
CREATE INDEX idx_video_signals ON video_signals(visit_id, id);

CREATE TABLE text_modules (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  shortcut TEXT NOT NULL,
  body TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_text_modules ON text_modules(facility_id, shortcut);

CREATE TABLE ehr_letters (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  recipient TEXT NOT NULL, -- sealed
  subject TEXT NOT NULL, -- sealed
  body TEXT NOT NULL, -- sealed
  author_id TEXT NOT NULL REFERENCES ehr_staff(id),
  signed_at TEXT NOT NULL,
  content_hash TEXT NOT NULL
);
CREATE INDEX idx_ehr_letters ON ehr_letters(patient_id, signed_at);
CREATE TRIGGER ehr_letters_locked BEFORE UPDATE ON ehr_letters BEGIN SELECT RAISE(ABORT, 'signed letters are locked'); END;
CREATE TRIGGER ehr_letters_no_delete BEFORE DELETE ON ehr_letters BEGIN SELECT RAISE(ABORT, 'letters cannot be deleted'); END;

-- Clinics that already exist get the same starting types as new ones.
INSERT INTO visit_types (id, facility_id, name_de, name_en, minutes, mode, created_at)
  SELECT lower(hex(randomblob(16))), f.id, t.de, t.en, t.minutes, t.mode, strftime('%Y-%m-%dT%H:%M:%fZ', 'now') FROM ehr_facilities f,
    (SELECT 'Erstgespräch' AS de, 'First consultation' AS en, 30 AS minutes, 'onsite' AS mode UNION ALL SELECT 'Kontrolltermin', 'Follow-up visit', 15, 'onsite' UNION ALL SELECT 'Videosprechstunde', 'Video consultation', 20, 'telemedicine') t;
