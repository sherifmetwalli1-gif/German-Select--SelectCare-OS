/** An invented patient with an entry of every kind, for the openEHR tests. */
const at = '2026-12-01T09:30:00.000Z', by = { recorded_by: 's', recorded_at: at, withdrawn_at: null }
const o = (category: string, code: string, label: string, value: string, unit: string | null, more = {}) => ({ id: code + value, set_id: 'set1', category, code, label, value, unit, ref_range: null, flag: null, ...by, ...more })
export const AT = at
export const SAMPLE = {
  facility: { name: 'Demo Clinic', country: 'DE' }, patient: { id: 'p1', mrn: 'GS1', given_name: 'Greta', family_name: 'Geheim', birth_date: '1980-02-01', allergy_status: 'recorded' },
  allergies: [{ substance: 'Penicillin', reaction: 'Rash', severity: 'severe', ...by }, { substance: 'Latex', reaction: null, severity: 'mild', ...by }],
  problems: [{ icd10: 'E66.01', description: 'Obesity', status: 'active', onset_date: '2015-01-01', ...by }, { icd10: 'I10', description: 'Hypertension', status: 'resolved', onset_date: null, ...by }],
  prescriptions: [{ drug_name: 'Metformin', dose: '500 mg', route: 'oral', frequency: 'twice a day', status: 'active', prescribed_at: at }, { drug_name: 'Ibuprofen', dose: '400 mg', route: 'oral', frequency: 'as needed', status: 'active', prescribed_at: at }, { drug_name: 'Stopped', dose: '1', route: 'oral', frequency: 'x', status: 'stopped', prescribed_at: at }],
  outsideMedicines: [{ name: 'St John\'s wort', dosage: '1 daily', since: '2026-01-01', source: 'Patient', ...by }],
  immunizations: [{ vaccine: 'Tetanus', status: 'given', occurred_on: '2024-05-01', ...by }, { vaccine: 'Refused', status: 'refused', occurred_on: '2024-05-01', ...by }],
  procedures: [{ code_system: 'ops', code: '5-445.4', description: 'Sleeve gastrectomy', performed_on: '2026-10-01', ...by }, { code_system: 'none', code: null, description: 'Appendectomy', performed_on: '1999-10-01', ...by }],
  devices: [{ name: 'Mesh', manufacturer: 'Maker', lot: 'L1', serial: null, body_site: 'Abdomen', used_on: '2026-10-01' }],
  observations: [o('vital', '8480-6', 'Systolic BP', '128', 'mm[Hg]'), o('vital', '8462-4', 'Diastolic BP', '82', 'mm[Hg]'), o('vital', '29463-7', 'Weight', '98.5', 'kg'), o('vital', '8302-2', 'Height', '178', 'cm'), o('vital', '8867-4', 'Heart rate', '71', '/min'), o('vital', '9279-1', 'Respiratory rate', '14', '/min'), o('vital', '8310-5', 'Temperature', '36.8', 'Cel'), o('vital', '59408-5', 'SpO2', '97', '%'),
    o('lab', '718-7', 'Haemoglobin', '14.2', 'g/dL', { ref_range: '12-16', flag: 'low' }), o('lab', 'local:ab', 'Antibodies', 'negative', null)],
} as any
