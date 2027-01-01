-- Enquiries: people who ask before they are patients. Name, contact, message and notes are encrypted.
CREATE TABLE enquiries (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  source TEXT NOT NULL,
  campaign TEXT,
  topic TEXT NOT NULL,
  language TEXT NOT NULL,
  details TEXT NOT NULL,
  stage TEXT NOT NULL DEFAULT 'new' CHECK (stage IN ('new','contacted','booked','patient','closed')),
  owner_id TEXT REFERENCES ehr_staff(id),
  next_on TEXT,
  first_answer_at TEXT,
  close_reason TEXT,
  closed_at TEXT,                   -- set for 'patient' and 'closed'; deleted twelve months later
  patient_id TEXT REFERENCES ehr_patients(id),
  ip_hash TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX idx_enquiries_open ON enquiries(facility_id, stage, next_on);
CREATE INDEX idx_enquiries_ip ON enquiries(ip_hash, created_at);

CREATE TABLE enquiry_notes (
  id TEXT PRIMARY KEY,
  enquiry_id TEXT NOT NULL REFERENCES enquiries(id),
  body TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL
);
CREATE INDEX idx_enquiry_notes ON enquiry_notes(enquiry_id, created_at);
