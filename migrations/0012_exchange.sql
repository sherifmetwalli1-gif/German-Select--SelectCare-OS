-- Connections to other record systems: summaries sent to an openEHR server, entries taken over from FHIR.

-- One row per patient known to the openEHR server. "subject" is a random number: the server never learns who it is.
CREATE TABLE ehr_openehr (
  patient_id TEXT PRIMARY KEY REFERENCES ehr_patients(id),
  subject TEXT NOT NULL UNIQUE,
  ehr_id TEXT,
  composition_uid TEXT,             -- version now on the server, NULL = nothing there
  content_hash TEXT,
  audit_seq INTEGER NOT NULL DEFAULT 0, -- newest chart change the server has
  sent_at TEXT,
  tried_at TEXT,
  error TEXT
);

-- Medicines the patient takes but nobody here prescribed. They count in the interaction check.
CREATE TABLE ehr_outside_medicines (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  name TEXT NOT NULL,
  dosage TEXT,
  since TEXT,
  source TEXT,
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL,
  withdrawn_at TEXT,
  withdrawn_by TEXT REFERENCES ehr_staff(id),
  withdrawn_reason TEXT
);
CREATE INDEX idx_ehr_outside_medicines_patient ON ehr_outside_medicines(patient_id);

-- Where an entry was taken over from. NULL = recorded here.
ALTER TABLE ehr_allergies ADD COLUMN source TEXT;
ALTER TABLE ehr_problems ADD COLUMN source TEXT;
ALTER TABLE ehr_immunizations ADD COLUMN source TEXT;
ALTER TABLE ehr_procedures ADD COLUMN source TEXT;
