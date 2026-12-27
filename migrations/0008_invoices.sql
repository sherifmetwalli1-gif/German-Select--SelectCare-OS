-- Private invoices, payments and reminders. Amounts are whole cents.
-- "sealed" as in 0004. Nothing here is deleted together with other data: issued invoices have to be kept
-- for years (§ 147 AO), so the rules below also hold for code that has not been written yet.

-- Address, tax number and bank account of the clinic, as printed on invoices.
CREATE TABLE billing_settings (
  facility_id TEXT PRIMARY KEY REFERENCES ehr_facilities(id),
  details TEXT NOT NULL, -- sealed JSON
  updated_at TEXT NOT NULL
);

-- What the clinic sells besides the official fee schedule.
CREATE TABLE billing_items (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK (price > 0), -- cents, tax included
  vat INTEGER NOT NULL CHECK (vat BETWEEN 0 AND 30), -- percent
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
CREATE INDEX idx_billing_items ON billing_items(facility_id, active);

CREATE TABLE invoices (
  id TEXT PRIMARY KEY,
  facility_id TEXT NOT NULL REFERENCES ehr_facilities(id),
  patient_id TEXT NOT NULL REFERENCES ehr_patients(id), -- no cascade: a patient with invoices cannot be deleted
  booking_id TEXT, -- no foreign key: an appointment may be deleted, the invoice stays
  kind TEXT NOT NULL DEFAULT 'invoice' CHECK (kind IN ('invoice','cancellation')),
  of_id TEXT REFERENCES invoices(id), -- the invoice a cancellation belongs to
  status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','issued','cancelled')), -- paid or part paid follows from the payments
  year INTEGER,
  seq INTEGER,
  number TEXT,
  currency TEXT NOT NULL,
  total INTEGER NOT NULL, -- negative for a cancellation
  taxes TEXT NOT NULL, -- JSON: rate, net, tax
  document TEXT NOT NULL, -- sealed JSON: everything printed, with diagnosis, recipient and items
  content_hash TEXT, -- blind
  version INTEGER NOT NULL DEFAULT 1, -- counts the changes of a draft
  issued_on TEXT, -- day at the clinic
  due_on TEXT,
  issued_by TEXT REFERENCES ehr_staff(id),
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  CHECK ((status = 'draft') = (number IS NULL)),
  CHECK ((kind = 'cancellation') = (of_id IS NOT NULL))
);
-- Two invoices can never get the same number.
CREATE UNIQUE INDEX idx_invoices_number ON invoices(facility_id, year, seq);
CREATE UNIQUE INDEX idx_invoices_cancel ON invoices(of_id) WHERE of_id IS NOT NULL;
CREATE INDEX idx_invoices_patient ON invoices(patient_id, created_at);
CREATE INDEX idx_invoices_open ON invoices(facility_id, status, due_on);

CREATE TRIGGER invoices_fixed BEFORE UPDATE ON invoices WHEN OLD.status <> 'draft' AND (NEW.id IS NOT OLD.id OR NEW.facility_id IS NOT OLD.facility_id OR NEW.patient_id IS NOT OLD.patient_id OR NEW.booking_id IS NOT OLD.booking_id OR NEW.kind IS NOT OLD.kind OR NEW.of_id IS NOT OLD.of_id OR NEW.year IS NOT OLD.year OR NEW.seq IS NOT OLD.seq OR NEW.number IS NOT OLD.number OR NEW.currency IS NOT OLD.currency OR NEW.total IS NOT OLD.total OR NEW.taxes IS NOT OLD.taxes OR NEW.document IS NOT OLD.document OR NEW.content_hash IS NOT OLD.content_hash OR NEW.issued_on IS NOT OLD.issued_on OR NEW.due_on IS NOT OLD.due_on OR NEW.issued_by IS NOT OLD.issued_by OR NOT (OLD.status = 'issued' AND OLD.kind = 'invoice' AND NEW.status = 'cancelled')) BEGIN SELECT RAISE(ABORT, 'invoice is issued'); END;
CREATE TRIGGER invoices_kept BEFORE DELETE ON invoices WHEN OLD.status <> 'draft' BEGIN SELECT RAISE(ABORT, 'invoice is issued'); END;

-- Money received. A wrong entry is corrected by a negative one.
CREATE TABLE invoice_payments (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  amount INTEGER NOT NULL CHECK (amount <> 0),
  paid_on TEXT NOT NULL,
  method TEXT NOT NULL CHECK (method IN ('transfer','cash','card','other')),
  recorded_by TEXT NOT NULL REFERENCES ehr_staff(id),
  recorded_at TEXT NOT NULL
);
CREATE INDEX idx_invoice_payments ON invoice_payments(invoice_id);
CREATE INDEX idx_invoice_payments_day ON invoice_payments(paid_on);
CREATE TRIGGER invoice_payments_fixed BEFORE UPDATE ON invoice_payments BEGIN SELECT RAISE(ABORT, 'payments stay as recorded'); END;
CREATE TRIGGER invoice_payments_kept BEFORE DELETE ON invoice_payments BEGIN SELECT RAISE(ABORT, 'payments stay as recorded'); END;

CREATE TABLE invoice_reminders (
  id TEXT PRIMARY KEY,
  invoice_id TEXT NOT NULL REFERENCES invoices(id),
  level INTEGER NOT NULL CHECK (level BETWEEN 1 AND 3), -- 1 = friendly reminder, 2 = dunning letter, 3 = last dunning letter
  open_amount INTEGER NOT NULL,
  created_on TEXT NOT NULL,
  due_on TEXT NOT NULL,
  created_by TEXT NOT NULL REFERENCES ehr_staff(id),
  created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_invoice_reminders ON invoice_reminders(invoice_id, level);
