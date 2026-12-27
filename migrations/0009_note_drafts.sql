-- Writing aid for notes. "sealed" as in 0004.

-- Working copy of a note: the free text and the sections made from it. Not part of the record.
-- Accepting it creates a normal unsigned note and deletes the working copy. Audio is never stored.
CREATE TABLE ehr_note_drafts (
  id TEXT PRIMARY KEY,
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  author_id TEXT NOT NULL REFERENCES ehr_staff(id),
  content TEXT NOT NULL, -- sealed JSON: type, visit, free text, sections, places to check
  aid TEXT NOT NULL DEFAULT '', -- services used so far: speech, structure
  version INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_ehr_note_drafts ON ehr_note_drafts(patient_id, author_id);

-- Which aids were used for a note, for example "speech,structure". NULL = written by hand.
ALTER TABLE ehr_notes ADD COLUMN aid TEXT;

-- Quick phrases and visit templates of one person. The clinic's shared ones stay in text_modules.
CREATE TABLE ehr_phrases (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  staff_id TEXT NOT NULL REFERENCES ehr_staff(id),
  kind TEXT NOT NULL CHECK (kind IN ('phrase','template')),
  shortcut TEXT NOT NULL, -- for templates: the type of visit
  body TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_ehr_phrases ON ehr_phrases(staff_id, kind, shortcut);

-- An external service is used only if a row exists, it is on, and the address and model are still the confirmed ones.
CREATE TABLE ehr_note_services (
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  service TEXT NOT NULL CHECK (service IN ('speech','structure')),
  is_on INTEGER NOT NULL DEFAULT 0,
  endpoint TEXT NOT NULL,
  model TEXT NOT NULL,
  contract_with TEXT NOT NULL,
  contract_date TEXT NOT NULL,
  confirmed_by TEXT NOT NULL REFERENCES ehr_staff(id),
  confirmed_at TEXT NOT NULL,
  PRIMARY KEY (facility_id, service)
);
