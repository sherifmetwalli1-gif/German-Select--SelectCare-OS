-- Organisation of a treatment stay: where it stands, travel, open documents and payments. Nothing medical belongs here.
CREATE TABLE journeys (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id),
  stage TEXT NOT NULL DEFAULT 'planning' CHECK (stage IN ('planning','offer','confirmed','travel','arrived','aftercare','finished','cancelled')),
  arrives_on TEXT,
  leaves_on TEXT,
  details TEXT NOT NULL,            -- sealed JSON: flights, hotel, transfer, companion, message to the patient, internal note
  visible INTEGER NOT NULL DEFAULT 0, -- 1 = the connected patient account sees it
  owner_id TEXT REFERENCES ehr_staff(id),
  close_reason TEXT,                -- sealed
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  closed_at TEXT
);
CREATE UNIQUE INDEX idx_journeys_one_open ON journeys(patient_id) WHERE closed_at IS NULL;
CREATE INDEX idx_journeys_facility ON journeys(facility_id, closed_at, arrives_on);

CREATE TABLE journey_items (
  id TEXT PRIMARY KEY,
  journey_id TEXT NOT NULL REFERENCES journeys(id),
  kind TEXT NOT NULL CHECK (kind IN ('document','payment','booking')),
  title TEXT NOT NULL,              -- sealed
  due_on TEXT,
  amount INTEGER CHECK (amount > 0), -- cents, payments only
  currency TEXT,
  for_patient INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','dropped')),
  done_at TEXT,
  done_by TEXT REFERENCES ehr_staff(id),
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  CHECK ((kind = 'payment') = (amount IS NOT NULL AND currency IS NOT NULL))
);
CREATE INDEX idx_journey_items ON journey_items(journey_id, status);
