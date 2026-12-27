import type { Context } from 'hono'
import { html } from 'hono/html'
import { LEGAL } from '../data/legal'
import { mailReady } from '../platform/mail'
import { legalPage } from './impressum'

/**
 * Privacy notice: a description of what this app really stores. Whoever changes what is stored changes this text too.
 * A lawyer has to check it before launch (docs/RELEASE.md).
 */
const SECTIONS = [
  ['Website ansehen', 'Beim Aufruf einer Seite verarbeitet unser Hosting-Anbieter technisch notwendige Daten wie Ihre IP-Adresse, die Uhrzeit und die aufgerufene Seite. Ohne sie kann die Seite nicht angezeigt und nicht vor Angriffen geschützt werden (Art. 6 Abs. 1 lit. f DSGVO).',
    'Viewing the website', 'When you open a page, our hosting provider processes technically necessary data such as your IP address, the time and the page. Without them the page cannot be shown or protected against attacks (Art. 6(1)(f) GDPR).'],
  ['Cookies und Speicher im Browser', 'Wir setzen keine Cookies für Werbung oder Statistik. Wenn Sie sich anmelden, hält ein Cookie Ihre Anmeldung aufrecht. Ihr Browser merkt sich die gewählte Sprache und während einer Videosprechstunde den Zugang dazu. Das ist für die Funktion notwendig (§ 25 Abs. 2 TDDDG).',
    'Cookies and browser storage', 'We set no cookies for advertising or statistics. When you sign in, a cookie keeps you signed in. Your browser remembers the chosen language and, during a video consultation, the access to it. This is necessary for the function (section 25(2) TDDDG).'],
  ['Buchung und Patientenkonto', 'Wir speichern Ihren Namen, Ihre Kontaktdaten, den Termin, Ihre Nachricht und die Antworten im Fragebogen, damit die Klinik Ihren Termin vorbereiten und durchführen kann (Art. 6 Abs. 1 lit. b und Art. 9 Abs. 2 lit. h DSGVO). Kontaktdaten, Nachrichten und Antworten werden zusätzlich verschlüsselt gespeichert. Wenn Sie es möchten, verbindet die Klinik Ihr Konto mit Ihrer Patientenakte, nachdem sie geprüft hat, wer Sie sind. Sie sehen dann die Dokumente, die die Klinik für Sie freigibt, und können ihr Dokumente schicken. Diese werden Teil Ihrer Akte. Sie können die Verbindung jederzeit beenden. Aus Ihrer IP-Adresse bilden wir eine verschlüsselte Kennung, um Missbrauch zu verhindern.',
    'Booking and patient account', 'We store your name, contact details, the appointment, your message and your questionnaire answers so that the clinic can prepare and carry out your appointment (Art. 6(1)(b) and 9(2)(h) GDPR). Contact details, messages and answers are stored with additional encryption. If you wish, the clinic connects your account to your medical record after checking who you are. You then see the documents the clinic shares with you and can send it documents, which become part of your record. You can end the connection at any time. We turn your IP address into an encrypted identifier to prevent abuse.'],
  ['Behandlung', 'Wenn Sie behandelt werden, führt die Klinik eine Patientenakte. Dazu ist sie in Deutschland verpflichtet und muss sie in der Regel zehn Jahre nach Abschluss der Behandlung aufbewahren (§ 630f BGB). Dazu gehören auch Befunde, Bilder und andere Dokumente, die Sie mitbringen oder die bei der Behandlung entstehen, und Erinnerungen der Klinik an Kontrollen. Diese Dateien werden zusätzlich verschlüsselt gespeichert. Jeder Zugriff auf die Akte wird protokolliert.',
    'Treatment', 'If you are treated, the clinic keeps a medical record. In Germany it is obliged to do so and usually has to keep it for ten years after the treatment ends (section 630f BGB). The record includes reports, images and other documents that you bring or that are made during treatment, and the clinic’s reminders about check-ups. These files are stored with additional encryption. Every access to the record is logged.'],
  ['Rechnungen', 'Schreibt die Klinik Ihnen eine Rechnung mit dieser Anwendung, speichert sie dafür Name, Anschrift, Leistungen, Diagnose und Zahlungen. Ausgestellte Rechnungen muss sie nach dem Steuerrecht aufbewahren (Art. 6 Abs. 1 lit. b und c DSGVO).',
    'Invoices', 'If the clinic writes you an invoice with this application, it stores your name, address, the services, the diagnosis and payments for it. Tax law obliges it to keep issued invoices (Art. 6(1)(b) and (c) GDPR).'],
  ['Videosprechstunde', 'Bild, Ton und Chat laufen verschlüsselt direkt zwischen Ihrem Gerät und dem der Praxis. Wir zeichnen nichts auf. Dabei erfährt die Gegenseite Ihre IP-Adresse. Die Verbindungsdaten werden nach dem Gespräch gelöscht, die Angaben zur Anfrage nach 80 Tagen. Grundlage ist Ihre Einwilligung (Art. 9 Abs. 2 lit. a DSGVO).',
    'Video consultation', 'Picture, sound and chat run encrypted and directly between your device and the practice. We record nothing. The other side learns your IP address. Connection data is deleted after the call, the details of the request after 80 days. The basis is your consent (Art. 9(2)(a) GDPR).'],
  ['MediSense', 'Ihre Antworten bleiben in Ihrem Browser und werden nicht an uns gesendet. Nur wenn Sie mit der Zusammenfassung einen Termin buchen, steht sie in Ihrer Nachricht an die Klinik.',
    'MediSense', 'Your answers stay in your browser and are not sent to us. Only if you book an appointment with the summary does it become part of your message to the clinic.'],
  ['Weitergabe', 'Zugriff haben die Mitarbeitenden der Klinik, die ihn für ihre Aufgabe brauchen, und unser Hosting-Anbieter in unserem Auftrag. Wir verkaufen keine Daten. Die Klinik liegt in Ägypten. Für dieses Land gibt es keinen Beschluss der EU-Kommission, dass der Datenschutz dem der EU entspricht.',
    'Who receives data', 'Clinic staff who need it for their task have access, and so does our hosting provider on our behalf. We do not sell data. The clinic is in Egypt. For this country the EU Commission has not decided that data protection is equivalent to that of the EU.'],
  ['Ihre Rechte', 'Sie können Auskunft, Berichtigung, Löschung, Einschränkung und eine Kopie Ihrer Daten verlangen, der Verarbeitung widersprechen und eine Einwilligung jederzeit für die Zukunft widerrufen. Im Patientenkonto können Sie Ihre Daten selbst herunterladen und das Konto löschen. Buchungen bleiben dabei bei der Klinik. Sie können sich außerdem bei einer Datenschutzbehörde beschweren, zum Beispiel an Ihrem Wohnort.',
    'Your rights', 'You can ask for access, correction, deletion, restriction and a copy of your data, object to the processing, and withdraw consent at any time for the future. In the patient account you can download your data and delete the account yourself. Bookings then remain with the clinic. You can also complain to a data protection authority, for example where you live.'],
  ['Wenn Sie im Vereinigten Königreich leben', 'Für Sie gelten die UK GDPR und der Data Protection Act 2018. Die in diesem Hinweis genannten Artikel der DSGVO haben dort dieselbe Nummer. Auch das Vereinigte Königreich hat für Ägypten nicht festgestellt, dass der Datenschutz gleichwertig ist. Beschweren können Sie sich beim Information Commissioner (ico.org.uk).',
    'If you live in the United Kingdom', 'The UK GDPR and the Data Protection Act 2018 apply to you. The GDPR articles named in this notice have the same numbers there. The United Kingdom has not found data protection in Egypt to be equivalent either. You can complain to the Information Commissioner (ico.org.uk).'],
] as const

