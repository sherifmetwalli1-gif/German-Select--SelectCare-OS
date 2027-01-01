// Staff workspace in German. One line per text: English as written in the code | German. tests/texts.test.ts finds missing lines.
const EHR_TEXTS = { de: Object.fromEntries(String.raw`
 Reason given: {0}| Begründung: {0}
, resolved|, abgeklungen
, {0} days|, {0} Tage
. Reviewed by {0}: {1}|. Geprüft von {0}: {1}
. Stopped: {0}|. Abgesetzt: {0}
Absences|Abwesenheiten
Accept|Annehmen
Access|Zugriff
Access log|Zugriffsprotokoll
Access log ({0} to review)|Zugriffsprotokoll ({0} zu prüfen)
Action|Aktion
Activate|Aktivieren
Add|Hinzufügen
Add a colleague to the care team|Kollegin oder Kollegen ins Behandlungsteam aufnehmen
Add absence|Abwesenheit eintragen
Add addendum|Nachtrag schreiben
Add allergy|Allergie eintragen
Add diagnosis|Diagnose eintragen
Add history|Anamnese ergänzen
Add hours|Zeiten hinzufügen
Add insurance|Versicherung eintragen
Add or replace|Anlegen oder ersetzen
Add procedure|Eingriff eintragen
Add product|Produkt eintragen
Add staff member|Teammitglied anlegen
Add vaccination|Impfung eintragen
Add value|Wert hinzufügen
Add visit type|Terminart anlegen
Added|Angelegt
Addendum (signed when saved)|Nachtrag (wird beim Speichern unterzeichnet)
Addendum signed|Nachtrag unterzeichnet
Addendum, {0}, {1}|Nachtrag, {0}, {1}
Address|Adresse
Administrators can change these.|Ändern können dies nur Administratoren.
All activity|Alle Vorgänge
All notes are signed.|Alle Notizen sind unterzeichnet.
Allergies|Allergien
Allergies:|Allergien:
Allergies: |Allergien: 
Allergy status not recorded|Allergiestatus nicht erfasst
Allow access to camera and microphone in your browser, then try again.|Erlauben Sie im Browser den Zugriff auf Kamera und Mikrofon und versuchen Sie es erneut.
An administrator can connect you with your public profile under "Staff". Then you get a personal link.|Ein Administrator kann Sie unter „Team“ mit Ihrem öffentlichen Profil verbinden. Dann bekommen Sie einen persönlichen Link.
Appointment|Termin
Appointments only|Nur mit Termin
Arrived|Angekommen
Ask a member of the care team.|Fragen Sie jemanden aus dem Behandlungsteam.
At prescribing: |Bei der Verordnung: 
Back|Zurück
Batch recall|Chargenrückruf
Birth date|Geburtsdatum
Body site|Körperstelle
Book|Termin eintragen
Book a time|Termin vergeben
Book for {0}|Termin für {0} eintragen
Bookable|Online buchbar
Booked. Tell the patient, no message is sent.|Eingetragen. Sagen Sie Bescheid, es wird keine Nachricht verschickt.
Booked. The text for the patient is copied.|Eingetragen. Der Text für die Patientin oder den Patienten ist kopiert.
Born|Geboren
CDT (dental)|CDT (Zahnmedizin)
CVX code|CVX-Code
Calendar|Kalender
Cancel|Absagen
Cancel this appointment? Tell the patient yourself, no message is sent.|Diesen Termin absagen? Sagen Sie selbst Bescheid, es wird keine Nachricht verschickt.
Cancelled ({0})|Abgesagt ({0})
Cannot scan? Enter this key by hand:|Scannen klappt nicht? Geben Sie diesen Schlüssel von Hand ein:
Changed at entry {0}|Verändert ab Eintrag {0}
Charts opened outside the care team|Akten, die außerhalb des Behandlungsteams geöffnet wurden
Check and prescribe|Prüfen und verordnen
Check integrity|Unversehrtheit prüfen
Clinical question|Fragestellung
Clinical record|Patientenakte
Clinician|Behandelnde Person
Code|Code
Code (CPT / LOINC)|Code (CPT / LOINC)
Code system|Codesystem
Colleague|Kollegin oder Kollege
Comment|Kommentar
Compared with {0} copies in the second store. Fingerprint: |Verglichen mit {0} Kopien im zweiten Speicher. Prüfwert: 
Complete|Vollständig
Confirm|Bestätigen
Confirm: no known allergies|Bestätigen: keine bekannten Allergien
Connected, end-to-end encrypted|Verbunden, Ende-zu-Ende verschlüsselt
Connecting…|Verbinden…
Connection interrupted…|Verbindung unterbrochen…
Consciousness|Bewusstsein
Consents|Einwilligungen
Consultation with {0}|Gespräch mit {0}
Contact|Kontakt
Continue|Weiter
Controlled|BtM
Controlled medicine|Betäubungsmittel oder vergleichbar kontrolliert
Copied|Kopiert
Copy|Kopieren
Copy text for the patient|Text für die Patientin oder den Patienten kopieren
Copy this text:|Diesen Text kopieren:
Create a new record|Neue Akte anlegen
Critical|Kritisch
Critical finding|Kritischer Befund
Current medication:|Aktuelle Medikation:
Data missing|Daten fehlen
Date|Datum
Day|Tag
Days|Tage
Days between them|Abstand in Tagen
Deactivate|Deaktivieren
Dear colleagues,|Sehr geehrte Kolleginnen und Kollegen,
Decision|Entscheidung
Delete|Löschen
Delete this text module?|Diesen Textbaustein löschen?
Description|Beschreibung
Detail|Einzelheit
Details|Einzelheiten
Diagnoses|Diagnosen
Diagnoses:|Diagnosen:
Diagnosis:\n\nProcedure and course:\n\nMedication at discharge:\n\nWound and activity advice:\n\nWarning signs and who to call:\n\nFlight and travel advice:\n\nFollow-up:\n|Diagnose:\n\nEingriff und Verlauf:\n\nEntlassmedikation:\n\nWundpflege und Belastung:\n\nWarnzeichen und Ansprechpartner:\n\nFlug- und Reiseempfehlung:\n\nNachsorge:\n
Diastolic (mmHg)|Diastolisch (mmHg)
Did not come|Nicht erschienen
Direct link for patients:|Direkter Buchungslink:
Doctor|Ärztin/Arzt
Done|Erledigt
Dose|Dosis
Draft saved|Entwurf gespeichert
Egyptian national ID|Ägyptische Personalausweisnummer
Email|E-Mail
Emergency|Notfall
Emergency access|Notfallzugriff
Emergency access has not been used.|Der Notfallzugriff wurde nicht genutzt.
Emergency access is active. Every view is recorded.|Notfallzugriff aktiv. Jeder Aufruf wird protokolliert.
Emergency access lasts 4 hours. Your name and reason are recorded permanently.|Der Notfallzugriff gilt 4 Stunden. Ihr Name und der Grund werden dauerhaft protokolliert.
Emergency contact|Notfallkontakt
Emergency phone|Notfalltelefon
Emirates ID|Emirates ID
End call|Gespräch beenden
Enter result|Befund eintragen
Enter the 6-digit code from your authenticator app, or one of your recovery codes.|Geben Sie den 6-stelligen Code aus Ihrer Authenticator-App ein oder einen Ihrer Wiederherstellungscodes.
Entered by mistake|Irrtümlich eingetragen
Entry withdrawn|Eintrag zurückgezogen
Everyone|Alle
Everyone in the room introduces themselves at the start. Recording is not allowed.|Zu Beginn stellen sich alle Anwesenden vor. Aufzeichnen ist nicht erlaubt.
Everything|Alles
Everything here is waiting for you.|Alles hier wartet auf Sie.
Exchange|Datenaustausch
Existing patient|Vorhandene Akte
Export (FHIR)|Export (FHIR)
Family and social history|Familien- und Sozialanamnese
Family name|Nachname
Fill Monday to Friday, 9–12 and 14–17|Montag bis Freitag, 9–12 und 14–17 Uhr einsetzen
Filter|Filtern
Find every patient who received a product from one lot.|Findet alle, die ein Produkt aus einer Charge erhalten haben.
Finish|Abschließen
Finish letter|Brief abschließen
Finish this letter? It cannot be changed afterwards.|Diesen Brief abschließen? Danach kann er nicht mehr geändert werden.
First day away|Erster Tag abwesend
First password (12+ characters)|Erstes Passwort (mindestens 12 Zeichen)
Flag|Bewertung
For|Wofür
For {0}, answered {1}|Für {0}, beantwortet {1}
Forward|Weiter
Free times on {0}|Freie Zeiten am {0}
Free times:|Freie Zeiten:
Frequency|Häufigkeit
From|Von
German insurance number|Krankenversichertennummer
Given here (needs the lot number)|Hier verabreicht (Chargennummer nötig)
Given name|Vorname
Health details: visible to clinical staff|Gesundheitsangaben: nur für medizinisches Personal sichtbar
Health information exchange|Elektronischer Datenaustausch
Heart rate (/min)|Herzfrequenz (/min)
Height (cm)|Größe (cm)
History|Verlauf
Hours and visit types|Sprechzeiten und Terminarten
How|Wie
I have saved them|Ich habe sie gesichert
If you lose your phone, each of these codes signs you in once. Print them or write them down now. They are not shown again.|Wenn Sie Ihr Telefon verlieren, können Sie sich mit jedem dieser Codes einmal anmelden. Drucken oder notieren Sie sie jetzt. Sie werden nicht noch einmal gezeigt.
Immediately|Sofort
Implants, injectables and batches|Implantate, Injektionen und Chargen
In person|Vor Ort
In use|In Gebrauch
Indication:\n\nProcedure:\n\nTeam:\n\nAnaesthesia:\n\nFindings:\n\nTechnique:\n\nImplants / batches (record under Implants):\n\nBlood loss / complications:\n\nPost-operative orders:\n|Indikation:\n\nEingriff:\n\nTeam:\n\nAnästhesie:\n\nBefund:\n\nOperationstechnik:\n\nImplantate / Chargen (unter Implantate erfassen):\n\nBlutverlust / Komplikationen:\n\nPostoperative Anordnungen:\n
Instructions|Hinweise
Insurance|Versicherung
Insurer|Versicherer
Insurer code|Kostenträgerkennung
Intact, {0} entries|Unversehrt, {0} Einträge
Keep this page open to see who arrives. Check who the patient is before you give advice, and record the call as a telehealth visit in the chart.|Lassen Sie diese Seite geöffnet, um zu sehen, wer kommt. Prüfen Sie die Identität, bevor Sie beraten, und dokumentieren Sie das Gespräch in der Akte als Videobesuch.
Kind regards|Mit freundlichen kollegialen Grüßen
Language|Sprache
Last day away|Letzter Tag abwesend
Last saved|Zuletzt gespeichert
Letter saved|Brief gespeichert
Letters|Briefe
Licence|Approbation
Licence number|Approbationsnummer
Link|Verknüpfen
Link the booking to this record?|Termin mit dieser Akte verknüpfen?
Linked|Verknüpft
Lot|Charge
Lot / batch|Charge
Lot / batch number|Chargennummer
Main|Hauptmenü
Make a new link for this patient? Earlier links stop working.|Neuen Link erstellen? Frühere Links funktionieren dann nicht mehr.
Manufacturer|Hersteller
Mark as resolved|Als abgeklungen markieren
Mark as reviewed|Als geprüft markieren
Marked as resolved|Als abgeklungen markiert
Marked as reviewed|Als geprüft markiert
Medication|Medikation
Medicine|Arzneimittel
Member number|Versichertennummer
Member {0}|Versichertennummer {0}
Message|Nachricht
Message (not stored)|Nachricht (wird nicht gespeichert)
Middle or father's name|Zweiter Name oder Vatersname
Minutes|Minuten
Missing|Fehlt
Mobile number|Mobilnummer
Move|Verschieben
Moved. Tell the patient, no message is sent.|Verschoben. Sagen Sie Bescheid, es wird keine Nachricht verschickt.
Mute microphone|Mikrofon aus
My work|Meine Aufgaben
NEWS2 needs respiratory rate, SpO2, oxygen, systolic, heart rate, temperature and consciousness, age 16 or over. It uses the standard oxygen scale: do not rely on it for patients with an 88-92 % target.|NEWS2 braucht Atemfrequenz, SpO2, Sauerstoffgabe, systolischen Druck, Herzfrequenz, Temperatur und Bewusstsein, ab 16 Jahren. Es gilt die Standardskala für Sauerstoff: nicht verwenden bei einem Zielbereich von 88–92 %.
Name|Name
Name in English|Name auf Englisch
Name in German|Name auf Deutsch
Name, MRN, birth date (YYYY-MM-DD) or ID number|Name, Aktennummer, Geburtsdatum (JJJJ-MM-TT) oder Ausweisnummer
National drug code (optional)|PZN (freiwillig)
Nationality (2 letters, e.g. DE)|Staatsangehörigkeit (2 Buchstaben, z. B. DE)
New appointment|Neuer Termin
New confusion|Neu aufgetretene Verwirrtheit
New letter|Neuer Brief
New note|Neue Notiz
New order|Neue Anforderung
New requests ({0})|Neue Anfragen ({0})
No appointments.|Keine Termine.
No code|Kein Code
No consents recorded.|Keine Einwilligungen erfasst.
No diagnoses.|Keine Diagnosen.
No direct connection possible. Trying again…|Keine direkte Verbindung möglich. Neuer Versuch…
No free times in these two weeks.|In diesen zwei Wochen ist nichts frei.
No hours|Keine Zeiten
No insurance recorded.|Keine Versicherung erfasst.
No known allergies|Keine bekannten Allergien
No known allergies.|Keine bekannten Allergien.
No letters yet.|Noch keine Briefe.
No medication.|Keine Medikation.
No messages yet.|Noch keine Nachrichten.
No new requests.|Keine neuen Anfragen.
No notes yet.|Noch keine Notizen.
No open visits.|Keine offenen Besuche.
No orders yet.|Noch keine Anforderungen.
No patient matches this search.|Keine Akte passt zu dieser Suche.
No patients yet.|Noch keine Akten.
No procedures recorded.|Keine Eingriffe erfasst.
No public profile|Kein öffentliches Profil
No results waiting.|Keine Befunde offen.
No second copy is set up. Write this fingerprint down somewhere else: |Es ist keine zweite Kopie eingerichtet. Notieren Sie diesen Prüfwert an anderer Stelle: 
No text modules yet.|Noch keine Textbausteine.
No vaccinations recorded.|Keine Impfungen erfasst.
No visit|Ohne Besuch
No visits yet.|Noch keine Besuche.
No vitals yet.|Noch keine Vitalwerte.
No, room air|Nein, Raumluft
Nobody has working hours yet, so patients cannot book online. Set them under "Hours and visit types".|Es sind noch keine Sprechzeiten hinterlegt, deshalb ist keine Online-Buchung möglich. Tragen Sie sie unter „Sprechzeiten und Terminarten“ ein.
Nobody is waiting for a time.|Niemand wartet auf einen Termin.
Nobody is waiting.|Niemand wartet.
Nobody received this lot here.|Niemand hat hier diese Charge erhalten.
Normal|Normal
Not booked because the time is taken: {0}|Nicht eingetragen, weil die Zeit belegt ist: {0}
Not connected yet.|Noch nicht verbunden.
Not in use|Nicht in Gebrauch
Not recorded|Nicht erfasst
Not recorded.|Nicht erfasst.
Not set up|Nicht eingerichtet
Note|Notiz
Notes|Notizen
Nothing recorded.|Nichts erfasst.
Number of appointments|Anzahl der Termine
OPS (Germany)|OPS (Deutschland)
On|An
Only doctors with working hours can be booked online, from tomorrow and up to 12 weeks ahead.|Online buchbar ist nur, wer Sprechzeiten hat, ab morgen und bis zu 12 Wochen im Voraus.
Open|Öffnen
Open record|Akte öffnen
Open record beside the call|Akte neben dem Gespräch öffnen
Open visits ({0})|Offene Besuche ({0})
Open with emergency access|Mit Notfallzugriff öffnen
Or link an existing record (MRN)|Oder vorhandene Akte verknüpfen (Aktennummer)
Order|Anforderung
Ordered|Angefordert
Orders and results|Anforderungen und Befunde
Pain (0-10)|Schmerz (0–10)
Passport|Reisepass
Password|Passwort
Patient|Patient/in
Patient is pregnant (no NEWS2 score)|Schwangerschaft (kein NEWS2-Wert)
Language of the emails|Sprache der E-Mails
Email the patient about this appointment|Termin per E-Mail mitteilen
The patient agrees to reminders by email|Erinnerungen per E-Mail sind mit der Person abgesprochen
Booked. The patient gets an email.|Eingetragen. Es geht eine E-Mail raus.
The patient gets an email.|Es geht eine E-Mail raus.
Moved. The patient gets an email.|Verschoben. Es geht eine E-Mail raus.
Cancel this appointment? The patient gets an email.|Diesen Termin absagen? Es geht eine E-Mail raus.
The address cannot be used.|Die Adresse ist nicht verwendbar.
The mail service refused it.|Der Maildienst hat sie abgelehnt.
The mail service is not set up correctly.|Der Maildienst ist nicht richtig eingerichtet.
The mail service did not answer in time.|Der Maildienst hat nicht rechtzeitig geantwortet.
The mail service could not be reached.|Der Maildienst war nicht erreichbar.
It took too long.|Es hat zu lange gedauert.
No email address|Keine E-Mail-Adresse
Not informed by email|Nicht per E-Mail informiert
Email sent|E-Mail verschickt
Email waiting|E-Mail wartet
Email failed|E-Mail fehlgeschlagen
Send again|Erneut senden
The email is on its way.|Die E-Mail ist unterwegs.
Requests from the website. The patient gets an email when you confirm or cancel.|Anfragen von der Website. Bei Bestätigung oder Absage geht eine E-Mail raus.
Password code for a patient account|Passwort-Code für ein Patientenkonto
For patients who forgot their password and cannot use the email link. Check who the person is first: ask for an ID, or call them back on the number you know.|Für alle, die ihr Passwort vergessen haben und den Link per E-Mail nicht nutzen können. Prüfen Sie zuerst, wer die Person ist: Ausweis zeigen lassen oder unter der bekannten Nummer zurückrufen.
Email of the account|E-Mail-Adresse des Kontos
I have checked who the person is|Ich habe geprüft, wer die Person ist
Create code|Code erstellen
Shown only now. Valid once, for {0} minutes. The patient enters it at {1}/account under "Forgot your password?".|Wird nur jetzt angezeigt. Gilt einmal und {0} Minuten lang. Eingeben unter {1}/account bei „Passwort vergessen?“.
Email is not set up at this clinic.|E-Mail ist in dieser Praxis nicht eingerichtet.
There is nothing left to tell about this appointment.|Zu diesem Termin gibt es nichts mehr mitzuteilen.
There is no email address for this appointment.|Zu diesem Termin gibt es keine E-Mail-Adresse.
This cannot be sent right now. Check the address, or try again in a minute.|Das lässt sich gerade nicht verschicken. Prüfen Sie die Adresse oder versuchen Sie es in einer Minute noch einmal.
Check who the person is first.|Prüfen Sie zuerst, wer die Person ist.
There is no patient account with this email at your clinic.|In Ihrer Praxis gibt es kein Patientenkonto mit dieser E-Mail-Adresse.
Patient link|Link für Patient/in
Patient name|Vor- und Nachname
Patient opted out|Widerspruch liegt vor
Patient opts out of health information exchange|Widerspruch gegen den elektronischen Datenaustausch
Patient records need a second step when you sign in: a code from an authenticator app on your phone, for example Google Authenticator or Microsoft Authenticator.|Für Patientenakten ist beim Anmelden ein zweiter Schritt nötig: ein Code aus einer Authenticator-App auf Ihrem Telefon, zum Beispiel Google Authenticator oder Microsoft Authenticator.
Patients|Akten
Patients can book this online|Online buchbar
Patients without an appointment can reach you|Auch ohne Termin erreichbar
People who want an earlier time. Call them, agree on a time and book it here.|Hier stehen alle, die einen früheren Termin möchten. Rufen Sie an, vereinbaren Sie eine Zeit und tragen Sie sie hier ein.
Performed by|Durchgeführt von
Personal details|Persönliche Angaben
Phone|Telefon
Plan|Tarif
Please check first: |Bitte zuerst prüfen: 
Please fill in all required fields.|Bitte füllen Sie alle Pflichtfelder aus.
Preferred language|Bevorzugte Sprache
Preparation only: messages are drafted and checked here, but nothing is sent to NABIDH yet.|Nur Vorbereitung: Nachrichten werden hier entworfen und geprüft, aber noch nicht an NABIDH gesendet.
Prescribe|Verordnen
Prescribed. |Verordnet. 
Prescribed. No alerts.|Verordnet. Keine Warnungen.
Presenting complaint:\n\nHistory:\n\nExamination:\n\nAssessment:\n\nPlan:\n|Beschwerden:\n\nAnamnese:\n\nUntersuchung:\n\nBeurteilung:\n\nProcedere:\n
Price in euros (empty: not shown)|Preis in Euro (leer: wird nicht angezeigt)
Print or save as PDF|Drucken oder als PDF speichern
Priority|Dringlichkeit
Private patients only: this video service is not certified under Annex 31b BMV-Ä and must not be billed to statutory health insurance.|Nur für Privatpatienten und Selbstzahler: Dieser Videodienst ist nicht nach Anlage 31b BMV-Ä zertifiziert und darf nicht mit der gesetzlichen Krankenversicherung abgerechnet werden.
Private to the author.|Nur für die verfassende Person sichtbar.
Procedure|Eingriff
Procedures|Eingriffe
Product|Produkt
Public profile|Öffentliches Profil
Public profile of {0}|Öffentliches Profil von {0}
QR code for the authenticator app|QR-Code für die Authenticator-App
Questionnaire|Fragebogen
Questionnaires from the patient|Fragebögen
Reaction|Reaktion
Reason|Grund
Reason for emergency access|Grund für den Notfallzugriff
Reason for overriding a safety alert|Begründung, falls eine Warnung übergangen wird
Received|Eingegangen
Recipient and address|Empfänger und Anschrift
Record|Akte
Record (MRN)|Akte (Aktennummer)
Record consent|Einwilligung erfassen
Record vitals|Vitalwerte erfassen
Reference|Referenz
Refused|Abgelehnt
Refused access and failed logins|Verweigerte Zugriffe und Fehlanmeldungen
Register|Anlegen
Register patient|Akte anlegen
Registered with MRN {0}|Angelegt mit Aktennummer {0}
Rejoin call|Zurück ins Gespräch
Relative, or topic such as tobacco|Angehörige Person oder Thema, z. B. Tabak
Remove|Entfernen
Remove this person from the waiting list?|Diese Person von der Warteliste entfernen?
Report|Befund
Requests from the website. No email or text message is sent: call or write to the patient, then confirm here.|Anfragen von der Website. Es wird keine E-Mail oder SMS verschickt: Rufen Sie an oder schreiben Sie, dann bestätigen Sie hier.
Reset two-step login|Zwei-Schritt-Anmeldung zurücksetzen
Reset two-step login for {0}? Make sure it is really them who asked.|Zwei-Schritt-Anmeldung für {0} zurücksetzen? Vergewissern Sie sich, dass die Bitte wirklich von dieser Person kommt.
Reset. They set it up again at the next sign-in.|Zurückgesetzt. Bei der nächsten Anmeldung wird sie neu eingerichtet.
Respiratory rate (/min)|Atemfrequenz (/min)
Responds to pain|Reagiert auf Schmerz
Responds to voice|Reagiert auf Ansprache
Restrict this record to the care team|Akte auf das Behandlungsteam beschränken
Restricted|Eingeschränkt
Restricted record|Eingeschränkte Akte
Restricted records|Eingeschränkte Akten
Result|Ergebnis
Result saved|Befund gespeichert
Results to review ({0})|Befunde zu prüfen ({0})
Review|Prüfen
Reviewed|Geprüft
Role|Rolle
Route|Verabreichung
Safety check|Sicherheitsprüfung
Safety number:|Sicherheitsnummer:
Save|Speichern
Save and sign|Speichern und unterzeichnen
Save draft|Entwurf speichern
Save result|Befund speichern
Save review|Prüfung speichern
Save vitals|Vitalwerte speichern
Save working hours|Sprechzeiten speichern
Saved|Gespeichert
Saved. NEWS2 not scored.|Gespeichert. NEWS2 nicht berechnet.
Saved. NEWS2 {0} ({1} risk)|Gespeichert. NEWS2 {0} (Risiko: {1})
Search|Suchen
Search patients|Akten durchsuchen
Send|Senden
Serial|Seriennr.
Serial number|Seriennummer
Set up two-step login|Zwei-Schritt-Anmeldung einrichten
Severity|Schweregrad
Sex|Geschlecht
Share screen|Bildschirm teilen
Shortcut, one word|Kürzel, ein Wort
Show|Anzeigen
Sign addendum|Nachtrag unterzeichnen
Sign in|Anmelden
Sign out|Abmelden
Sign this note? Signed notes cannot be changed.|Diese Notiz unterzeichnen? Danach kann sie nicht mehr geändert werden.
Signed|Unterzeichnet
Since|Seit
Since {0}|Seit {0}
Site|Stelle
Situation:\n\nObservation:\n\nCare given:\n\nHandover:\n|Situation:\n\nBeobachtung:\n\nPflegemaßnahmen:\n\nÜbergabe:\n
Someone is in the waiting room|Jemand ist im Wartezimmer
Something went wrong.|Etwas ist schiefgegangen.
SpO2 (%)|SpO2 (%)
Staff|Team
Staff member|Teammitglied
Staff only|Nur intern
Start a visit|Besuch beginnen
Start a visit first. Prescriptions belong to a visit.|Beginnen Sie zuerst einen Besuch. Verordnungen gehören zu einem Besuch.
Start visit|Besuch beginnen
Started|Begonnen
State|Stand
Status|Status
Stop|Absetzen
Stop medicine|Arzneimittel absetzen
Stop sharing|Teilen beenden
Stop taking requests|Nicht mehr annehmen
Stopped|Abgesetzt
Subject|Betreff
Subjective:\n\nObjective:\n\nAssessment:\n\nPlan:\n|Subjektiv:\n\nObjektiv:\n\nBeurteilung:\n\nProcedere:\n
Substance|Substanz
Supplemental oxygen|Sauerstoffgabe
Systolic (mmHg)|Systolisch (mmHg)
Take requests|Ohne Termin annehmen
Telehealth only: identity checked and consent given for this visit|Nur bei Video: Identität geprüft und Einwilligung für diesen Besuch erteilt
Temperature (°C)|Temperatur (°C)
Test|Untersuchung
Text|Text
Text modules|Textbausteine
The consultation has ended|Das Gespräch ist beendet
The draft is put together from this record. Read it and complete it before you finish it.|Der Entwurf wird aus dieser Akte zusammengestellt. Lesen und ergänzen Sie ihn, bevor Sie ihn abschließen.
The interaction database covers 21 medicines. Anything else is reported as not checked.|Die Wechselwirkungsprüfung kennt 21 Arzneimittel. Alles andere wird als nicht geprüft gemeldet.
The other side has left.|Die andere Seite hat das Gespräch verlassen.
The password needs at least 12 characters.|Das Passwort braucht mindestens 12 Zeichen.
The server did not answer properly.|Der Server hat nicht richtig geantwortet.
This is a different person, register anyway|Das ist eine andere Person, trotzdem anlegen
This time is free now. {0} on the waiting list could take it.|Diese Zeit ist jetzt frei. Auf der Warteliste passt sie für {0}.
Time|Uhrzeit
To|Bis
To review|Zu prüfen
Turn camera off|Kamera aus
Turn camera on|Kamera an
Turn on|Einschalten
Two-step login|Zwei-Schritt-Anmeldung
Type|Art
Type # and the shortcut in a note or letter, then a space. The text replaces it. Shared by the whole clinic, so never store patient data here.|Tippen Sie in Notiz oder Brief # und das Kürzel, dann ein Leerzeichen. Der Text ersetzt es. Alle in der Praxis sehen die Bausteine, speichern Sie hier also nie Patientendaten.
Undo|Rückgängig
Unit|Einheit
Unmute microphone|Mikrofon an
Unsigned draft of a colleague.|Nicht unterzeichneter Entwurf einer anderen Person.
Unsigned notes ({0})|Nicht unterzeichnete Notizen ({0})
Use this private link to see, move or cancel it, to answer the questionnaire and to join a video consultation:|Mit diesem privaten Link können Sie ihn ansehen, verschieben oder absagen, den Fragebogen beantworten und an einer Videosprechstunde teilnehmen:
Used on|Verwendet am
Vaccinations|Impfungen
Vaccine|Impfstoff
Valid from|Gültig ab
Valid until|Gültig bis
Value|Wert
Video|Video
Video consultations|Videosprechstunde
Visit|Besuch
Visit finished|Besuch abgeschlossen
Visit started|Besuch begonnen
Visit type|Terminart
Visit types|Terminarten
Visits|Besuche
Waiting for review|Wartet auf Prüfung
Waiting list|Warteliste
Waiting room ({0})|Wartezimmer ({0})
Week|Woche
Weekday|Wochentag
Weight (kg)|Gewicht (kg)
When|Wann
Where|Wo
Who|Wer
Withdraw entry|Eintrag zurückziehen
Without appointment|Ohne Termin
Working hours|Sprechzeiten
Yes|Ja
You|Sie
You were signed out because nothing happened for a while.|Sie wurden abgemeldet, weil länger nichts passiert ist.
You will be signed out in a minute. Move on to stay signed in.|Sie werden in einer Minute abgemeldet. Arbeiten Sie weiter, um angemeldet zu bleiben.
Your appointment with {0}: {1}, {2}|Ihr Termin bei {0}: {1}, {2} Uhr
Your personal link:|Ihr persönlicher Link:
Your recovery codes|Ihre Wiederherstellungscodes
Your session has ended. Please sign in again.|Ihre Sitzung ist beendet. Bitte melden Sie sich erneut an.
for {0}|für {0}
from {0}|ab {0}
given here|hier verabreicht
lot {0}|Charge {0}
no phone|kein Telefon
opened {0}|öffnete {0}
reported|berichtet
since {0}|seit {0}
thank you for referring {0} {1}, born {2}.|vielen Dank für die Überweisung von {0} {1}, geboren am {2}.
until {0}|bis {0}
{0} appointments fall into this time. They stay booked until you move them.|{0} Termine liegen in dieser Zeit. Sie bleiben bestehen, bis Sie sie verschieben.
{0} booked|{0} eingetragen
{0} found|{0} gefunden
{0} {1}, born {2}|{0} {1}, geboren am {2}
{0}, born {1} ({2}), {3}|{0}, geboren {1} ({2}), {3}
{0}, {1} recorded actions|{0}, {1} protokollierte Aktionen
{0}, {1}, born {2}|{0}, {1}, geboren {2}
New|Neu
Confirmed|Bestätigt
In the waiting room|Im Wartezimmer
Cancelled|Abgesagt
Reason for visit|Anlass
Known illnesses|Bekannte Erkrankungen
Operations|Operationen
Blood thinners|Blutverdünner
Smoking|Rauchen
Possible pregnancy|Mögliche Schwangerschaft
Other|Sonstiges
Overview|Übersicht
Background|Vorgeschichte
Vitals|Vitalwerte
Orders|Anforderungen
Implants|Implantate
Privacy|Datenschutz
Admin|Administration
Physician|Ärztin/Arzt
Nurse|Pflege
Reception|Empfang
Auditor|Datenschutzprüfung
Consultation|Konsultation
Progress|Verlauf
Operative|Operation
Nursing|Pflege
Discharge|Entlassung
Psychotherapy|Psychotherapie
Addendum|Nachtrag
Draft|Entwurf
Family|Familie
Social|Sozial
Given|Verabreicht
Granted|Erteilt
Withdrawn|Widerrufen
Implant|Implantat
Injectable|Injektion
Stapler|Klammernahtgerät
Mesh|Netz
Justified|Berechtigt
Not justified|Nicht berechtigt
Lab|Labor
Imaging|Bildgebung
Referral|Überweisung
Low|Niedrig
Low-medium|Niedrig bis mittel
Medium|Mittel
High|Hoch
Abnormal|Auffällig
Male|Männlich
Female|Weiblich
Unknown|Unbekannt
Mild|Leicht
Moderate|Mäßig
Severe|Schwer
Outpatient|Ambulant
Telehealth|Video
Inpatient|Stationär
Follow up|Nachsorge
Routine|Routine
Urgent|Dringend
Stat|Sofort
Treatment|Behandlung
Photography|Fotografie
Recording|Aufzeichnung
Cross border sharing|Weitergabe ins Ausland
Marketing|Werbung
Written|Schriftlich
Electronic|Elektronisch
Verbal|Mündlich
Active|Aktiv
Resolved|Abgeklungen
Finished|Abgeschlossen
Resulted|Befund da
Alert|Wach
Unresponsive|Nicht ansprechbar
Oral|Oral
Subcutaneous|Subkutan
Intramuscular|Intramuskulär
Intravenous|Intravenös
Topical|Lokal
Inhaled|Inhalativ
Rectal|Rektal
Ophthalmic|Am Auge
Systolic BP|Blutdruck systolisch
Diastolic BP|Blutdruck diastolisch
Heart rate|Herzfrequenz
Respiratory rate|Atemfrequenz
Temperature|Temperatur
Weight|Gewicht
Height|Größe
Consciousness (ACVPU)|Bewusstsein (ACVPU)
yes|ja
no|nein
alert|wach
confused|verwirrt
voice|auf Ansprache
pain|auf Schmerz
unresponsive|nicht ansprechbar
View|Ansehen
Create|Anlegen
Update|Ändern
Sign|Unterzeichnen
Withdraw|Zurückziehen
Login|Anmeldung
Logout|Abmeldung
Login failed|Anmeldung fehlgeschlagen
Access denied|Zugriff verweigert
Break glass|Notfallzugriff
Chart|Akte
Demographics|Stammdaten
Bookings|Termine
Booking|Termin
Video requests|Video-Wartezimmer
Video request|Videosprechstunde
Worklist|Aufgabenliste
Letter|Brief
Recorded allergy: {0}.|Erfasste Allergie: {0}.
Already prescribed: {0}.|Bereits verordnet: {0}.
Interactions NOT checked for: {0}. Not in the interaction database.|Wechselwirkungen NICHT geprüft für: {0}. Nicht in der Datenbank enthalten.
Allergy status has not been recorded for this patient.|Der Allergiestatus wurde noch nicht erfasst.
Controlled medicine in a telehealth visit.|Betäubungsmittel in einer Videosprechstunde.
Something went wrong. Nothing was saved.|Etwas ist schiefgegangen. Es wurde nichts gespeichert.
A date lies in the future.|Ein Datum liegt in der Zukunft.
Please enter a valid date.|Bitte geben Sie ein gültiges Datum ein.
Please enter a valid time.|Bitte geben Sie eine gültige Uhrzeit ein.
Please choose one of the options.|Bitte wählen Sie eine der Möglichkeiten.
One of the texts is too long.|Ein Text ist zu lang.
The ID number has the wrong format.|Die Ausweisnummer hat das falsche Format.
{0} must be between {1} and {2}.|{0} muss zwischen {1} und {2} liegen.
A patient with this ID number is already registered.|Zu dieser Ausweisnummer gibt es schon eine Akte.
A series has 1 to 20 appointments, 1 to 365 days apart.|Eine Serie hat 1 bis 20 Termine im Abstand von 1 bis 365 Tagen.
A shortcut is one word made of letters and digits.|Ein Kürzel ist ein Wort aus Buchstaben und Ziffern.
A similar patient with the same birth date exists.|Es gibt eine ähnliche Akte mit demselben Geburtsdatum.
Addenda can only be added to a signed note.|Nachträge sind nur zu unterzeichneten Notizen möglich.
Already reviewed.|Bereits geprüft.
Already stopped.|Bereits abgesetzt.
Already withdrawn.|Bereits zurückgezogen.
Another admin has to reset yours, or use a recovery code.|Ein anderer Administrator muss Ihre zurücksetzen, oder nutzen Sie einen Wiederherstellungscode.
Another doctor took this request, or the patient left.|Jemand anderes hat das Gespräch übernommen, oder das Wartezimmer wurde verlassen.
Another patient already has this ID number.|Diese Ausweisnummer gehört schon zu einer anderen Akte.
Another staff member already has this profile.|Dieses Profil ist schon einem anderen Teammitglied zugeordnet.
Booking not found.|Termin nicht gefunden.
Choose an active physician or nurse.|Wählen Sie eine aktive ärztliche oder pflegerische Person.
Diastolic pressure must be lower than systolic.|Der diastolische Druck muss unter dem systolischen liegen.
Doctor not found.|Praxisprofil nicht gefunden.
Email or password is wrong, or the account is locked for a few minutes.|E-Mail oder Passwort ist falsch, oder das Konto ist für einige Minuten gesperrt.
Enter at least one value.|Geben Sie mindestens einen Wert ein.
Enter the code from your authenticator app.|Geben Sie den Code aus Ihrer Authenticator-App ein.
Enter values or a report.|Geben Sie Werte oder einen Befundtext ein.
No open call with this patient.|Kein laufendes Gespräch.
Not possible with emergency access.|Mit Notfallzugriff nicht möglich.
Only physicians can have a public profile.|Nur Ärztinnen und Ärzte können ein öffentliches Profil haben.
Only the author can add to this note.|Nur die verfassende Person kann diese Notiz ergänzen.
Only the author can change or sign this note.|Nur die verfassende Person kann diese Notiz ändern oder unterzeichnen.
Open a visit first. Prescriptions belong to a visit.|Beginnen Sie zuerst einen Besuch. Verordnungen gehören zu einem Besuch.
Patient not found.|Akte nicht gefunden.
Please describe the reason (at least 10 characters).|Bitte beschreiben Sie den Grund (mindestens 10 Zeichen).
Please sign in.|Bitte melden Sie sich an.
Record not found.|Eintrag nicht gefunden.
Safety alerts need a documented reason (at least 10 characters).|Um eine Sicherheitswarnung zu übergehen, ist eine Begründung nötig (mindestens 10 Zeichen).
Set up two-step login first.|Richten Sie zuerst die Zwei-Schritt-Anmeldung ein.
Sign all notes of this visit first.|Unterzeichnen Sie zuerst alle Notizen dieses Besuchs.
Staff member not found.|Teammitglied nicht gefunden.
Start the setup again.|Beginnen Sie die Einrichtung von vorn.
Telehealth needs the patient's consent and an identity check for every visit.|Ein Videobesuch braucht jedes Mal eine Einwilligung und eine Identitätsprüfung.
That code is wrong or was already used. Wait for the next one.|Der Code ist falsch oder wurde schon benutzt. Warten Sie auf den nächsten.
That code is wrong. Check the clock of your phone and try the next code.|Der Code ist falsch. Prüfen Sie die Uhrzeit Ihres Telefons und versuchen Sie den nächsten Code.
That email is already used.|Diese E-Mail wird schon verwendet.
That visit does not belong to this patient.|Dieser Besuch gehört zu einer anderen Akte.
That visit is already finished.|Dieser Besuch ist bereits abgeschlossen.
The appointment must end before midnight.|Der Termin muss vor Mitternacht enden.
The call has ended.|Das Gespräch ist beendet.
The current password is wrong.|Das aktuelle Passwort ist falsch.
The date is in the past.|Das Datum liegt in der Vergangenheit.
The last day must not be before the first day.|Der letzte Tag darf nicht vor dem ersten liegen.
There is no result waiting for review.|Es wartet kein Befund auf Prüfung.
This appointment can no longer be changed.|Dieser Termin kann nicht mehr geändert werden.
This appointment was changed in the meantime. Please reload.|Dieser Termin wurde inzwischen geändert. Bitte neu laden.
This booking was cancelled.|Dieser Termin wurde abgesagt.
This diagnosis is not active.|Diese Diagnose ist nicht aktiv.
This note is signed. Add an addendum instead.|Diese Notiz ist unterzeichnet. Schreiben Sie einen Nachtrag.
This note was changed in another window. Reload before saving.|Diese Notiz wurde in einem anderen Fenster geändert. Laden Sie neu, bevor Sie speichern.
This note was changed in another window. Reload before signing.|Diese Notiz wurde in einem anderen Fenster geändert. Laden Sie neu, bevor Sie unterzeichnen.
This order already has a result.|Zu dieser Anforderung gibt es schon einen Befund.
This patient has recorded allergies.|In dieser Akte sind Allergien erfasst.
This prescription is not allowed.|Diese Verordnung ist nicht zulässig.
This record is restricted to the care team.|Diese Akte ist auf das Behandlungsteam beschränkt.
This record is restricted. The clinician must already be on the care team.|Diese Akte ist eingeschränkt. Die behandelnde Person muss schon zum Behandlungsteam gehören.
This service is not set up yet.|Dieser Dienst ist noch nicht eingerichtet.
This time has just been taken. Please choose another one.|Diese Zeit ist belegt. Bitte wählen Sie eine andere.
Two-step login is already on. An admin can reset it.|Die Zwei-Schritt-Anmeldung ist schon aktiv. Ein Administrator kann sie zurücksetzen.
Working hours must end after they start.|Sprechzeiten müssen nach ihrem Beginn enden.
Working hours on one day must not overlap.|Sprechzeiten an einem Tag dürfen sich nicht überschneiden.
You cannot deactivate your own account.|Sie können Ihr eigenes Konto nicht deaktivieren.
Your role does not allow this.|Ihre Rolle erlaubt das nicht.
cvx is a number with up to three digits.|Der CVX-Code ist eine Zahl mit bis zu drei Stellen.
durationDays must be a whole number from 1 to 365.|Die Dauer muss eine ganze Zahl von 1 bis 365 Tagen sein.
email is not valid.|Die E-Mail-Adresse ist ungültig.
icd10 is not a valid ICD-10 code, for example E11.9.|Das ist kein gültiger ICD-10-Code, Beispiel: E11.9.
icd10 is not a valid ICD-10 code, for example E66.01.|Das ist kein gültiger ICD-10-Code, Beispiel: E66.01.
licenseNo is required for physicians.|Für Ärztinnen und Ärzte ist die Approbationsnummer nötig.
loinc is not a valid LOINC code, for example 718-7.|Das ist kein gültiger LOINC-Code, Beispiel: 718-7.
lot is required for a vaccine given here.|Für hier verabreichte Impfungen ist die Charge nötig.
minutes must be a whole number from 5 to 480.|Die Dauer muss eine ganze Zahl von 5 bis 480 Minuten sein.
nationality must be a two-letter country code.|Die Staatsangehörigkeit besteht aus zwei Buchstaben.
price must be a whole number of euros.|Der Preis muss ein ganzer Eurobetrag sein.
validTo is before validFrom.|„Gültig bis“ liegt vor „Gültig ab“.
VIP: always restricted, and nothing goes to the health information exchange|VIP: immer eingeschränkt, und nichts geht in den elektronischen Datenaustausch
Data protection|Datenschutz
Data given to others|Weitergabe an Dritte
Record here when data leaves the clinic for another reason than treatment, payment or running the clinic, for example to an authority. Entries cannot be changed.|Tragen Sie hier ein, wenn Daten aus einem anderen Grund als Behandlung, Abrechnung oder Praxisbetrieb weitergegeben werden, zum Beispiel an eine Behörde. Einträge können nicht geändert werden.
Nothing recorded in the last six years.|In den letzten sechs Jahren nichts eingetragen.
Recipient|Empfänger
What was shared|Was wurde weitergegeben
Purpose|Zweck
Show list|Liste anzeigen
Add entry|Eintrag hinzufügen
Overdue|Überfällig
OK|In Ordnung
To do|Offen
Proof of the regular duties under the HIPAA Security Rule. Entries cannot be changed or deleted. This page alone does not make the clinic compliant.|Nachweise der regelmäßigen Pflichten nach der HIPAA Security Rule. Einträge können nicht geändert oder gelöscht werden. Diese Seite allein macht die Praxis nicht konform.
Checked by the system|Vom System geprüft
Access log is unchanged|Zugriffsprotokoll ist unverändert
Access log has a second copy|Zugriffsprotokoll hat eine zweite Kopie
Everyone uses two-step login|Alle nutzen die Zwei-Schritt-Anmeldung
All emergency access is reviewed|Alle Notfallzugriffe sind geprüft
No account unused for 90 days|Kein Konto seit 90 Tagen ungenutzt
Security incidents|Sicherheitsvorfälle
No incidents recorded.|Keine Vorfälle eingetragen.
Record incident|Vorfall eintragen
Regular duties|Regelmäßige Pflichten
last on {0}, next by {1}|zuletzt am {0}, wieder bis {1}
every {0} days|alle {0} Tage
Entries ({0})|Einträge ({0})
Security officer named|Verantwortliche Person benannt
Write down who is responsible.|Halten Sie fest, wer verantwortlich ist.
Risk analysis|Risikoanalyse
What could happen to patient data, and how likely is it?|Was könnte mit Patientendaten passieren, und wie wahrscheinlich ist das?
Measures against the risks|Maßnahmen gegen die Risiken
What was done about each risk?|Was wurde gegen jedes Risiko getan?
Written rules|Schriftliche Regeln
Access, passwords, devices, leaving staff and sanctions.|Zugriff, Passwörter, Geräte, ausscheidende Mitarbeitende und Konsequenzen.
Staff training|Schulung des Teams
Who was trained, and on what?|Wer wurde wozu geschult?
Contracts with service providers|Verträge mit Dienstleistern
Hosting, email, video relay: is there a signed contract for each?|Hosting, E-Mail, Video-Relay: Gibt es für jeden einen unterschriebenen Vertrag?
Access log checked|Zugriffsprotokoll geprüft
Look for access without a reason and for failed logins.|Achten Sie auf Zugriffe ohne Anlass und auf Fehlanmeldungen.
Staff access checked|Zugänge des Teams geprüft
Does everyone still need their account and role?|Brauchen alle noch ihr Konto und ihre Rolle?
Backup restored as a test|Sicherung testweise zurückgespielt
Which backup, and was the data complete?|Welche Sicherung, und waren die Daten vollständig?
Emergency plan|Notfallplan
How does the clinic work when the system is down?|Wie arbeitet die Praxis, wenn das System ausfällt?
Yearly evaluation|Jährliche Bewertung
Do the rules still fit the way you work?|Passen die Regeln noch zur Arbeitsweise?
Security incident|Sicherheitsvorfall
What happened, who was affected, what was done, who was informed?|Was ist passiert, wer war betroffen, was wurde getan, wer wurde informiert?
Compliance|Nachweise Datenschutz
Disclosure|Weitergabe an Dritte
Disclosures|Weitergaben an Dritte
Nothing recorded yet|Noch nichts eingetragen
Vital signs ({0}): |Vitalwerte ({0}): 
Questionnaire ({0}, answered by the patient):|Fragebogen ({0}, vom Patienten ausgefüllt):
Last note ({0}, {1}):|Letzte Notiz ({0}, {1}):
Finish the running recording first.|Beenden Sie zuerst die laufende Aufnahme.
Presenting complaint|Beschwerden
Medical history|Anamnese
Current medication|Aktuelle Medikation
Findings|Befund
Assessment|Beurteilung
Plan and follow-up|Procedere
Subjective|Subjektiv
Objective|Objektiv
Indication|Indikation
Procedure performed|Eingriff
Team|Team
Anaesthesia|Anästhesie
Technique|Operationstechnik
Implants and batches|Implantate und Chargen
Blood loss and complications|Blutverlust und Komplikationen
Post-operative orders|Postoperative Anordnungen
Situation|Situation
Observation|Beobachtung
Care given|Pflegemaßnahmen
Handover|Übergabe
Discharge diagnosis|Entlassdiagnose
Procedure and course|Eingriff und Verlauf
Medication at discharge|Entlassmedikation
Wound and activity advice|Wundpflege und Belastung
Warning signs and who to call|Warnzeichen und Ansprechpartner
Flight and travel advice|Flug- und Reiseempfehlung
Aftercare|Nachsorge
Not assigned|Nicht zugeordnet
by video only|nur per Video
A recording is not finished. Sign out and discard it?|Eine Aufnahme ist noch nicht fertig. Abmelden und die Aufnahme verwerfen?
Not everything could be saved. Sign out anyway?|Es konnte nicht alles gespeichert werden. Trotzdem abmelden?
Discard this recording?|Diese Aufnahme verwerfen?
Pause|Pause
Finish and convert|Beenden und umwandeln
Consent withdrawn|Zustimmung widerrufen
Discard|Verwerfen
Paused|Angehalten
Continue recording|Weiter aufnehmen
Try again|Erneut versuchen
Discard the recording and note that the consent was withdrawn?|Aufnahme verwerfen und den Widerruf der Zustimmung vermerken?
Recording discarded, withdrawal noted|Aufnahme verworfen, Widerruf vermerkt
Turning speech into text…|Sprache wird in Text umgewandelt…
No speech was recognised.|Es wurde keine Sprache erkannt.
The spoken text was added. Please read it.|Der gesprochene Text wurde eingefügt. Bitte lesen Sie ihn durch.
The microphone was disconnected. The recording up to that point is used.|Das Mikrofon wurde getrennt. Die Aufnahme bis dahin wird verwendet.
The longest recording time is reached.|Die längste Aufnahmezeit ist erreicht.
Your text|Ihr Text
Not saved yet|Noch nicht gespeichert
Move this text to the right place or leave it here.|Verschieben Sie diesen Text an die richtige Stelle oder lassen Sie ihn hier.
Replace the sections on the right? Changes you made there are lost, your own text stays.|Die Abschnitte im Entwurf ersetzen? Ihre Änderungen dort gehen verloren, Ihr eigener Text bleibt.
Draft from a service. It can be wrong.|Entwurf eines Dienstes. Er kann falsch sein.
Compare it with your text on the left before you take it over. The marks below are found by simple rules and are not complete.|Vergleichen Sie ihn mit Ihrem Text, bevor Sie ihn übernehmen. Die Hinweise unten stammen aus einfachen Regeln und sind nicht vollständig.
was not in your text|stand nicht in Ihrem Text
is in your text but not in the draft|steht in Ihrem Text, aber nicht im Entwurf
What was sent to the service|Was an den Dienst gesendet wurde
I have compared the whole draft with my text and what I know of the visit.|Ich habe den ganzen Entwurf mit meinem Text und meiner Kenntnis des Besuchs verglichen.
Draft ready. Please check it.|Der Entwurf ist fertig. Bitte prüfen Sie ihn.
Taken over as an unsigned note. Read it below and sign it.|Als nicht unterzeichnete Notiz übernommen. Lesen Sie sie unten und unterzeichnen Sie sie.
Delete this draft and your text?|Diesen Entwurf und Ihren Text löschen?
Template for|Vorlage für
Insert template…|Vorlage einsetzen…
Insert vital signs|Vitalwerte einsetzen
Insert questionnaire|Fragebogen einsetzen
Insert last note|Letzte Notiz einsetzen
Sort into sections|In Abschnitte sortieren
The service is working…|Der Dienst arbeitet…
Sort with the service|Mit dem Dienst sortieren
Spoken language|Gesprochene Sprache
Start recording|Aufnahme starten
Dictate or record the conversation|Diktieren oder Gespräch aufnehmen
Recording without consent can be a criminal offence (in Germany § 201 StGB). The sound is not stored here. It may contain names: they cannot be taken out of the sound before sending.|Eine Aufnahme ohne Zustimmung kann strafbar sein (in Deutschland § 201 StGB). Der Ton wird hier nicht gespeichert. Er kann Namen enthalten: Sie lassen sich vor dem Senden nicht aus dem Ton entfernen.
Write as you like. Headings such as "Findings:" or "Plan:" are recognised, everything else is sorted by typical words or stays under "Not assigned". Nothing is left out.|Schreiben Sie, wie Sie möchten. Überschriften wie „Befund:“ oder „Procedere:“ werden erkannt, alles andere wird nach typischen Wörtern sortiert oder bleibt unter „Nicht zugeordnet“. Nichts wird weggelassen.
Quick phrase: type # and your shortcut, then a space.|Kurztext: # und Ihr Kürzel tippen, dann ein Leerzeichen.
Note draft|Notizentwurf
Take over as unsigned note|Als nicht unterzeichnete Notiz übernehmen
Delete draft|Entwurf löschen
Write freely|Frei schreiben
Write freely and sort into sections|Frei schreiben und in Abschnitte sortieren
Delete this text?|Diesen Text löschen?
Type of visit|Art des Besuchs
Save quick phrase|Kurztext speichern
Save template|Vorlage speichern
My quick phrases|Meine Kurztexte
Only for you. If a shortcut exists in both lists, yours is used. Never store patient data here.|Nur für Sie. Gibt es ein Kürzel in beiden Listen, gilt Ihres. Speichern Sie hier nie Patientendaten.
My templates for notes|Meine Vorlagen für Notizen
Headings with a colon become the sections of the note.|Überschriften mit Doppelpunkt werden zu Abschnitten der Notiz.
own template|eigene Vorlage
Speech to text|Sprache zu Text
Sorting text with a service|Text mit einem Dienst sortieren
The recording is sent to this service and comes back as text. The sound can contain names.|Die Aufnahme geht an diesen Dienst und kommt als Text zurück. Der Ton kann Namen enthalten.
The text is sent without the name, birth date and numbers we hold. Misspelled names and other details in the text can remain.|Der Text wird ohne die hier gespeicherten Namen, Geburtsdaten und Nummern gesendet. Falsch geschriebene Namen und andere Angaben im Text können bleiben.
Not set up on the server|Auf dem Server nicht eingerichtet
Switched on|Eingeschaltet
Switched off|Ausgeschaltet
The address or model on the server has changed. Confirm the contract again.|Adresse oder Modell auf dem Server haben sich geändert. Bestätigen Sie den Vertrag erneut.
Address:|Adresse:
model:|Modell:
Switch off|Ausschalten
Contract partner|Vertragspartner
Date of the contract|Datum des Vertrags
A data processing contract with this provider is signed, and it covers professional secrecy.|Mit diesem Anbieter ist ein Vertrag zur Auftragsverarbeitung unterschrieben, der auch die Schweigepflicht regelt.
Switch on|Einschalten
Writing aids for notes|Schreibhilfen für Notizen
Optional and off by default. Writing freely, quick phrases and templates work without them. These services have not been clinically evaluated: whoever signs a note checks it.|Freiwillig und zunächst ausgeschaltet. Freies Schreiben, Kurztexte und Vorlagen funktionieren auch ohne. Diese Dienste sind nicht klinisch geprüft: Wer eine Notiz unterzeichnet, prüft sie.
Places to check ({0} open)|Stellen zum Prüfen ({0} offen)
not found like this in your text ({0})|so nicht in Ihrem Text gefunden ({0})
Draft ready. Personal details taken out before sending: {0}|Der Entwurf ist fertig. Vor dem Senden entfernte persönliche Angaben: {0}
Some words of your text are not in the note: {0}. Take it over anyway?|Einige Wörter Ihres Textes fehlen in der Notiz: {0}. Trotzdem übernehmen?
The patient and everyone else in the room agreed to this recording and to sending the sound to {0}.|Der Patient und alle anderen im Raum haben dieser Aufnahme und dem Senden des Tons an {0} zugestimmt.
Draft from {0}|Entwurf vom {0}
Unfinished note drafts ({0})|Angefangene Notizentwürfe ({0})
Contract with {0} of {1}, confirmed by {2}, {3}|Vertrag mit {0} vom {1}, bestätigt von {2}, {3}
Written with a drafting aid: {0}|Mit Schreibhilfe erstellt: {0}
No recording during a video consultation.|Während einer Videosprechstunde ist keine Aufnahme möglich.
This browser cannot record sound.|Dieser Browser kann keinen Ton aufnehmen.
The recording was stopped.|Die Aufnahme wurde beendet.
Write or dictate something first.|Schreiben oder diktieren Sie zuerst etwas.
Sort the text first.|Sortieren Sie den Text zuerst.
Look at every marked place and tick it.|Sehen Sie sich jede markierte Stelle an und haken Sie sie ab.
Compare the draft with your text and confirm that you did.|Vergleichen Sie den Entwurf mit Ihrem Text und bestätigen Sie das.
The microphone is blocked. Allow it in your browser, then try again.|Das Mikrofon ist gesperrt. Erlauben Sie es im Browser und versuchen Sie es erneut.
No microphone was found.|Es wurde kein Mikrofon gefunden.
The microphone is used by another program.|Das Mikrofon wird von einem anderen Programm benutzt.
The microphone could not be started.|Das Mikrofon konnte nicht gestartet werden.
Figure|Zahl
Dose or amount|Menge
Negation|Verneinung
Statement|Aussage
Code removed|Code entfernt
speech to text|Sprache zu Text
sorting by a service|Sortieren durch einen Dienst
sorting by rules|Sortieren nach Regeln
This service is not set up on the server.|Dieser Dienst ist auf dem Server nicht eingerichtet.
Confirm the data processing contract first.|Bestätigen Sie zuerst den Vertrag zur Auftragsverarbeitung.
This service is not switched on.|Dieser Dienst ist nicht eingeschaltet.
Nothing is sent to a service for VIP patients.|Bei VIP-Patienten wird nichts an einen Dienst gesendet.
Save the draft first.|Speichern Sie zuerst den Entwurf.
Too many requests to the service. Please try again later.|Zu viele Anfragen an den Dienst. Bitte versuchen Sie es später erneut.
The service refused the request. Your text is unchanged.|Der Dienst hat die Anfrage abgelehnt. Ihr Text ist unverändert.
The service did not answer in time. Your text is unchanged.|Der Dienst hat nicht rechtzeitig geantwortet. Ihr Text ist unverändert.
The service gave an unusable answer. Your text is unchanged.|Die Antwort des Dienstes ist unbrauchbar. Ihr Text ist unverändert.
The service cannot be reached. Your text is unchanged.|Der Dienst ist nicht erreichbar. Ihr Text ist unverändert.
The recording is too large.|Die Aufnahme ist zu groß.
The draft is not valid.|Der Entwurf ist ungültig.
Unknown section.|Unbekannter Abschnitt.
The draft is too long (maximum 200000 characters).|Der Entwurf ist zu lang (höchstens 200000 Zeichen).
This draft was changed in another window. Copy your text, then reload.|Dieser Entwurf wurde in einem anderen Fenster geändert. Kopieren Sie Ihren Text und laden Sie dann neu.
Record only after everyone in the room has agreed.|Nehmen Sie erst auf, wenn alle im Raum zugestimmt haben.
This audio format is not supported.|Dieses Tonformat wird nicht unterstützt.
The recording is empty or damaged.|Die Aufnahme ist leer oder beschädigt.
Quick phrase not found.|Kurztext nicht gefunden.
Speech service|Dienst für Sprache
Structure service|Dienst zum Sortieren
Quick phrase|Kurztext
Note template|Notizvorlage
Receive|Antwort erhalten
A service at the patient's request is without VAT. Please check: only medical treatment is exempt.|Eine Leistung auf Verlangen ist ohne Umsatzsteuer angesetzt. Bitte prüfen: Befreit sind nur Heilbehandlungen.
Account holder|Kontoinhaber
Actual cost with VAT ({0})|Tatsächliche Kosten inkl. USt ({0})
Add expense|Auslage hinzufügen
Add service|Leistung anlegen
Addition, for example time or organ|Zusatz, zum Beispiel Uhrzeit oder Organ
All|Alle
Amount|Betrag
Amount ({0})|Betrag ({0})
An expense above 25.56 euros needs its receipt attached.|Bei einer Auslage über 25,56 Euro muss der Beleg beiliegen.
An invoice needs 1 to 100 lines.|Eine Rechnung braucht 1 bis 100 Positionen.
An issued invoice cannot be changed. Cancel it and write a new one.|Eine ausgestellte Rechnung kann nicht geändert werden. Stornieren Sie sie und schreiben Sie eine neue.
An issued invoice cannot be deleted. Cancel it instead.|Eine ausgestellte Rechnung kann nicht gelöscht werden. Stornieren Sie sie stattdessen.
BIC (optional)|BIC (freiwillig)
Bank transfer|Überweisung
Billed|Berechnet
Cancel invoice|Rechnung stornieren
Cancel this invoice|Diese Rechnung stornieren
Cancel this invoice? A cancellation document with its own number is made. This cannot be undone.|Diese Rechnung stornieren? Es entsteht eine Stornorechnung mit eigener Nummer. Das lässt sich nicht rückgängig machen.
Cancellation document|Stornorechnung
Cancellation {0}|Stornorechnung {0}
Cancellations|Stornos
Cancelled by {0}.|Storniert durch {0}.
Cancels invoice {0}.|Storniert die Rechnung {0}.
Card|Karte
Cash|Bar
Change|Ändern
Change draft|Entwurf ändern
Contains record numbers instead of names, and no diagnoses.|Enthält Aktennummern statt Namen und keine Diagnosen.
Currency|Währung
Days to pay|Zahlungsziel in Tagen
Delete draft|Entwurf löschen
Delete this draft?|Diesen Entwurf löschen?
Diagnosis on the invoice|Diagnose auf der Rechnung
Doctors have to bill medical services by the official fee schedule (GOÄ). Use own prices only for services it does not cover, and ask an expert if you are not sure.|Ärztliche Leistungen müssen nach der GOÄ abgerechnet werden. Eigene Preise sind nur für Leistungen gedacht, die nicht unter die GOÄ fallen. Fragen Sie im Zweifel eine Fachperson.
Draft deleted|Entwurf gelöscht
Drafts|Entwürfe
Dunning letter|Mahnung
Enter payment|Zahlung eintragen
Entered by|Eingetragen von
Examined organ or body part *|Untersuchtes Organ oder Körperteil *
Export for the tax adviser (CSV)|Export für die Steuerberatung (CSV)
Find a service|Leistung suchen
Friendly reminder|Zahlungserinnerung
GOÄ number or word, for example 1 or Ultraschall|GOÄ-Nummer oder Wort, z. B. 1 oder Ultraschall
GOÄ {0} is billed more than once on a day. Put each one on its own line with its time.|GOÄ {0} ist an einem Tag mehrmals angesetzt. Tragen Sie jede Leistung in einer eigenen Zeile mit Uhrzeit ein.
Hospital stay (reduction under § 6a GOÄ)|Stationär (Minderung nach § 6a GOÄ)
IBAN|IBAN
Invoice|Rechnung
Invoice cancelled|Storniert
Invoice not found.|Rechnung nicht gefunden.
Invoice to|Rechnung an
Invoice {0}|Rechnung {0}
Invoices|Rechnungen
Issue invoice|Rechnung ausstellen
Issue this invoice? It gets its number and cannot be changed afterwards.|Diese Rechnung ausstellen? Sie erhält ihre Nummer und kann danach nicht mehr geändert werden.
Issued as {0}|Ausgestellt als {0}
Issued invoices keep the details they were issued with.|Ausgestellte Rechnungen behalten die Angaben, mit denen sie ausgestellt wurden.
Issued on|Ausgestellt am
Laboratory services (section M) and rare services are not in the list yet.|Laborleistungen (Abschnitt M) und seltene Leistungen fehlen noch in der Liste.
Last dunning letter|Letzte Mahnung
Letters before the number (optional)|Buchstaben vor der Nummer (freiwillig)
Line {0}: {1}|Position {0}: {1}
Method|Zahlungsart
Month|Monat
More than the open amount cannot be recorded, and nothing on a cancelled invoice.|Mehr als der offene Betrag kann nicht eingetragen werden, und auf eine stornierte Rechnung gar nichts.
More than what was paid cannot be taken back.|Mehr als gezahlt wurde, kann nicht zurückgenommen werden.
More: similar service, time, VAT|Mehr: Analogleistung, Uhrzeit, USt
Multiplier (reason needed above {0}, at most {1})|Faktor (über {0} mit Begründung, höchstens {1})
Name of the clinic or doctor|Name der Klinik oder Praxis
Name of the service|Name der Leistung
Name the organ or body part. The fee schedule asks for it on the invoice.|Nennen Sie das Organ oder den Körperteil. Die GOÄ verlangt das auf der Rechnung.
New invoice|Neue Rechnung
New time to pay in days|Neue Zahlungsfrist in Tagen
No VAT|Ohne USt
No fees or interest are added.|Es werden keine Gebühren oder Zinsen aufgeschlagen.
No invoices here.|Hier sind keine Rechnungen.
No invoices in this year.|Keine Rechnungen in diesem Jahr.
No invoices yet.|Noch keine Rechnungen.
No payments yet.|Noch keine Zahlungen.
No, outpatient|Nein, ambulant
None|Keiner
Not medically necessary, at the patient's request|Medizinisch nicht notwendig, auf Verlangen
Not offered|Nicht angeboten
Not paid yet|Offen
Note at the end of each invoice (optional)|Hinweis am Ende jeder Rechnung (freiwillig)
Nothing found.|Nichts gefunden.
Number|Nummer
Number of times|Anzahl
Number, name or MRN|Nummer, Name oder Aktennummer
Offer this service|Diese Leistung anbieten
Official notes|Amtliche Hinweise
On the same day, GOÄ {0} and GOÄ {1} may usually not be billed side by side. Read the official notes.|GOÄ {0} und GOÄ {1} dürfen am selben Tag in der Regel nicht nebeneinander berechnet werden. Lesen Sie die amtlichen Hinweise.
Only an issued invoice can be cancelled.|Nur eine ausgestellte Rechnung kann storniert werden.
Open amount|Offener Betrag
Open now: {0}, of this overdue: {1}|Derzeit offen: {0}, davon überfällig: {1}
Other method|Sonstige
Own services and prices|Eigene Leistungen und Preise
Paid|Bezahlt
Partly paid|Teilweise bezahlt
Payment saved|Zahlung gespeichert
Payments|Zahlungen
Payments belong to the invoice, not to its cancellation.|Zahlungen gehören zur Rechnung, nicht zur Stornorechnung.
Please check|Bitte prüfen
Please enter a valid period.|Bitte geben Sie einen gültigen Zeitraum ein.
Please enter an amount between 0.01 and 100,000.|Bitte geben Sie einen Betrag zwischen 0,01 und 100.000 ein.
Please enter an amount.|Bitte geben Sie einen Betrag ein.
Postcode|Postleitzahl
Price with VAT ({0})|Preis inkl. USt ({0})
Prices or settings have changed since this draft was saved. Open it, check it and save it again.|Preise oder Einstellungen haben sich seit diesem Entwurf geändert. Öffnen und prüfen Sie ihn und speichern Sie ihn erneut.
Reason (printed on the cancellation)|Grund (steht auf der Stornorechnung)
Reason for this multiplier (printed on the invoice)|Begründung für diesen Faktor (steht auf der Rechnung)
Receipt is attached (needed above 25.56 euros)|Beleg liegt bei (nötig über 25,56 Euro)
Refund or correction|Rückzahlung oder Korrektur
Reminder not found.|Mahnschreiben nicht gefunden.
Reminders|Erinnerungen und Mahnungen
Save draft and check|Entwurf speichern und prüfen
Save payment|Zahlung speichern
Save refund|Rückzahlung speichern
Saved. Print the letter and send it, no message is sent.|Gespeichert. Drucken und verschicken Sie das Schreiben, es wird keine Nachricht gesendet.
Search invoices|Rechnungen suchen
Service not found.|Leistung nicht gefunden.
Service really given, if this number only stands for a similar one (§ 6 (2) GOÄ)|Tatsächlich erbrachte Leistung, wenn die Nummer nur entsprechend gilt (Analogleistung, § 6 Abs. 2 GOÄ)
Services|Leistungen
Still missing, no invoice can be issued: {0}|Noch nicht ausgefüllt, so kann keine Rechnung ausgestellt werden: {0}
Street and number|Straße und Hausnummer
Take from the record:|Aus der Akte übernehmen:
Tax number or VAT number|Steuernummer oder USt-IdNr.
That appointment does not belong to this patient.|Dieser Termin gehört nicht zu diesem Patienten.
The BIC is wrong.|Die BIC ist falsch.
The German fee schedule is only for clinics in Germany.|Die GOÄ gilt nur für Kliniken in Deutschland.
The IBAN is wrong. Please check every digit.|Die IBAN ist falsch. Bitte prüfen Sie jede Ziffer.
The address of the recipient is missing.|Die Anschrift des Rechnungsempfängers fehlt.
The clinic's details for invoices|Angaben der Klinik für Rechnungen
The clinic's details for invoices are not complete.|Die Angaben der Klinik für Rechnungen sind nicht vollständig.
The last dunning letter was already written. Decide with a lawyer or a collection service what comes next.|Die letzte Mahnung wurde schon geschrieben. Klären Sie mit Anwalt oder Inkasso, wie es weitergeht.
The new time to pay must be 7 to 60 days.|Die neue Zahlungsfrist muss 7 bis 60 Tage betragen.
The number of services must be 1 to 99.|Die Anzahl muss zwischen 1 und 99 liegen.
The prefix starts with a letter and has only capital letters, digits and hyphens.|Der Zusatz beginnt mit einem Buchstaben und enthält nur Großbuchstaben, Ziffern und Bindestriche.
The stored content does not match what was issued. Do not use it, and tell the person responsible for the system.|Der gespeicherte Inhalt stimmt nicht mit der ausgestellten Rechnung überein. Nicht verwenden und die für das System zuständige Person informieren.
The time given in the last reminder is not over yet.|Die Frist aus dem letzten Schreiben ist noch nicht abgelaufen.
The time to pay must be 1 to 90 days.|Das Zahlungsziel muss 1 bis 90 Tage betragen.
This VAT rate is not possible.|Dieser Umsatzsteuersatz ist nicht möglich.
This invoice is cancelled, but money was received. Pay it back and enter the refund.|Diese Rechnung ist storniert, es ging aber Geld ein. Zahlen Sie es zurück und tragen Sie die Rückzahlung ein.
This invoice is not overdue.|Diese Rechnung ist nicht überfällig.
This invoice was changed in the meantime. Please reload.|Diese Rechnung wurde inzwischen geändert. Bitte neu laden.
This multiplier is not allowed for this service.|Dieser Faktor ist für diese Leistung nicht zulässig.
This multiplier needs a written reason (at least 10 characters).|Dieser Faktor braucht eine schriftliche Begründung (mindestens 10 Zeichen).
This number is not in the list.|Diese Nummer steht nicht in der Liste.
This service is not in the list.|Diese Leistung steht nicht in der Liste.
This year is not possible.|Dieses Jahr ist nicht möglich.
To pay by|Zahlbar bis
To pay by {0}|Zahlbar bis {0}
Total|Gesamt
Total {0}, paid {1}|Gesamt {0}, bezahlt {1}
Totals for each month|Summen je Monat
Town|Ort
Treated by|Behandelt durch
VAT|USt
VAT in it|Darin USt
VAT in percent|USt in Prozent
What for|Wofür
Write a new invoice from the patient record, tab "Invoices", or from a finished appointment in the calendar.|Eine neue Rechnung schreiben Sie in der Patientenakte unter „Rechnungen“ oder im Kalender bei einem erledigten Termin.
Write letter|Schreiben erstellen
Write: {0}|Erstellen: {0}
Yes, 15 % less (affiliated doctor or own practice)|Ja, 15 % weniger (Belegarzt oder niedergelassen)
Yes, 25 % less|Ja, 25 % weniger
includes {0} % VAT|inkl. {0} % USt
open {0}|offen {0}
{0} more. Type another word.|{0} weitere. Geben Sie ein weiteres Wort ein.
{0} simple rate|{0} einfacher Satz
{0}. Expense|{0}. Auslage
{0}. GOÄ {1}|{0}. GOÄ {1}
{0}. Own service|{0}. Eigene Leistung
Report or letter|Befund oder Arztbrief
Laboratory report|Laborbefund
X-ray, CT, MRI, ultrasound|Röntgen, CT, MRT, Ultraschall
Clinical photo|Klinisches Foto
Signed consent form|Unterschriebene Einwilligung
Identity or insurance document|Ausweis- oder Versicherungsdokument
Other document|Anderes Dokument
This file cannot be shown. Sign in again or download it.|Diese Datei kann nicht angezeigt werden. Melden Sie sich neu an oder laden Sie sie herunter.
Smaller|Kleiner
Larger|Größer
Rotate|Drehen
Open in a new window|In neuem Fenster öffnen
Close|Schließen
File storage is not set up on this server.|Auf diesem Server ist kein Dateispeicher eingerichtet.
Download|Herunterladen
Dated {0}|Datiert {0}
added by {0}, {1}|hinzugefügt von {0}, {1}
No files yet.|Noch keine Dateien.
Title|Titel
Date of the document|Datum des Dokuments
Add to the record|Zur Akte hinzufügen
Choose a file first.|Wählen Sie zuerst eine Datei aus.
Only PDF, JPEG, PNG, WebP and DICOM files can be stored.|Nur PDF-, JPEG-, PNG-, WebP- und DICOM-Dateien können gespeichert werden.
The file is too large (maximum 25 MB).|Die Datei ist zu groß (höchstens 25 MB).
The file is empty, damaged or of another type than its name says.|Die Datei ist leer, beschädigt oder hat einen anderen Typ, als ihr Name sagt.
The content of this file is missing. Please tell the administrator.|Der Inhalt dieser Datei fehlt. Bitte informieren Sie die Administration.
{0} of {1} files are stored. The rest is still selected: {2}|{0} von {1} Dateien sind gespeichert. Der Rest ist noch ausgewählt: {2}
No consent to photographs is recorded. Record it under Privacy first.|Es ist keine Einwilligung in Fotos erfasst. Erfassen Sie sie zuerst unter Datenschutz.
Files (PDF, JPEG, PNG, WebP, DICOM, up to 25 MB each) *|Dateien (PDF, JPEG, PNG, WebP, DICOM, je höchstens 25 MB) *
Add files|Dateien hinzufügen
On a phone or tablet you can take a photo of a document directly.|Am Handy oder Tablet können Sie ein Dokument direkt fotografieren.
Files|Dateien
You can add documents. Doctors and nurses can open them.|Sie können Dokumente hinzufügen. Öffnen können sie nur Ärzte und Pflegekräfte.
Check-up|Kontrolle
Phone call|Anruf
Waiting for a result|Befund ausstehend
Missing document|Fehlendes Dokument
Whoever has time|Wer Zeit hat
For whoever has time|Für alle, die Zeit haben
For {0}|Für {0}
entered by {0}|eingetragen von {0}
Result (optional)|Ergebnis (optional)
Mark as done|Als erledigt markieren
Due on|Fällig am
Cancel follow-up|Wiedervorlage absagen
No follow-ups.|Keine Wiedervorlagen.
What has to happen|Was zu tun ist
Repeat|Wiederholen
Once|Einmal
Every month|Jeden Monat
Every 3 months|Alle 3 Monate
Every 6 months|Alle 6 Monate
Every year|Jedes Jahr
How many dates|Anzahl der Termine
Reception may see and finish it. Write nothing medical here.|Der Empfang darf sie sehen und erledigen. Schreiben Sie hier nichts Medizinisches.
New follow-up|Neue Wiedervorlage
Follow-ups|Wiedervorlagen
Due|Fällig
Later|Später
Closed|Abgeschlossen
New follow-ups are entered in the patient record.|Neue Wiedervorlagen werden in der Patientenakte eingetragen.
Nothing is due.|Nichts ist fällig.
No entries.|Keine Einträge.
Follow-ups due ({0})|Fällige Wiedervorlagen ({0})
Show all|Alle anzeigen
Responsible|Zuständig
NHS number|NHS-Nummer
This colleague cannot open this follow-up.|Diese Person kann diese Wiedervorlage nicht öffnen.
The due date is in the past.|Das Fälligkeitsdatum liegt in der Vergangenheit.
The due date is more than ten years away.|Das Fälligkeitsdatum liegt mehr als zehn Jahre in der Zukunft.
Repeat at most 12 times, at most 24 months apart.|Höchstens 12 Wiederholungen im Abstand von höchstens 24 Monaten.
Say how many months lie between the dates.|Geben Sie an, wie viele Monate zwischen den Terminen liegen.
This follow-up is already closed.|Diese Wiedervorlage ist bereits abgeschlossen.
System|System
Change password|Passwort ändern
Import patients|Patienten importieren
File number in the old system|Aktennummer im alten Programm
Print the record|Akte drucken
New password|Neues Passwort
Added. At the first sign-in they choose their own password.|Hinzugefügt. Bei der ersten Anmeldung wird ein eigenes Passwort gewählt.
Old file number: {0}|Alte Aktennummer: {0}
Give {0} a new password? Make sure it is really them who asked. All their devices are signed out.|{0} ein neues Passwort geben? Vergewissern Sie sich, dass die Bitte wirklich von dieser Person kommt. Alle ihre Geräte werden abgemeldet.
New password for {0}. It is shown only now and works for one sign-in. Tell them in person or by phone.|Neues Passwort für {0}. Es wird nur jetzt angezeigt und gilt für eine Anmeldung. Geben Sie es persönlich oder am Telefon weiter.
From the patient|Vom Patienten
New from the patient|Neu vom Patienten
Checked|Geprüft
Shared. The patient sees it once their account is connected.|Freigegeben. Der Patient sieht es, sobald sein Konto verbunden ist.
Shared with the patient|Für den Patienten freigegeben
No longer shared|Nicht mehr freigegeben
Show this document to the patient in their online account?|Dieses Dokument dem Patienten in seinem Online-Konto zeigen?
Shared|Freigegeben
Share with the patient|Für den Patienten freigeben
End online access? The patient can no longer open shared documents.|Online-Zugang beenden? Der Patient kann freigegebene Dokumente dann nicht mehr öffnen.
Online access ended|Online-Zugang beendet
Disconnect|Verbindung trennen
Cancel the code|Code ungültig machen
Your access to the documents of the clinic:|Ihr Zugang zu den Dokumenten der Praxis:
2. Create an account or sign in.|2. Legen Sie ein Konto an oder melden Sie sich an.
Online access|Online-Zugang
With an account, the patient sees the files and letters you share, and can send you documents. Nothing else in the record is visible.|Mit einem Konto sieht der Patient die Dateien und Briefe, die Sie freigeben, und kann Ihnen Dokumente schicken. Alles andere in der Akte bleibt unsichtbar.
Print|Drucken
The code is shown only now.|Der Code wird nur jetzt angezeigt.
Connected|Verbunden
Code given out|Code ausgegeben
I have checked who the person is, for example with an ID card. For children: also that this is a parent or guardian.|Ich habe geprüft, wer die Person ist, zum Beispiel mit dem Ausweis. Bei Kindern: auch, dass es ein Elternteil oder Vormund ist.
Create access code|Zugangscode erstellen
Patient record|Patientenakte
Implants and products|Implantate und Produkte
Measurements and laboratory values|Messwerte und Laborwerte
Psychotherapy notes exist and are not part of this printout.|Es gibt psychotherapeutische Notizen. Sie sind nicht Teil dieses Ausdrucks.
Files, kept separately|Dateien, gesondert abgelegt
sent by the patient, {0}|vom Patienten geschickt, {0}
checked by {0}|geprüft von {0}
Opened by the patient, {0}|Vom Patienten geöffnet, {0}
3. Under "My documents" enter this code and your birth date: {0}|3. Geben Sie unter „Meine Dokumente“ diesen Code und Ihr Geburtsdatum ein: {0}
The code works once and for {0} days. Do not pass it on.|Der Code gilt einmal und {0} Tage lang. Geben Sie ihn nicht weiter.
valid until {0}|gültig bis {0}
New documents from patients ({0})|Neue Dokumente von Patienten ({0})
{0} since {1}|{0} seit {1}
born {0}|geboren am {0}
Printed on {0} by {1}|Gedruckt am {0} von {1}
Password you were given|Passwort, das Sie bekommen haben
Current password|Aktuelles Passwort
New password (12+ characters)|Neues Passwort (mindestens 12 Zeichen)
New password again|Neues Passwort noch einmal
Save new password|Neues Passwort speichern
Password changed|Passwort geändert
Choose your own password|Wählen Sie Ihr eigenes Passwort
Somebody else knows the password you just used. Choose one that only you know.|Das eben benutzte Passwort kennt noch jemand. Wählen Sie eines, das nur Sie kennen.
All other devices are signed out.|Alle anderen Geräte werden abgemeldet.
Nationality|Nationalität
Street|Straße
City|Ort
Choose the list|Liste auswählen
Not in the list|Nicht in der Liste
Language for patients without one|Sprache, wenn keine angegeben ist
Check the list|Liste prüfen
Everybody on the list is registered.|Alle auf der Liste sind aufgenommen.
Delete the list from this computer when you no longer need it.|Löschen Sie die Liste von diesem Computer, wenn Sie sie nicht mehr brauchen.
Result of the check. Nothing is saved yet.|Ergebnis der Prüfung. Noch ist nichts gespeichert.
Possibly registered already|Möglicherweise schon vorhanden
Tick only those who are really a different person. The others are left out.|Kreuzen Sie nur an, wer wirklich eine andere Person ist. Die übrigen werden ausgelassen.
Rows with errors|Zeilen mit Fehlern
Correct them in the list and choose it again. The others can be imported now.|Berichtigen Sie sie in der Liste und wählen Sie sie noch einmal aus. Die übrigen können jetzt importiert werden.
Line|Zeile
Problem|Problem
Already registered|Schon vorhanden
Export the patient list of your old program as a CSV file. First everything is only checked. Names, contact details and ID numbers are imported, medical records are not.|Exportieren Sie die Patientenliste Ihres alten Programms als CSV-Datei. Zuerst wird alles nur geprüft. Importiert werden Namen, Kontaktdaten und Ausweis- oder Versicherungsnummern, keine medizinischen Daten.
Empty example list|Leere Beispielliste
In dates the day comes before the month, for example 31.12.1980. From Excel: "Save as", then "CSV UTF-8".|Im Datum steht der Tag vor dem Monat, zum Beispiel 31.12.1980. Aus Excel: „Speichern unter“, dann „CSV UTF-8“.
Safety of the data|Sicherheit der Daten
Backups are made by the hosting service|Sicherungen macht der Hosting-Dienst
This page cannot check them. Test a restore regularly.|Diese Seite kann sie nicht prüfen. Testen Sie regelmäßig eine Wiederherstellung.
No backups are made|Es werden keine Sicherungen gemacht
Set BACKUP_KEY on the server.|Setzen Sie BACKUP_KEY auf dem Server.
No backup yet|Noch keine Sicherung
Copies must also be kept in another place.|Kopien müssen auch an einem anderen Ort liegen.
Access log was changed|Zugriffsprotokoll wurde verändert
Access log has no second copy|Zugriffsprotokoll hat keine zweite Kopie
The setup token is still on the server|Der Einrichtungs-Token liegt noch auf dem Server
It is no longer needed. Remove EHR_BOOTSTRAP_TOKEN.|Er wird nicht mehr gebraucht. Entfernen Sie EHR_BOOTSTRAP_TOKEN.
Example screens with invented data are on|Beispielseiten mit erfundenen Daten sind eingeschaltet
Remove DEMO on the server before patients use the site.|Entfernen Sie DEMO auf dem Server, bevor Patienten die Seite nutzen.
File storage works|Dateispeicher ist eingerichtet
Free disk space is unknown|Freier Speicherplatz ist unbekannt
No emails are sent|Es werden keine E-Mails verschickt
Patients get no confirmations and reminders.|Patienten bekommen keine Bestätigungen und Erinnerungen.
Emails are sent|E-Mails werden verschickt
Video relay is set up|Video-Relay ist eingerichtet
No video relay|Kein Video-Relay
Some video calls will not connect, for example from company networks.|Manche Videoanrufe kommen nicht zustande, zum Beispiel aus Firmennetzen.
Contents|Inhalt
Column {0}|Spalte {0}
{0} rows found. Which column is what?|{0} Zeilen gefunden. Welche Spalte ist was?
Import {0} patients|{0} Patienten importieren
{0} patients were imported, then it stopped: {1} Check the list again. Nobody is imported twice.|{0} Patienten wurden importiert, dann brach es ab: {1} Prüfen Sie die Liste noch einmal. Niemand wird doppelt importiert.
{0} patients imported|{0} Patienten importiert
{0} were left out:|{0} wurden ausgelassen:
{0} ready|{0} bereit
{0} already registered|{0} schon vorhanden
{0} possibly registered|{0} möglicherweise vorhanden
{0} with errors|{0} mit Fehlern
Also in line {0} of the list|Steht auch in Zeile {0} der Liste
Last backup: {0}|Letzte Sicherung: {0}
{0} GB of disk space free|{0} GB Speicherplatz frei
{0} emails failed in the last 7 days|{0} E-Mails in den letzten 7 Tagen fehlgeschlagen
last one {0}|zuletzt {0}
{0} waiting|{0} warten
{0} patients, {1} files ({2} MB)|{0} Patienten, {1} Dateien ({2} MB)
Running since {0}|Läuft seit {0}
Database version: {0}|Datenbankstand: {0}
The two new passwords are not the same.|Die beiden neuen Passwörter stimmen nicht überein.
Choose a password that is different from the current one.|Wählen Sie ein anderes Passwort als das bisherige.
Choose your own password first.|Wählen Sie zuerst Ihr eigenes Passwort.
Change your own password under your name.|Ihr eigenes Passwort ändern Sie unter Ihrem Namen.
Please save the table as CSV first.|Bitte speichern Sie die Tabelle zuerst als CSV.
The list is too large. Please split it.|Die Liste ist zu groß. Bitte teilen Sie sie auf.
No patients were found in this file.|In dieser Datei wurden keine Patienten gefunden.
Given name, family name and birth date are needed.|Vorname, Nachname und Geburtsdatum werden gebraucht.
A patient with this earlier file number is already registered.|Ein Patient mit dieser alten Aktennummer ist schon aufgenommen.
An account is already connected. Disconnect it first.|Es ist schon ein Konto verbunden. Trennen Sie es zuerst.
The patient can already see this.|Der Patient sieht das schon.
This file is already marked as checked.|Diese Datei ist schon als geprüft markiert.
Password reset|Passwort zurücksetzen
Online access code|Zugangscode
Share|Freigeben
Unshare|Freigabe beenden
Connect|Verbinden
Check|Prüfen
Check import|Importliste prüfen
Printout|Ausdruck
Take back|Freigabe zurücknehmen
Row {0}: {1}|Zeile {0}: {1}
Technical services|Technik
Hint|Hinweis
This account uses another email than the record. Ask the patient whether it is theirs. If not, disconnect it.|Dieses Konto nutzt eine andere E-Mail als die Akte. Fragen Sie den Patienten, ob es seines ist. Wenn nicht, trennen Sie es.
Menu|Menü
Today|Heute
Patients and records|Patienten und Akten
Practice|Praxis
Administration|Verwaltung
Other systems|Andere Systeme
source: {0}|Quelle: {0}
Taken elsewhere|Andernorts verordnet
Medicines|Medikamente
The patient objects to exchange with other systems.|Die Patientin oder der Patient widerspricht dem Austausch mit anderen Systemen.
Records of VIP patients are never sent.|Akten von VIP-Patienten werden nie gesendet.
Restricted records are never sent.|Eingeschränkte Akten werden nie gesendet.
Summary sent|Zusammenfassung gesendet
Nothing has changed since the last time|Seit dem letzten Mal hat sich nichts geändert
Summary removed there|Zusammenfassung dort entfernt
This record is not sent|Diese Akte wird nicht gesendet
Summary for openEHR|Zusammenfassung für openEHR
No openEHR server is set up.|Kein openEHR-Server eingerichtet.
Not sent|Wird nicht gesendet
Not up to date|Nicht aktuell
Sent|Gesendet
Not sent yet|Noch nicht gesendet
Remove there now|Dort jetzt entfernen
Send now|Jetzt senden
Already in the record|Schon in der Akte
ICD-10 code|ICD-10-Code
Confirm first that this is the same person.|Bestätigen Sie zuerst, dass es dieselbe Person ist.
Tick at least one entry.|Wählen Sie mindestens einen Eintrag aus.
Take over the ticked entries|Ausgewählte Einträge übernehmen
The file does not say who it is about.|Die Datei nennt keine Person.
Name or birth date is missing or different. I have checked that this is the same person.|Name oder Geburtsdatum fehlt oder weicht ab. Ich habe geprüft, dass es dieselbe Person ist.
No entries that can be taken over.|Keine Einträge, die übernommen werden können.
Measurements and laboratory values are not taken over. Add the report as a file.|Mess- und Laborwerte werden nicht übernommen. Legen Sie den Befund als Datei ab.
Read the file|Datei einlesen
FHIR file (JSON) of this patient|FHIR-Datei (JSON) dieser Person
Show entries|Einträge anzeigen
Nobody there has this family name and birth date.|Dort hat niemand diesen Nachnamen und dieses Geburtsdatum.
Take over from another system|Aus einem anderen System übernehmen
Medicines the patient takes that nobody here prescribed. They count in the safety check.|Medikamente, die niemand hier verordnet hat. Sie zählen bei der Sicherheitsprüfung mit.
Add medicine|Medikament eintragen
Dose and times|Dosis und Zeiten
Who says so, for example the patient or the family doctor|Von wem die Angabe stammt, zum Beispiel Patient oder Hausarztpraxis
Version {0}, {1}|Version {0}, {1}
Changes go to {0} by themselves every few minutes: allergies, diagnoses, medicines, vaccinations, procedures, implants, laboratory values and the newest measurements. No name, address or birth date.|Änderungen gehen alle paar Minuten von selbst an {0}: Allergien, Diagnosen, Medikamente, Impfungen, Eingriffe, Implantate, Laborwerte und die neuesten Messwerte. Kein Name, keine Adresse, kein Geburtsdatum.
{0}: please fill in "{1}" or untick it.|{0}: Bitte „{1}“ ausfüllen oder abwählen.
{0} entries taken over|{0} Einträge übernommen
Found in {0}|Gefunden in {0}
{0} entries are left out because they are finished, refuted or incomplete.|{0} Einträge fehlen hier, weil sie beendet, widerlegt oder unvollständig sind.
Search in {0}|In {0} suchen
Asks {0} for this family name and birth date. The search is noted in the access log.|Fragt {0} nach diesem Nachnamen und Geburtsdatum. Die Suche steht im Zugriffsprotokoll.
openEHR server connected|openEHR-Server verbunden
Reading from another record system is set up|Lesen aus einem anderen Aktensystem ist eingerichtet
openEHR: {0} records could not be sent|openEHR: {0} Akten konnten nicht gesendet werden
{0} records there|{0} Akten dort
The answer is too large.|Die Antwort ist zu groß.
The other system did not answer in time.|Das andere System hat nicht rechtzeitig geantwortet.
The other system cannot be reached.|Das andere System ist nicht erreichbar.
The openEHR server refused our login.|Der openEHR-Server hat unsere Anmeldung abgelehnt.
The openEHR server refused the content. Is the template installed there?|Der openEHR-Server hat den Inhalt abgelehnt. Ist die Vorlage dort eingerichtet?
The openEHR server could not store the summary.|Der openEHR-Server konnte die Zusammenfassung nicht speichern.
This record belongs to a person with another date of birth. Nothing was taken over.|Diese Akte gehört zu einer Person mit anderem Geburtsdatum. Es wurde nichts übernommen.
This file cannot be read.|Diese Datei kann nicht gelesen werden.
The file is too large (at most 5 MB).|Die Datei ist zu groß (höchstens 5 MB).
This is not a FHIR file in JSON format.|Das ist keine FHIR-Datei im JSON-Format.
The other system does not say where to sign in.|Das andere System nennt keine Adresse für die Anmeldung.
FHIR_PRIVATE_KEY is not a valid key.|FHIR_PRIVATE_KEY ist kein gültiger Schlüssel.
The other system refused our login.|Das andere System hat unsere Anmeldung abgelehnt.
The other system did not answer the search.|Das andere System hat die Suche nicht beantwortet.
The other system has too many entries for this patient. Use a file.|Das andere System hat zu viele Einträge zu dieser Person. Nutzen Sie eine Datei.
No other system is set up.|Kein anderes System eingerichtet.
This record is not there any more.|Diese Akte gibt es dort nicht mehr.
Choose at least one entry.|Wählen Sie mindestens einen Eintrag aus.
The code of a procedure is not valid.|Der Code eines Eingriffs ist ungültig.
This is not a FHIR bundle.|Das ist kein FHIR-Bundle.
This file holds several patients. Export one patient only.|Diese Datei enthält mehrere Personen. Exportieren Sie nur eine.
This file holds more than 300 entries.|Diese Datei enthält mehr als 300 Einträge.
Unexpected error|Unerwarteter Fehler
Enquiries|Anfragen
Operation|Operation
Weight and metabolism|Gewicht und Stoffwechsel
Aesthetic treatment|Ästhetische Behandlung
Teeth|Zähne
Recovery stay|Erholungsaufenthalt
Second opinion|Zweitmeinung
New enquiry|Neue Anfrage
In contact|In Kontakt
Consultation booked|Beratung gebucht
Now a patient|Jetzt in Behandlung
Website|Website
WhatsApp or other message|WhatsApp oder andere Nachricht
Event|Veranstaltung
Recommendation|Empfehlung
Treatment not possible|Behandlung nicht möglich
Too expensive|Zu teuer
Chose someone else|Anderswo entschieden
Does not answer|Meldet sich nicht
Not now|Nicht jetzt
Entered twice|Doppelt erfasst
People who want an answer before they book. New ones come from the form on the website.|Menschen, die vor einer Buchung eine Antwort möchten. Neue Anfragen kommen über das Formular der Website.
What about|Thema
Stage|Stand
Next contact|Nächster Kontakt
Nothing is waiting.|Nichts wartet.
Enter an enquiry|Anfrage eintragen
Came by|Kam über
Country|Land
Question|Frage
Numbers of the last 90 days|Zahlen der letzten 90 Tage
Campaign|Kampagne
Not answered yet|Noch nicht beantwortet
Why closed: |Gründe für den Abschluss: 
The enquiry now belongs to a patient record|Die Anfrage gehört jetzt zu einer Patientenakte
Date of birth|Geburtsdatum
This is a different person|Das ist eine andere Person
Create patient record|Patientenakte anlegen
Existing record|Vorhandene Akte
This is the person|Das ist die Person
Back to the list|Zurück zur Liste
Enquiry|Anfrage
Open patient record|Patientenakte öffnen
What was said|Was besprochen wurde
Next step|Nächster Schritt
Becomes a patient|Behandlung beginnt
Creates the record and closes the enquiry. The question and the notes stay here and are deleted after twelve months.|Legt die Akte an und schließt die Anfrage ab. Frage und Notizen bleiben hier und werden nach zwölf Monaten gelöscht.
Make a patient of it|In eine Patientenakte überführen
Close enquiry|Anfrage abschließen
Open again|Wieder öffnen
Delete this enquiry for good? Do this when the person asks for it.|Diese Anfrage endgültig löschen? Tun Sie das, wenn die Person es verlangt.
Deleted|Gelöscht
{0}, {1}|{0}, {1}
campaign {0}|Kampagne {0}
Please give a phone number or an email address.|Bitte geben Sie eine Telefonnummer oder E-Mail-Adresse an.
This enquiry is closed.|Diese Anfrage ist abgeschlossen.
Someone else has just changed this enquiry. Open it again.|Jemand anderes hat diese Anfrage gerade geändert. Öffnen Sie sie erneut.
This colleague cannot work on enquiries.|Diese Person kann keine Anfragen bearbeiten.
The next contact is in the past.|Der nächste Kontakt liegt in der Vergangenheit.
Say when to get in touch again, or close the enquiry.|Geben Sie an, wann der nächste Kontakt ist, oder schließen Sie die Anfrage ab.
Only a closed enquiry can be opened again.|Nur eine abgeschlossene Anfrage kann wieder geöffnet werden.
Team tasks|Team-Aufgaben
Cancel task|Aufgabe streichen
For me|Für mich
Whole team|Ganzes Team
For everything that belongs to no patient. Write no patient names here, use follow-ups in the record for that.|Für alles, was zu keinem Patienten gehört. Schreiben Sie hier keine Patientennamen, dafür gibt es Wiedervorlagen in der Akte.
Nothing to do.|Nichts zu tun.
New task|Neue Aufgabe
Overdue since {0}|Überfällig seit {0}
{0} overdue|{0} überfällig
This colleague cannot work on tasks.|Diese Person kann keine Aufgaben bearbeiten.
Someone else has just changed this task. Open the list again.|Jemand anderes hat diese Aufgabe gerade geändert. Öffnen Sie die Liste erneut.
This task is already finished.|Diese Aufgabe ist schon abgeschlossen.
This task is still open.|Diese Aufgabe ist noch offen.
Give a reason.|Geben Sie einen Grund an.
Journey|Reise
Treatment journeys|Behandlungsreisen
Planning|In Planung
Offer sent|Angebot verschickt
Travel is booked|Reise ist gebucht
Back home, aftercare|Zu Hause, Nachsorge
Document|Dokument
Payment|Zahlung
To book or arrange|Zu buchen oder zu klären
Payment overdue|Zahlung überfällig
Document overdue|Dokument überfällig
Booking overdue|Buchung überfällig
Arrival date has passed|Anreisetag ist vorbei
Arrives soon, points still open|Reist bald an, noch Punkte offen
No change for a week|Seit einer Woche unverändert
Nobody|Niemand
Current|Laufend
Travel, open documents and payments. A new journey is started in the patient record.|Reise, offene Dokumente und Zahlungen. Eine neue Reise legen Sie in der Patientenakte an.
Arrival|Anreise
Departure|Abreise
Open points|Offene Punkte
Patient sees it|Für Patienten sichtbar
What is missing|Was fehlt
The patient sees this point|Der Punkt ist für den Patienten sichtbar
Treatment journey|Behandlungsreise
For patients who travel to the treatment: travel plan, open documents and payments in one place.|Für Patienten, die zur Behandlung anreisen: Reiseplan, offene Dokumente und Zahlungen an einem Ort.
Start a journey|Reise anlegen
Patient sees the plan|Plan für Patienten sichtbar
Only for the team|Nur für das Team
This patient has no connected account yet, so nobody sees the plan. Create a code under "Online access".|Noch ist kein Patientenkonto verbunden, deshalb sieht niemand den Plan. Erstellen Sie unter „Online-Zugang“ einen Code.
Arrival: flight and time|Anreise: Flug und Uhrzeit
Departure: flight and time|Abreise: Flug und Uhrzeit
Hotel|Hotel
Transfer|Transfer
Travels with|Begleitung
Contact during the journey|Ansprechpartner während der Reise
Message to the patient. Nothing medical.|Nachricht an den Patienten. Nichts Medizinisches.
Internal note, never shown to the patient|Interne Notiz, nie für den Patienten sichtbar
The patient sees stage, travel plan and message in their account|Stand, Reiseplan und Nachricht im Patientenkonto zeigen
Nothing is open.|Nichts ist offen.
Payments here are reminders. Invoices are written under "Invoices".|Zahlungen sind hier nur Merkposten. Rechnungen schreiben Sie unter „Rechnungen“.
Add a point|Punkt hinzufügen
Finish the journey|Reise abschließen
How did it end?|Wie ging es aus?
Finished as planned|Wie geplant beendet
Reason, if cancelled|Grund, falls abgesagt
Earlier journeys|Frühere Reisen
This patient already has an open journey.|Für diesen Patienten läuft schon eine Reise.
This journey is finished.|Diese Reise ist abgeschlossen.
Someone else has just changed this journey. Open it again.|Jemand anderes hat diese Reise gerade geändert. Öffnen Sie sie erneut.
The departure is before the arrival.|Die Abreise liegt vor der Anreise.
This colleague cannot work on journeys.|Diese Person kann keine Reisen bearbeiten.
The amount is not clear. Write it like 1250.50.|Der Betrag ist nicht eindeutig. Schreiben Sie ihn so: 1250,50.
`.split('\n').filter(Boolean).map((l) => l.replace(/\\n/g, '\n').split('|'))) }
