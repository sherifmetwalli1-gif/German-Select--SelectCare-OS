# Connections to openEHR and OpenEMR

Both are optional. Settings go into the environment of the server, never into the repository. Addresses must start with `https://` (`http://` only for `localhost`). Before real patient data goes to another server, its operator needs a data processing agreement, and patients must be told.

## openEHR: send summaries

Works with servers that offer the openEHR REST interface 1.0. Tried with EHRbase.

1. Create a user for this app on the openEHR server.
2. Install the template once: `OPENEHR_URL=… OPENEHR_USER=… OPENEHR_PASSWORD=… node scripts/openehr-template.mjs`
3. Give the same three settings to this app and restart it. `OPENEHR_URL` is the base address, for EHRbase `https://<server>/ehrbase/rest/openehr/v1`.

What happens then:

- After a change in a record, its summary is sent within minutes by the same timer that sends the emails (`/api/jobs/mail`). The openEHR server keeps every version.
- Sent are allergies, diagnoses, medicines, vaccinations, procedures, implants, laboratory values and the newest measurements. Notes, letters and files stay here.
- The other server gets a random number instead of the person. Which number belongs to whom is only in this database. The content is still health data.
- VIP and restricted records and patients who object to exchange are not sent. If a summary is already there, it is removed. openEHR servers mark it as deleted and keep the old versions. Final erasure must be done by the operator of that server.
- After an error the record is tried again an hour later. "System" shows how many are waiting or failed.

## OpenEMR and other FHIR servers: take over entries

**With a file** nothing needs to be set up. In the record under "Other systems", choose a FHIR R4 bundle (JSON) of this one patient.

**Directly**, with OpenEMR 7 or newer:

1. In OpenEMR, under the connector settings, switch on the FHIR interface and system scopes.
2. `node scripts/fhir-key.mjs` makes a key pair. The secret line belongs only in the settings of this app.
3. Register this app: `POST https://<openemr>/oauth2/default/registration` with this JSON, with the public key set in `jwks`:

   ```json
   {
     "application_type": "private",
     "client_name": "Global Select EHR",
     "redirect_uris": ["https://app.example.org/"],
     "token_endpoint_auth_method": "client_secret_post",
     "contacts": ["it@example.org"],
     "jwks": { "keys": [] },
     "scope": "openid api:fhir system/Patient.read system/AllergyIntolerance.read system/Condition.read system/MedicationRequest.read system/Immunization.read system/Procedure.read"
   }
   ```

4. An OpenEMR administrator enables the new client under API clients.
5. Settings of this app: `FHIR_URL` (`https://<openemr>/apis/default/fhir`), `FHIR_CLIENT_ID` (from the answer in step 3), `FHIR_PRIVATE_KEY`, and `FHIR_NAME` if the system should have another name on the screen.

Rules for taking over:

- A person ticks every entry. Nothing gets into a record by itself.
- Another birth date stops the import. Another name must be confirmed.
- Every entry keeps its origin. Search, reading and import are in the access log.
- A diagnosis without ICD-10 and a vaccination or procedure without a full date must be completed first.
- Medicines appear under "Taken elsewhere" and count in the safety check. They do not become prescriptions.
- Refuted, finished and "none known" entries, measurements and laboratory values are not taken over.
- This app only reads from the FHIR server. It writes nothing there.
