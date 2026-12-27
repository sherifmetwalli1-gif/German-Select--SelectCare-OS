-- Files in the patient record, follow-ups, NHS number. "sealed" as in 0004.

-- The content lies outside the database (binding FILES, src/ehr/files.ts), encrypted. Entries are withdrawn, never deleted.
CREATE TABLE ehr_files (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  category TEXT NOT NULL CHECK (category IN ('report','lab','imaging','photo','consent','identity','other')),
  title TEXT NOT NULL, -- sealed
  file_name TEXT NOT NULL, -- sealed
  mime TEXT NOT NULL,
  size INTEGER NOT NULL,
  document_date TEXT,
  uploaded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  uploaded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_files ON ehr_files(patient_id, uploaded_at);

CREATE TABLE ehr_followups (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  kind TEXT NOT NULL CHECK (kind IN ('checkup','call','result','document','other')),
  title TEXT NOT NULL, -- sealed
  due_on TEXT NOT NULL, -- local to the clinic
  assigned_to TEXT REFERENCES ehr_staff(id), -- NULL = whoever has time
  for_desk INTEGER NOT NULL DEFAULT 0, -- 1 = the reception sees it and can finish it
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  outcome TEXT, -- sealed
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  closed_by TEXT REFERENCES ehr_staff(id),
  closed_at TEXT
);
CREATE INDEX idx_ehr_followups_due ON ehr_followups(facility_id, status, due_on);
CREATE INDEX idx_ehr_followups_patient ON ehr_followups(patient_id, due_on);

-- One more kind of ID number. SQLite can only change the list of allowed values by copying the table.
CREATE TABLE ehr_identifiers_new (
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  type TEXT NOT NULL CHECK (type IN ('emirates_id','passport','egypt_national_id','de_insurance_no','nhs_number')),
  value TEXT NOT NULL, -- sealed
  value_hash TEXT, -- blind
  PRIMARY KEY (facility_id, type, value)
);
INSERT INTO ehr_identifiers_new (facility_id, patient_id, type, value, value_hash) SELECT facility_id, patient_id, type, value, value_hash FROM ehr_identifiers;
DROP TABLE ehr_identifiers;
ALTER TABLE ehr_identifiers_new RENAME TO ehr_identifiers;
CREATE UNIQUE INDEX idx_ehr_identifiers_hash ON ehr_identifiers(facility_id, type, value_hash);
CREATE INDEX idx_ehr_identifiers_patient ON ehr_identifiers(patient_id);
