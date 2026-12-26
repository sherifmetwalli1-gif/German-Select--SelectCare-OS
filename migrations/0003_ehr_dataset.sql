-- Clinical record, second step: the rest of the exchange data set, corrections
-- without deletion, VIP flag and review of emergency access.

ALTER TABLE ehr_patients ADD COLUMN vip INTEGER NOT NULL DEFAULT 0;

ALTER TABLE ehr_break_glass ADD COLUMN reviewed_by TEXT REFERENCES ehr_staff(id);
ALTER TABLE ehr_break_glass ADD COLUMN reviewed_at TEXT;
ALTER TABLE ehr_break_glass ADD COLUMN review_outcome TEXT CHECK (review_outcome IN ('justified','not_justified'));
ALTER TABLE ehr_break_glass ADD COLUMN review_note TEXT;

-- Wrong entries are withdrawn with a reason. They stay in the database.
ALTER TABLE ehr_allergies ADD COLUMN withdrawn_at TEXT;
ALTER TABLE ehr_allergies ADD COLUMN withdrawn_by TEXT REFERENCES ehr_staff(id);
ALTER TABLE ehr_allergies ADD COLUMN withdrawn_reason TEXT;
ALTER TABLE ehr_problems ADD COLUMN withdrawn_at TEXT;
ALTER TABLE ehr_problems ADD COLUMN withdrawn_by TEXT REFERENCES ehr_staff(id);
ALTER TABLE ehr_problems ADD COLUMN withdrawn_reason TEXT;

CREATE TABLE ehr_history (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  kind TEXT NOT NULL CHECK (kind IN ('family','social')),
  topic TEXT NOT NULL,              -- family: relative; social: tobacco, alcohol, ...
  detail TEXT NOT NULL,
  icd10 TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_history_patient ON ehr_history(patient_id);

CREATE TABLE ehr_immunizations (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  vaccine TEXT NOT NULL,
  cvx TEXT,
  status TEXT NOT NULL CHECK (status IN ('given','refused')),
  occurred_on TEXT NOT NULL,
  given_here INTEGER NOT NULL DEFAULT 0,   -- 0: reported by the patient or a document
  lot TEXT,
  manufacturer TEXT,
  body_site TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_immunizations_patient ON ehr_immunizations(patient_id);

CREATE TABLE ehr_procedures (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  encounter_id TEXT REFERENCES ehr_encounters(id),
  code_system TEXT NOT NULL CHECK (code_system IN ('cpt','cdt','ops','none')),
  code TEXT,
  description TEXT NOT NULL,
  performed_on TEXT NOT NULL,
  performer TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_procedures_patient ON ehr_procedures(patient_id);

CREATE TABLE ehr_coverages (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  payer TEXT NOT NULL,
  payer_code TEXT,
  member_no TEXT,
  plan TEXT,
  valid_from TEXT,
  valid_to TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_coverages_patient ON ehr_coverages(patient_id);
