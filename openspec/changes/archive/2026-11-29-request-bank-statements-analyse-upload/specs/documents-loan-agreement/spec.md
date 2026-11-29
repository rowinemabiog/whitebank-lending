## MODIFIED Requirements

### Requirement: Documents card on the case page (LND-DOC-006)

The staff `case` page SHALL show a Documents card listing each generated document's name, a status (`Generated` before an envelope is open, `Sent for signature` once it is; `Signed`, or `Acknowledged` for the disclosure statement, after), its provider mode label, the first 12 characters of its SHA-256 marked verified or `Hash mismatch`, and, once signed, the signing time and envelope id. Uploaded statements SHALL appear as `Received`. With neither, it SHALL show `No documents yet.`

#### Scenario: Case page shows the signed documents labelled simulated

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case of `Synthetic Applicant Eleven`
- **THEN** the Documents card lists the loan agreement and promissory note as `Signed` and the disclosure statement as `Acknowledged`, each labelled `Simulated` with a verified hash
- **AND** it shows the signing time and envelope id

#### Scenario: Case page without documents says so

- **GIVEN** the demo seed has run, and the seeded user `officer` is signed in
- **WHEN** the user opens the case of `Synthetic Applicant Three`
- **THEN** the Documents card shows `No documents yet.`
