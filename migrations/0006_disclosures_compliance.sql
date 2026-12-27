-- Who received patient data outside treatment, payment and operations (HIPAA 45 CFR 164.528), and proof of
-- recurring security duties (45 CFR 164.308, 164.316). Both must be kept for six years, so neither can be changed or deleted.
CREATE TABLE ehr_disclosures (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  disclosed_on TEXT NOT NULL,
  details TEXT NOT NULL,             -- encrypted: recipient, address, what, purpose
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_disclosures ON ehr_disclosures(patient_id, disclosed_on);
CREATE TRIGGER ehr_disclosures_no_update BEFORE UPDATE ON ehr_disclosures BEGIN SELECT RAISE(ABORT, 'disclosures are locked'); END;
CREATE TRIGGER ehr_disclosures_no_delete BEFORE DELETE ON ehr_disclosures BEGIN SELECT RAISE(ABORT, 'disclosures cannot be deleted'); END;

CREATE TABLE ehr_compliance (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  topic TEXT NOT NULL,
  done_on TEXT NOT NULL,
  note TEXT NOT NULL,                -- encrypted
  log_seq INTEGER,                   -- last access log entry covered by a log review
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_ehr_compliance ON ehr_compliance(facility_id, topic, done_on);
CREATE TRIGGER ehr_compliance_no_update BEFORE UPDATE ON ehr_compliance BEGIN SELECT RAISE(ABORT, 'proofs are locked'); END;
CREATE TRIGGER ehr_compliance_no_delete BEFORE DELETE ON ehr_compliance BEGIN SELECT RAISE(ABORT, 'proofs cannot be deleted'); END;