/** Only shown while the clinic sends emails. */
const MAIL = ['E-Mails', 'Wir schicken Ihnen Nachrichten zu Ihrem Termin und zu Ihrem Konto. Erinnerungen schicken wir nur, wenn Sie zugestimmt haben, und Sie können sie jederzeit abschalten. Die E-Mails nennen die Klinik, die Zeit und einen persönlichen Link, aber keine Gesundheitsangaben. Ein E-Mail-Dienst verschickt sie in unserem Auftrag. Nach dem Versand löschen wir Adresse und Inhalt aus dem Versandspeicher. Dass eine Nachricht verschickt wurde, bleibt 90 Tage gespeichert.',
  'Emails', 'We send you messages about your appointment and your account. We only send reminders if you agreed, and you can turn them off at any time. The emails name the clinic, the time and a personal link, but no health details. An email service sends them on our behalf. After sending, we delete the address and content from the sending queue. The fact that a message was sent is kept for 90 days.'] as const

/** Only shown while a writing service for notes is set up on the server (src/ehr/scribe.ts). */
const NOTES = ['Schreibhilfe für Notizen', 'Die Klinik kann einen Dienst nutzen, der Gesprochenes in Text umwandelt oder Notizen ordnet. Aufgenommen wird nur, wenn alle im Raum vorher zugestimmt haben. Den Ton speichern wir nicht. Bevor Text an den Dienst geht, entfernen wir Ihren Namen, Ihr Geburtsdatum, Ihre Kontaktdaten und Nummern, soweit unser Programm sie erkennt. Ihre Ärztin oder Ihr Arzt prüft jeden Entwurf und unterschreibt ihn selbst.',
  'Writing aid for notes', 'The clinic can use a service that turns speech into text or sorts notes. Recording only happens if everyone in the room agreed beforehand. We do not store the sound. Before text goes to the service, we remove your name, date of birth, contact details and numbers as far as our program recognises them. Your doctor checks and signs every draft.'] as const

