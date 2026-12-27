-- First and reset passwords have to be changed, patients see shared documents and send their own. "sealed", "blind" as in 0004.

ALTER TABLE ehr_staff ADD COLUMN must_change_password INTEGER NOT NULL DEFAULT 0;

-- File number in the system the clinic used before.
ALTER TABLE ehr_patients ADD COLUMN previous_no TEXT;
CREATE UNIQUE INDEX idx_ehr_patients_previous ON ehr_patients(facility_id, previous_no) WHERE previous_no IS NOT NULL;

-- Patients can add files: no staff member uploaded them, and somebody has to look at them. SQLite can only change this by copying the table.
CREATE TABLE ehr_files_new (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  category TEXT NOT NULL CHECK (category IN ('report','lab','imaging','photo','consent','identity','other')),
  title TEXT NOT NULL, -- sealed
  file_name TEXT NOT NULL, -- sealed
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  document_date TEXT,
  uploaded_by TEXT REFERENCES ehr_staff(id), -- NULL = sent by the patient
  uploaded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT,
  from_account TEXT, -- the account that sent it; stays after the account is deleted, so no foreign key
  seen_by TEXT REFERENCES ehr_staff(id),
  seen_at TEXT,
  CHECK ((uploaded_by IS NULL) <> (from_account IS NULL))
);
INSERT INTO ehr_files_new (id, patient_id, category, title, file_name, mime, size, document_date, uploaded_by, uploaded_at, withdrawn_at, withdrawn_by, withdrawn_reason)
  SELECT id, patient_id, category, title, file_name, mime, size, document_date, uploaded_by, uploaded_at, withdrawn_at, withdrawn_by, withdrawn_reason FROM ehr_files;
DROP TABLE ehr_files;
ALTER TABLE ehr_files_new RENAME TO ehr_files;
CREATE INDEX idx_ehr_files ON ehr_files(patient_id, uploaded_at);
CREATE INDEX idx_ehr_files_unseen ON ehr_files(patient_id) WHERE from_account IS NOT NULL AND seen_at IS NULL AND withdrawn_at IS NULL;

-- Which patient account belongs to which record. One account can hold several records, for example of children.
CREATE TABLE portal_links (
  patient_id TEXT PRIMARY KEY REFERENCES ehr_patients(id),
  account_id TEXT NOT NULL REFERENCES patient_accounts(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_portal_links ON portal_links(account_id);

-- Given to the patient by staff after checking who they are. Works once.
CREATE TABLE portal_codes (
  patient_id TEXT PRIMARY KEY REFERENCES ehr_patients(id),
  code_hash TEXT NOT NULL UNIQUE, -- blind
  attempts INTEGER NOT NULL DEFAULT 0,
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

-- What the clinic has released to the patient. Nothing in the record is visible without a line here.
CREATE TABLE portal_shares (
  item_id TEXT PRIMARY KEY, -- ehr_files or ehr_letters
  kind TEXT NOT NULL CHECK (kind IN ('file','letter')),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  shared_by TEXT NOT NULL REFERENCES ehr_staff(id),
  shared_at TEXT NOT NULL,
  opened_at TEXT
);
CREATE INDEX idx_portal_shares ON portal_shares(patient_id, shared_at);
