/**
 * Company details for the Impressum (§ 5 DDG). Only verified facts belong here.
 * Name, address, phone and email are the ones published on germanselect.org (read on 27 December 2026).
 * `null` means "not known yet": the Impressum then says that the detail is still missing. Never guess one.
 */
export const LEGAL = {
  name: 'German Select',
  address: ['5 New Kawthar', 'Hurghada', 'Egypt'],
  email: 'info@germanselect.org',
  phones: ['+20 101 7531111', '+49 152 25911119'],
  website: 'https://germanselect.org',
  /** For example "GmbH" or "LLC (Egypt)". */
  legalForm: null as string | null,
  /** Who legally represents the company. */
  representative: null as string | null,
  /** Register and number, for example "Amtsgericht Berlin, HRB 12345". */
  register: null as string | null,
  /** VAT ID or Wirtschafts-Identifikationsnummer. Only required if there is one: use '' for "there is none". */
  vatId: null as string | null,
  /** Licensing authority of the clinic. */
  authority: null as string | null,
  /** Chamber, professional title, country that awarded it, and where the professional rules can be read. */
  profession: null as string | null,
  // The next three only appear once they are filled in, because not every company needs them.
  /** Name and address of the person responsible for editorial content such as a blog (§ 18 (2) MStV). Must live in Germany. */
  editor: null as string | null,
  /** Whether the company takes part in consumer dispute resolution (§ 36 VSBG). A decision of the company. */
  disputes: null as string | null,
  /** Professional liability insurance: insurer, address and where it applies. */
  insurance: null as string | null,
  // For the privacy notice
  /** Company that hosts the website and database, with address. */
  hosting: null as string | null,
  /** Name or role and contact of the data protection officer. Use '' if the company does not need one. */
  privacyOfficer: null as string | null,
  /** Representative in the EU, needed by most companies outside the EU that offer services there (Art. 27). Use '' if not needed. */
  euRepresentative: null as string | null,
  /** The same for the United Kingdom (Art. 27 UK GDPR). Use '' if not needed. */
  ukRepresentative: null as string | null,
  /** How long bookings are kept, as decided by the clinic. */
  retention: null as string | null,
}