const OPEN = [
  ['hosting', 'Hosting-Anbieter', 'Hosting provider'], ['privacyOfficer', 'Datenschutzbeauftragte Person', 'Data protection officer'],
  ['euRepresentative', 'Vertretung in der EU', 'Representative in the EU'],
  ['ukRepresentative', 'Vertretung im Vereinigten Königreich', 'Representative in the United Kingdom'], ['retention', 'Speicherdauer der Buchungen', 'How long bookings are kept'],
] as const

export function privacyPage(c: Context<any>) {
  const de = c.req.query('lang') !== 'en', t = (german: string, english: string) => (de ? german : english), missing = OPEN.filter(([k]) => LEGAL[k] === null)
  return legalPage(c, '/datenschutz', ['Datenschutzerklärung', 'Privacy notice'], html`<h2>${t('Verantwortlich', 'Who is responsible')}</h2><p>${LEGAL.name}${LEGAL.address.map((line) => html`<br>${line}`)}<br><a href="mailto:${LEGAL.email}">${LEGAL.email}</a></p>
${OPEN.filter(([k]) => LEGAL[k]).map(([k, a, b]) => html`<h2>${t(a, b)}</h2><p style="white-space:pre-line">${LEGAL[k]}</p>`)}
${[...SECTIONS.slice(0, 7), ...(mailReady(c.env ?? {}) ? [MAIL] : []), ...(c.env?.SCRIBE_SPEECH_URL || c.env?.SCRIBE_TEXT_URL ? [NOTES] : []), ...SECTIONS.slice(7)].map(([a, x, b, y]) => html`<h2>${t(a, b)}</h2><p>${t(x, y)}</p>`)}
${missing.length ? html`<div class="note"><strong>${t('Diese Angaben werden noch ergänzt:', 'These details are still to be added:')}</strong> ${missing.map(([, a, b]) => t(a, b)).join('; ')}.</div>` : ''}`)
}
