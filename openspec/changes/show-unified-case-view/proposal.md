# Proposal

## Why

F1 step 03 and F6 step 02 end in an automated decision, but staff cannot see it: `GET /v1/cases/{id}` returns only the case row and its activity, and there is no case screen. Issue #19 gives staff one read-only page with everything known about a case. It delivers the Wave 1 part of `LND-WF-006` (unified case view: application data, rule results, AI score and reasons, history) and the UI part of `LND-IH-008` (simulated and sandbox results are labelled), and builds on `LND-WF-011` (activity history).

## What Changes

- **`GET /v1/cases/{id}` grows into the unified case view.** Next to the case and its activity it returns:
  - `application`: customer reference, declared monthly income, the core CIF (null for a new-to-bank applicant) and the consents. It is null when the case has no application (synthetic events, older demo cases). Birth date, full name and disbursement account are not returned.
  - `decision`: outcome, rules outcome, decision time, rule set and model versions, score, grade, probability of default, each rule result, the triggers, the score reasons (staff text only), the borrower reason codes, the recommended terms, and one row per check with its provider mode and a short result. It is null until the decision runs.
- **The decision record stores the recommended terms** that `DecisionMade` already announces (amount, tenor, annual rate; none unless approved). The case view reads them from the record instead of recomputing them.
- **New staff `case` screen** at `/case/<id>`, opened from each All applications row, laid out after the prototype: header facts, stage strip, decision banner, decision summary, policy rule results, checks with a "Simulated" or "Sandbox" badge per non-live check, and the activity history, newest first. It is read-only: there is no actions card, so F6's declined case shows no actions.
- **Demo seed:** Synthetic Applicant Three and Four are now submitted through the real intake service as the F1 persona (`SYN-F1-PRIME`, ₱150,000 over 24 months) and the F6 persona (`SYN-F6-SANCTIONS`, ₱50,000 over 12 months). The real pipeline decides them, so the staff screen and its tests have a genuine approved and knockout-declined case. Names and stages stay as `workflow-case-tracking` requires.

## Capabilities

### New Capabilities

- `workflow-case-view`: the unified case detail (application, decision, checks with provider mode), its access rules, the decided demo cases, and the staff `case` screen.

### Modified Capabilities

- `decisioning-decision-pipeline`: the reproducible decision record also holds the recommended terms.

## Impact

- **Nest modules:**
  - `workflow`: imports `IntakeModule` (`IntakeService.get`) and `DecisioningModule` (`DecisionsService.findByApplication`) through their `index.ts` (ADR-0001 R2). It gets a richer detail DTO.
  - `decisioning`: the pipeline writes the recommended terms, and the entity gains three columns for them.
- **Database:** one migration adds three nullable columns to `decision_records`: `recommended_amount` and `recommended_annual_rate`, both `numeric` (ADR-0003 R2), and `recommended_tenor_months`. A check keeps the three all set or all null. Existing records keep null. The immutability trigger is unchanged.
- **API contract:** the `CaseDetailDto` schema grows in `openapi.json`. There are no new routes.
- **Staff app:**
  - New `app/(shell)/case/[id]/page.tsx` and `loading.tsx`.
  - Applicant names on All applications link to the case.
- **Seed and tests:**
  - `seedDemoData` boots an application context to submit the two personas.
  - The API test global setup and the Playwright API server keep calling the seed as before.
- **Dependencies:** none.

## Out of scope

- Credit memo, notes, information requests, the actions card, the bureau and relationship (core) detail cards, statement analysis, documents (#21), the "Decision record" modal, gov ID reveal, SLA and owner.
- The score-band scale bar, which needs the rule set parameters on the read path.
- Showing the AML escalation status (#25).
- Labelling the core prefill's provider mode on the case. The core detail card that would show it is out of scope.
