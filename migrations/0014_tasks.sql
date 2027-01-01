-- Tasks of the team that belong to no patient. Follow-ups for patients are in ehr_followups.
CREATE TABLE staff_tasks (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  title TEXT NOT NULL,
  details TEXT,
  due_on TEXT NOT NULL,
  urgent INTEGER NOT NULL DEFAULT 0,
  assigned_to TEXT REFERENCES ehr_staff(id),
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done','cancelled')),
  outcome TEXT,
  closed_by TEXT REFERENCES ehr_staff(id),
  closed_at TEXT
);
CREATE INDEX idx_staff_tasks_open ON staff_tasks(facility_id, status, due_on);
