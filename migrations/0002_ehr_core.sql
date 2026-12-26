-- EHR core (Cloudflare D1 / SQLite)
-- Clinical tables are separate from the consumer `users` tables on purpose:
-- staff access, retention and audit rules are different.

CREATE TABLE ehr_facilities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  license_no TEXT,
  country TEXT NOT NULL,            -- ISO 3166-1 alpha-2
  hie TEXT CHECK (hie IN ('nabidh')), -- NULL = no health information exchange
  created_at TEXT NOT NULL
);

CREATE TABLE ehr_staff (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin','physician','nurse','reception','auditor')),
  license_no TEXT,
  password_hash TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  token_version INTEGER NOT NULL DEFAULT 1,
  failed_logins INTEGER NOT NULL DEFAULT 0,
  locked_until TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE ehr_patients (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  mrn TEXT NOT NULL,
  given_name TEXT NOT NULL,
  middle_name TEXT,
  family_name TEXT NOT NULL,
  birth_date TEXT NOT NULL,
  sex TEXT NOT NULL CHECK (sex IN ('male','female','other','unknown')),
  nationality TEXT,
  phone TEXT,
  email TEXT,
  address TEXT,
  language TEXT NOT NULL DEFAULT 'en',
  emergency_name TEXT,
  emergency_phone TEXT,
  allergy_status TEXT NOT NULL DEFAULT 'unknown' CHECK (allergy_status IN ('unknown','none_known','recorded')),
  restricted INTEGER NOT NULL DEFAULT 0,
  hie_opt_out INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (facility_id, mrn)
);
CREATE INDEX idx_ehr_patients_name ON ehr_patients(facility_id, family_name, given_name);
CREATE INDEX idx_ehr_patients_dob ON ehr_patients(facility_id, birth_date);

CREATE TABLE ehr_identifiers (
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  type TEXT NOT NULL CHECK (type IN ('emirates_id','passport','egypt_national_id','de_insurance_no')),
  value TEXT NOT NULL,
  PRIMARY KEY (facility_id, type, value)
);
CREATE INDEX idx_ehr_identifiers_patient ON ehr_identifiers(patient_id);

CREATE TABLE ehr_care_team (
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  staff_id TEXT NOT NULL REFERENCES ehr_staff(id),
  PRIMARY KEY (patient_id, staff_id)
);

CREATE TABLE ehr_break_glass (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  staff_id TEXT NOT NULL REFERENCES ehr_staff(id),
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_break_glass ON ehr_break_glass(patient_id, staff_id, expires_at);

CREATE TABLE ehr_encounters (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  clinician_id TEXT NOT NULL REFERENCES ehr_staff(id),
  type TEXT NOT NULL CHECK (type IN ('outpatient','telehealth','inpatient','procedure','follow_up')),
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','finished')),
  started_at TEXT NOT NULL,
  ended_at TEXT
);
CREATE INDEX idx_ehr_encounters_patient ON ehr_encounters(patient_id, started_at);
CREATE INDEX idx_ehr_encounters_clinician ON ehr_encounters(clinician_id, status);

CREATE TABLE ehr_consents (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  type TEXT NOT NULL CHECK (type IN ('treatment','telehealth','procedure','photography','recording','cross_border_sharing','marketing')),
  status TEXT NOT NULL CHECK (status IN ('granted','withdrawn')),
  method TEXT NOT NULL CHECK (method IN ('written','electronic','verbal')),
  detail TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_consents_patient ON ehr_consents(patient_id, recorded_at);

CREATE TABLE ehr_allergies (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  substance TEXT NOT NULL,
  reaction TEXT,
  severity TEXT NOT NULL CHECK (severity IN ('mild','moderate','severe','unknown')),
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_allergies_patient ON ehr_allergies(patient_id);

CREATE TABLE ehr_problems (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  icd10 TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','resolved')),
  onset_date TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_problems_patient ON ehr_problems(patient_id);

CREATE TABLE ehr_orders (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  category TEXT NOT NULL CHECK (category IN ('lab','imaging','procedure','referral')),
  code TEXT,
  description TEXT NOT NULL,
  indication TEXT,
  priority TEXT NOT NULL DEFAULT 'routine' CHECK (priority IN ('routine','urgent','stat')),
  status TEXT NOT NULL DEFAULT 'ordered' CHECK (status IN ('ordered','resulted','reviewed')),
  report TEXT,
  has_critical INTEGER NOT NULL DEFAULT 0,
  ordered_by TEXT NOT NULL REFERENCES ehr_staff(id),
  ordered_at TEXT NOT NULL,
  resulted_at TEXT,
  reviewed_by TEXT REFERENCES ehr_staff(id),
  reviewed_at TEXT
);
CREATE INDEX idx_ehr_orders_patient ON ehr_orders(patient_id, ordered_at);
CREATE INDEX idx_ehr_orders_inbox ON ehr_orders(ordered_by, status);

CREATE TABLE ehr_observations (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  order_id TEXT REFERENCES ehr_orders(id),
  category TEXT NOT NULL CHECK (category IN ('vital','lab')),
  code TEXT NOT NULL,               -- LOINC, or local:* where no LOINC code is used
  label TEXT NOT NULL,
  value TEXT NOT NULL,
  unit TEXT,
  ref_range TEXT,
  flag TEXT CHECK (flag IN ('low','high','critical','abnormal')),
  set_id TEXT NOT NULL,             -- groups one round of vitals / one result
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_observations_patient ON ehr_observations(patient_id, category, recorded_at);

CREATE TABLE ehr_notes (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  parent_id TEXT REFERENCES ehr_notes(id), -- set for addenda
  type TEXT NOT NULL CHECK (type IN ('consultation','progress','operative','nursing','discharge','psychotherapy','addendum')),
  body TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','signed')),
  version INTEGER NOT NULL DEFAULT 1,
  author_id TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  signed_at TEXT,
  content_hash TEXT
);
CREATE INDEX idx_ehr_notes_patient ON ehr_notes(patient_id, created_at);
CREATE INDEX idx_ehr_notes_author ON ehr_notes(author_id, status);

CREATE TABLE ehr_prescriptions (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  drug_name TEXT NOT NULL,
  drug_key TEXT,                    -- id in the interaction database, NULL = not covered
  drug_code TEXT,                   -- national drug code, e.g. DDC
  dose TEXT NOT NULL,
  route TEXT NOT NULL,
  frequency TEXT NOT NULL,
  duration_days INTEGER,
  instructions TEXT,
  controlled INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active','stopped')),
  alerts TEXT NOT NULL DEFAULT '[]',
  override_reason TEXT,
  prescriber_id TEXT NOT NULL REFERENCES ehr_staff(id),
  prescribed_at TEXT NOT NULL,
  stopped_at TEXT,
  stop_reason TEXT
);
CREATE INDEX idx_ehr_prescriptions_patient ON ehr_prescriptions(patient_id, status);

CREATE TABLE ehr_devices (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  kind TEXT NOT NULL CHECK (kind IN ('implant','injectable','stapler','mesh','other')),
  name TEXT NOT NULL,
  manufacturer TEXT NOT NULL,
  lot TEXT NOT NULL COLLATE NOCASE,
  serial TEXT,
  udi TEXT,
  body_site TEXT,
  used_on TEXT NOT NULL,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_devices_lot ON ehr_devices(lot);
CREATE INDEX idx_ehr_devices_patient ON ehr_devices(patient_id);

-- Messages are prepared here. Nothing in this release transmits them.
CREATE TABLE ehr_hie_messages (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  message_type TEXT NOT NULL,
  payload TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('ready','incomplete','held_opt_out')),
  issues TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_hie_messages ON ehr_hie_messages(facility_id, created_at);

CREATE TABLE ehr_audit (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  facility_id TEXT NOT NULL,
  at TEXT NOT NULL,
  staff_id TEXT,
  staff_role TEXT,
  action TEXT NOT NULL,
  resource TEXT NOT NULL,
  resource_id TEXT,
  patient_id TEXT,
  break_glass INTEGER NOT NULL DEFAULT 0,
  sensitive INTEGER NOT NULL DEFAULT 0,
  ip TEXT,
  request_id TEXT,
  detail TEXT,
  prev_hash TEXT NOT NULL,
  hash TEXT NOT NULL,
  UNIQUE (facility_id, prev_hash)   -- one successor per entry: the chain cannot fork
);
CREATE INDEX idx_ehr_audit_patient ON ehr_audit(patient_id, seq);

CREATE TRIGGER ehr_audit_no_update BEFORE UPDATE ON ehr_audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER ehr_audit_no_delete BEFORE DELETE ON ehr_audit BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER ehr_notes_signed_locked BEFORE UPDATE ON ehr_notes WHEN OLD.status = 'signed' BEGIN SELECT RAISE(ABORT, 'signed notes are locked'); END;
CREATE TRIGGER ehr_notes_no_delete BEFORE DELETE ON ehr_notes BEGIN SELECT RAISE(ABORT, 'notes cannot be deleted'); END;
