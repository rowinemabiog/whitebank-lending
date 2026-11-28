**Whitebank**

*Built by WhiteCloak*

*WhiteBank Lending · Product Requirements Document*

# Every loan, from application to collection, on one platform.

White-label loan origination, decisioning and collections, pre-integrated with WhiteBank apps and WhiteBank core banking.

- **9** user roles
- **12** capability areas
- **8** user flows
- **139** requirements

---

# Part I · Context

*Background*

## How WhiteBank got here

For most of our history we built what customers touch: the mobile and web apps a bank puts in front of its customers. The systems behind them, and especially the core, belonged to someone else. WhiteBank Lending is the first product we can build because we now own both ends of the chain.

*Then · Stage 1*

### Digital channels

- Customer channels *WhiteBank*
- Back office and admin *Bank or vendor*
- Lending: origination, decisioning, collections *Bank or vendor*
- Core banking *Bank or vendor*

We built the customer-facing apps for banks. The team behind Whitebank built UnionBank Online, the top-rated digital banking app in the Philippines from 2018 to 2023, and took UnionDigital Bank to MVP in five months.

> Every change that needed the core waited on the core vendor. We integrated with it but never owned it.

*Then · Stage 2*

### Whitebank Retail

- Customer channels *WhiteBank*
- Back office and admin *WhiteBank*
- Lending: origination, decisioning, collections *Bank or vendor*
- Core banking *Bank or vendor*

We packaged channels with a back office and admin platform and an integration layer, white-labelled and operated by WC as a subscription.

> Banks got a full digital front, but products, pricing and accounts still lived in a core we could not change.

*Now · Stage 3*

### WhiteBank Core

- Customer channels *WhiteBank*
- Back office and admin *WhiteBank*
- Lending: origination, decisioning, collections *Bank or vendor*
- Core banking *WhiteBank*

We built our own core banking system, so the loan account, deposits, payments and product catalogue can sit inside the WhiteBank family too.

> We now own both ends of the chain: the channel where a customer applies and the core where the loan lives.

*Next · Stage 4*

### WhiteBank Lending

- Customer channels *WhiteBank*
- Back office and admin *WhiteBank*
- Lending: origination, decisioning, collections *WhiteBank*
- Core banking *WhiteBank*

We build the layer in between: origination, decisioning and collections, pre-integrated with our apps and our core.

> One vendor, one stack, from loan application to collection. A bank configures a loan product instead of commissioning an integration.

*Legend: Built and run by WhiteBank · Owned by the bank or another vendor · What this PRD adds*

### What changes for a bank

**Before**

A bank buys an app from one vendor, an origination system from another, a decision engine from a third, and pays for the integrations between them and its core.

**With WhiteBank Lending**

Apps, lending and core arrive pre-integrated. Launching a loan product is configuration in one admin, not a multi-vendor project.

**For WC**

Lending is the product that turns WhiteBank from a set of components into a complete digital bank we can sell, run and improve end to end.

*Customer journey*

## A borrower’s journey, end to end

The borrower never sees WhiteBank Lending. They see their bank’s app. This map shows what happens behind each moment of their loan, who in the bank is involved, and where the core takes over. Scroll sideways to follow the journey.

| Stage | 01 Discover | 02 Apply | 03 Checks | 04 Decision | 05 Offer and sign | 06 Funds | 07 Repay | 08 Get help |
|---|---|---|---|---|---|---|---|---|
| Borrower does | Sees a pre-qualified offer in the app; tries the loan calculator. | Fills a short form pre-filled from the bank profile; uploads a payslip; gives consent. | Waits under a minute with honest progress. | Sees approved, in review, or a respectful decline. | Reviews the disclosure statement, accepts, e-signs. | Money arrives in the chosen account. | Checks balance and due date; sets up auto-debit. | Requests restructuring, a payoff quote or a top-up. |
| WhiteBank Lending | Eligibility pre-check; quote from the core calculation API. | Configured form, consent record, duplicate check, save and resume. | eKYC, AML, fraud, bureau pull, OCR income extraction. | Policy rules, AI score, decision bands, decision record. | Documents generated from templates; e-signature tracked. | Pre-booking checklist; booking request with idempotency. | Reminders; loan views read live from core. | Collections strategy, contact rules, restructuring workflow. |
| Bank staff | — | Branch officer keys in walk-in applications. | — | Loan officer and approver handle referred cases. | Counter-offers from the approver. | Loan operations books with maker-checker. | — | Collections works the case; approver signs off. |
| Core banking | Product catalogue and repayment calculation. | Customer profile and KYC status. | Balances, salary inflows, repayment history. | — | — | Loan account created; disbursement. | Schedule and repayments: system of record. | Restructure and write-off booked. |
| What matters | The offer feels personal, and the numbers match what gets booked. | Under 10 minutes; never re-type what the bank already knows. | Fast, and an outage routes to a person instead of a decline. | Plain-language status; never internal scores. | Clear total cost of credit before signing. | Same day for unsecured loans. | One version of the truth on every screen. | Help offered early, within fair collection rules. |
| Requirements | PC-008 · INT-004 · INT-011 | INT-001 to INT-007 · CMP-001 | IH-001 to IH-005 · DOC-002 | DEC · AIS · WF-006 to WF-010 | DOC-004 · DOC-005 · CMP-002 · WF-009 | BKG-001 to BKG-005 | SS-003 · SS-004 · CLX-003 | SS-006 to SS-008 · CLX |

---

# Part II · Product requirements

*Section 01*

## Overview

WhiteBank Lending is a white-label loan origination, decisioning and collections platform for banks and lenders. It sits between the bank's channels and WhiteBank core banking: it captures applications, runs checks, decides most cases automatically, routes exceptions to staff, prepares and books approved loans in the core, and runs collections afterwards. Bank staff use it as one web application with one navigation; WhiteBank's own team uses a separate platform console. This version of the PRD is updated to match the clickable prototype built in Claude Design.

| ITEM | DETAIL |
|---|---|
| Product family | WhiteBank (white-label digital banking) |
| Related systems | WhiteBank mobile and web apps, WhiteBank backoffice and admin platform, WhiteBank core banking |
| Prototype | WhiteBank Lending prototype (Claude Design): one shell, nine roles, staff and configuration screens; borrower apps not included |

**In scope:** loan product configuration, multi-channel application intake, workflow and case management, rules and AI-based credit decisioning, third-party data integrations (credit bureaus, KYC, AML, fraud), document management and e-signature, collateral management, booking and disbursement handoff to core, borrower self-service, collections and recovery, and lending analytics.

**Out of scope:** loan accounting, interest accrual and repayment schedule calculation (owned by WhiteBank core), general ledger, treasury and funding, deposit products, and the client bank's own credit policy content (the platform makes policy configurable; it does not author it).

### Capabilities at a glance

Twelve capability areas make up the product; each maps to a navigation group in the prototype and to requirements in sections 6 and 7.

| CAPABILITY | WHAT IT DOES | PRIMARY USERS | REQUIREMENTS |
|---|---|---|---|
| Application intake | Captures applications from the WhiteBank apps (via APIs), branch staff and emailed or paper files; pre-fills known customers; records consent; detects duplicates | Branch officer, loan officer | 6.2 |
| Work management | Queues, assignment, SLA timers and escalation, staff notifications | All operational roles | 6.3 |
| Case review and approval | One case view with checks, bureau, core relationship data, rule results and AI recommendation; information requests, credit memo, counter-offers, approval by authority, credit committee voting | Loan officer, approver | 6.3, 7.4 |
| Decisioning | Policy rules, decision bands, referral triggers, reason codes and test harness, all no-code and versioned | Credit risk manager | 7.2 |
| AI credit scoring | Explainable scores with reason codes, shadow mode, model registry, monitoring, fairness testing, override capture, automation controls and kill switch | Credit risk manager | 7.3, 7.5 |
| Documents and e-signature | Upload and OCR with mismatch flags, document checklists, template generation, e-signature, bank statement analysis, versioned storage | Loan officer, loan operations | 6.4 |
| Collateral | Collateral register, appraisal, loan-to-value checks, liens and insurance, re-appraisal and release, deposit holds | Loan operations, loan officer | 6.5 |
| Booking and disbursement | Pre-booking checklist, loan account creation in core, disbursement to borrower or third party, booking exception queue | Loan operations | 6.6 |
| Collections and recovery | Delinquency buckets, collector queues, reminders, promises to pay, contact rules, restructuring, write-off and recovery | Collections | 6.8 |
| Reports and compliance | Origination, SLA, decisioning, portfolio and collections reports; regulatory and bureau extracts; audit log, consent, data requests, AML, related-party, segregation of duties, model governance | Credit risk, compliance, management | 6.9, 12 |
| Configuration | Products, workflows, approval matrix, templates, notifications, collection strategies, integrations, API access, users, tenant settings, feature flags; all versioned with maker-checker | Tenant administrator, credit risk manager | 6.1, 6.10, 6.11, 9 |
| Platform console (Phase 2) | Tenant onboarding, deployment type and region, platform health; no borrower data | WhiteBank platform operator | 6.11, 11 |

> Borrower self-service (section 6.7) is delivered inside the WhiteBank mobile and web apps through the lending APIs; it is not part of the staff application or the prototype.

*Section 02*

## Vision, problem and goals

**Vision:** any WhiteBank client can launch a fully digital, mostly automated loan product in weeks, using one pre-integrated stack from application to collection.

**Problem.** Banks and lenders typically stitch together a separate LOS, decision engine, document tool, bureau connectors and core, often from different vendors. The result is long implementation timelines, manual re-keying between systems, slow turnaround for borrowers, and credit decisions that depend on staff reading scattered reports. Smaller banks frequently run lending on spreadsheets, email and manual core entry.

Target customers.

- Small and mid-sized banks (thrift, rural and commercial) modernising lending
- Digital banks and neobanks launching credit products
- Lending and financing companies, including salary, consumer and auto lenders
- Existing WhiteBank clients adding lending to their app

Product goals.

1. Cut time-to-launch for a new loan product to weeks through configuration, not code.
2. Automate most credit decisions, routing only genuine exceptions to humans.
3. Give staff a single, explainable view of every applicant.
4. Make compliance and auditability standard in every deployment.
5. Create a cross-sell path from WhiteBank apps and core into lending.

Success metrics (targets are initial proposals for product leadership to confirm).

| METRIC | DEFINITION | INITIAL TARGET |
|---|---|---|
| Straight-through processing rate | Share of applications decided with no human touch | 60% or higher for unsecured consumer loans after model maturity |
| Time to decision (auto) | Submission to decision, auto-decided cases | Under 5 minutes |
| Time to decision (referred) | Submission to decision, referred cases | Under 1 business day |
| Time to cash | Approval to disbursement | Same day for unsecured loans |
| Application completion rate | Started vs submitted digital applications | 70% or higher |
| New product setup time | Configuring a new loan product in an existing tenant | Under 2 weeks, no code changes |
| Client implementation time | Contract to first live loan for a new tenant | Under 12 weeks |
| Decision auditability | Decisions reproducible with inputs, rule and model versions | 100% |
| Model performance | Default rate of auto-approved loans vs bank risk appetite | Within each client's agreed tolerance |

*Section 03*

## Guiding principles

Three principles govern every design decision. When a requirement conflicts with one of them, the principle wins unless product leadership signs off on an exception.

*P1*

#### Configurability is the product

Each bank's credit policy, approval matrix, documents, pricing and workflow are tenant configuration in the Configuration section, never code changes.

*P2*

#### A clear line with the core

WhiteBank Lending owns the application and the decision. WhiteBank core owns the loan account once booked.

*P3*

#### Compliance is built in

Consent, disclosures, audit trails, retention, bureau submission, model governance and access control ship as standard, configurable features.

P1 in practice:

- Loan products, eligibility rules, decision bands, referral triggers, workflows, approval limits, document checklists, notification templates and form fields are all configurable per tenant and per product.
- Configuration is versioned, with draft, review and publish states, maker-checker approval, and rollback.
- Configuration changes apply to new applications only; in-flight applications keep the version they started on.
- Configuration can be exported and imported between environments (UAT to production) and used as templates for new tenants.

P2 in practice:

- Lending never calculates repayment schedules, accruals or balances as a system of record. For quotes and offers it calls the core's calculation API so figures always match what gets booked.
- Loan product servicing parameters (amortisation method, interest basis, fees, penalties) are mastered in the core product catalogue. The lending configurator references core products and adds origination-only attributes on top.
- After booking, borrower and staff views of the loan read live from the core. Lending stores only a reference to the core account plus origination history.

P3 in practice: a new client deployment configures compliance; it does not build it.

*Section 04*

## Personas and user roles

**WhiteBank Lending has nine user roles:** eight for bank staff and one for WhiteBank's own operators. All nine use the same single application; roles only change what each person sees and can do. Borrowers are not users of WhiteBank Lending: they apply and manage loans in the WhiteBank mobile and web apps, which call the lending APIs. Roles are configurable; the table lists the default role templates shipped with the product.

| ROLE | PRIMARY GOALS | KEY PERMISSIONS |
|---|---|---|
| Branch officer | Capture assisted applications, follow up leads | Create and edit applications, upload documents, view own and branch queues |
| Loan officer / credit analyst | Review referred cases, verify data, recommend | Work referred queue, request documents, add credit memo, recommend decision, prepare committee packs |
| Approver (including credit committee) | Approve within delegated limits; decide high-value or exception cases in committee | Approve, decline or counter-offer within configured amount and risk limits; vote on committee cases when designated a committee member |
| Loan operations | Close, book and disburse approved loans | Verify conditions, generate documents, manage collateral, submit bookings and disbursements; a loan operations supervisor approves each booking as checker |
| Collections | Reduce delinquency, recover losses | Work collection queues, log contacts and promises to pay, propose restructuring and write-off; team leads also see team queues and performance |
| Credit risk manager | Own rules, scorecards, decision bands and models | Draft, test and publish rules, products, approval matrix and models; a second user (tenant administrator or another credit risk manager) approves each change |
| Compliance / audit | Verify adherence and investigate | Read-only access to every screen, plus the Compliance section |
| Tenant administrator | Configure the bank's tenant | Manage configuration, users, roles and integrations for the tenant; draft rule and product changes, or approve changes drafted by credit risk |
| WhiteBank platform operator | Onboard banks, monitor health (Phase 2, with multi-tenancy) | Platform console only: tenant provisioning, integration credentials, platform monitoring; no access to borrower data |

Users, roles, single sign-on and permission management reuse the existing WhiteBank backoffice identity and access module (`LND-PLT-001`).

### 4.1 Access by role

Each role lands on the screen it uses most and sees only its navigation groups; actions a role cannot take are hidden. These are the default role templates as built in the prototype; tenants can rename, merge or add roles (`LND-PLT-001`).

| ROLE | PERSON IN PROTOTYPE | LANDS ON | NAVIGATION GROUPS |
|---|---|---|---|
| Branch officer | Grace Lim | Work queues | My work, Applications |
| Loan officer / credit analyst | Paolo Tan | Work queues | My work (including Credit committee pack), Applications, Collateral, Reports |
| Approver (including credit committee) | Rina Aquino | Approvals | My work (including Approvals and Credit committee voting), Applications, Collections (Restructuring, Write-off and recovery), Reports |
| Loan operations | Marco Bautista | Booking | My work, Closing and booking (including booking checks for supervisors), Collateral |
| Collections | Jun Ramos | Collector queue | Collections, Reports |
| Credit risk manager | Celia Ortiz | Decisioning dashboard | Reports, Collateral, Configuration (Products, Approval matrix, Decisioning, AI models) |
| Compliance / audit | Diane Yu | Audit log | All groups, read-only, plus Compliance |
| Tenant administrator | Leo Santiago | Products | Configuration, Reports, Compliance (audit log) |
| WhiteBank platform operator (Phase 2) | Kim Navarro | Tenants | Platform console only |

### 4.2 Features by role

**Each feature passes between roles:** branch officers and loan officers prepare, approvers decide, loan operations execute, collections service, credit risk and tenant administrators configure, and compliance oversees everything read-only. The matrix shows what each role does in each feature.

> **Key:**
>
>  Owns (orange) = does the work · Approves (lavender) = decides or signs off · Configures (blue) = sets up how the feature works · Contributes = provides input another role acts on · Views = read-only · — = no access

| Feature | Branch Officer | Loan Officer | Approver | Loan Ops | Collections | Credit Risk | Compliance | Tenant Admin | WhiteBank Operator |
|---|---|---|---|---|---|---|---|---|---|
| Assisted and email or file intake | Owns | Owns | Views | — | — | Views | Views | — | — |
| Work queues and SLA | Owns | Owns | Owns | Owns | Owns | Views | Views | Configures | — |
| Case review and credit memo | Contributes | Owns | Views | Views | — | Views | Views | — | — |
| Information requests to borrower | Contributes | Owns | — | — | — | — | Views | — | — |
| Credit decision and counter-offer | — | Contributes | Approves | — | — | Views | Views | — | — |
| Credit committee | — | Contributes | Approves | — | — | Views | Views | — | — |
| Overrides of the AI recommendation | — | Contributes | Approves | — | — | Views | Views | — | — |
| Documents and e-signature | Contributes | Contributes | — | Owns | — | — | Views | — | — |
| Collateral, appraisal and loan-to-value | — | Contributes | Approves | Owns | — | Views | Views | — | — |
| Booking and disbursement | — | — | — | Owns | — | — | Views | — | — |
| Booking exceptions | — | — | — | Owns | — | — | Views | — | — |
| Collector queue and promises to pay | — | — | — | — | Owns | Views | Views | — | — |
| Restructuring | — | — | Approves | Contributes | Owns | Views | Views | — | — |
| Write-off and recovery | — | — | Approves | — | Owns | Views | Views | — | — |
| Rules, bands and referral triggers | — | — | — | — | — | Configures | Views | Configures | — |
| AI models and automation controls | — | — | — | — | — | Configures | Views | Views | — |
| Products and approval matrix | — | — | — | — | — | Configures | Views | Configures | — |
| Workflows, templates, notifications, collection strategies | — | — | — | — | — | — | Views | Configures | — |
| Integrations and API access | — | — | — | — | — | — | Views | Configures | Configures |
| Users, roles and tenant settings | — | — | — | — | — | — | Views | Configures | Contributes |
| Reports | — | Views | Views | — | Views | Views | Views | Views | — |
| Compliance and audit | — | — | — | — | — | — | Owns | Views | — |
| Platform console (Phase 2) | — | — | — | — | — | — | — | — | Owns |

Owns Approves Configures Contributes Views · — no access

Maker-checker applies wherever a role configures, books, disburses, overrides or writes off: a second user with the right authority must approve before the change takes effect (`LND-WF-005`). Bookings and disbursements are checked by a loan operations supervisor; rule, product and model changes by a second credit risk manager or the tenant administrator, whichever did not draft them; overrides, restructuring and write-offs by an approver.

*Section 05*

## Solution context

WhiteBank Lending is a new layer between WhiteBank's channels and its core: channels capture, lending decides and orchestrates, and the core books and services.

Channels

Mobile appBorrowers

Web appBorrowers

Staff workspaceBank staff, one application

↓ same lending APIs and decision pipeline

WhiteBank Lending

Product configurator

Application intake

Workflow and cases

Decisioning and AI scoring

Documents and e-sign

Collateral management

Booking and disbursement

Borrower self-service APIs

Collections and recovery

Analytics and reporting

Integration hub · adapters, retries, logging, credentials

External providers

Credit bureaus

eKYC, AML, fraud

E-sign, OCR, appraisers

WhiteBank core and backoffice

Loan account of record

Payments and events

Identity, roles, audit

All three channels use the same lending APIs and decision pipeline. External providers are reached only through the integration hub, and the core remains the loan account of record (principle P2). Identity, roles, audit and notifications come from existing backoffice services rather than being rebuilt.

### 5.1 Information architecture

Bank staff use one application with one shell; configuration is a section of the same navigation, not a separate admin app. The header holds the tenant logo, global search (customers, applications, loans), notifications, the signed-in user and, in the prototype only, a role switcher. Phase 2 screens carry a "Phase 2" tag.

| NAVIGATION GROUP | SCREENS | REQUIREMENTS |
|---|---|---|
| My work | Work queues (case view, credit memo), SLA watch, Approvals (counter-offer), Credit committee | WF-002 to WF-011 |
| Applications | All applications, New assisted application (document upload and OCR), Email and file intake | INT-002 to INT-007, INT-010, DOC-001, DOC-002 |
| Closing and booking | Documents and signing (generation, e-signature tracker, document repository, bank statement analysis), Booking (pre-booking checklist), Disbursements (staged disbursement, Phase 2), Booking exceptions | DOC-003 to DOC-007, BKG-001 to BKG-006 |
| Collateral | Collateral register (record, appraisal, loan-to-value, liens and insurance, re-appraisal and release), Deposit holds | COL-001 to COL-006 |
| Collections | Delinquency overview, Collector queue (collection case), Restructuring, Write-off and recovery, Agency assignment (Phase 2) | CLX-001 to CLX-008 |
| Reports | Origination funnel, Turnaround and SLA, Decisioning dashboard, Portfolio quality, Collections performance, Scheduled reports and data feed, Regulatory extracts | RPT-001 to RPT-007, CMP-003 |
| Compliance | Audit log, Consent records, Data subject requests, AML escalations, Related-party lending, Segregation of duties, Model governance, Fair collection oversight | PLT-004, CMP-001 to CMP-011 |
| Configuration | Products (product setup, export and import), Workflows (queues and assignment, maker-checker), Approval matrix, Documents and templates (retention rules), Notifications (delivery log), Collection strategies, Decisioning (pipeline, rules, rule editor, derived variables, bands, triggers, reason codes, test harness, external decision engine, champion/challenger, decision record), AI models (registry, model detail, feature sources, prohibited features, shadow mode, explainability, monitoring, fairness, overrides, automation controls, pooled model settings), Integrations (provider settings, external call log, provider costs), API access, Users and roles, Tenant settings, Modules and feature flags | PC-001 to PC-009, WF-001, WF-004, WF-005, NTF-001 to NTF-003, IH-001 to IH-006, DEC-001 to DEC-009, AIS-001 to AIS-012, PLT-001, PLT-003, PLT-005, PLT-006 |
| Platform console (WhiteBank operators only, Phase 2) | Tenants, Onboard a tenant, Platform health | PLT-002, NFR-001, NFR-007, NFR-012 |

Every configuration screen shares one versioning pattern: a version badge (Draft, In review, Published, Archived), save draft, submit for review, approve and publish by a second user, roll back, a diff against the published version, and a note that changes apply to new applications only (`LND-PC-005`, `LND-PC-006`).

*Section 06*

## Functional requirements

Requirements are grouped by module and identified as LND-<module>-<number>. Priority maps to release phase (section 13): P1 = phase 1, P2 = phase 2. Decisioning requirements are in section 7 and integration requirements in section 9.

### 6.1 Loan product configurator (PC)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-PC-001` | Tenant administrators create loan products by referencing a core product and adding origination attributes: channels, eligibility, required documents, decision configuration, workflow, approval matrix. | P1 |
| `LND-PC-002` | Configure amount and tenor ranges, pricing grids (by risk grade, segment, channel), fees and promotional rates, within limits allowed by the core product. | P1 |
| `LND-PC-003` | Configure application form fields per product and channel (required, optional, hidden), with validation rules and conditional display. | P1 |
| `LND-PC-004` | Configure document checklists per product, with conditions (for example, "self-employed requires 6 months bank statements"). | P1 |
| `LND-PC-005` | Configuration versioning with draft, review, publish and rollback, under maker-checker control. | P1 |
| `LND-PC-006` | In-flight applications are pinned to the configuration version they started on. | P1 |
| `LND-PC-007` | Export and import configuration between environments (UAT to production). Reusable templates for onboarding additional banks follow with multi-tenancy in phase 2. | P1 |
| `LND-PC-008` | Product eligibility pre-check API for marketing and pre-approved offers. | P1 |
| `LND-PC-009` | Configure secured-loan attributes: accepted collateral types, loan-to-value limits, insurance requirements. | P1 |

### 6.2 Application intake (INT)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-INT-001` | Embeddable loan application journey (SDK and APIs) for WhiteBank mobile and web apps, driven by product configuration. | P1 |
| `LND-INT-002` | Pre-fill known customer data from core and existing KYC records for existing customers. | P1 |
| `LND-INT-003` | Save and resume applications across devices and channels for 30 days (configurable). | P1 |
| `LND-INT-004` | Loan calculator and indicative offer using core calculation APIs. | P1 |
| `LND-INT-005` | Staff-assisted intake screens in the backoffice, including on behalf of walk-in customers, with the same rules as digital. | P1 |
| `LND-INT-006` | Explicit consent capture (credit check, data processing, terms) with timestamp, version of terms and channel stored. | P1 |
| `LND-INT-007` | Duplicate application detection by customer and product. | P1 |
| `LND-INT-010` | Email and file intake: upload an emailed document bundle or a partner's spreadsheet of applications, extract data with OCR, and create draft applications for staff review. | P1 |
| `LND-INT-011` | Lead capture from campaigns and pre-approved offer acceptance. | P1 |

### 6.3 Workflow and case management (WF)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-WF-001` | Configurable workflow stages per product (for example: draft, submitted, checks, decision, review, approval, documentation, booking, disbursed, closed). | P1 |
| `LND-WF-002` | Work queues by role, branch, product and priority, with assignment rules (round robin, skill-based, manual pick). | P1 |
| `LND-WF-003` | SLA timers per stage with escalation and breach alerts. | P1 |
| `LND-WF-004` | Approval matrix by amount, product, risk grade and exception type, with delegated authority levels. | P1 |
| `LND-WF-005` | Maker-checker on configured actions (approval, override, booking, disbursement). | P1 |
| `LND-WF-006` | Unified case view: application data, bureau summary, internal relationship data, rule results, AI score and reasons, documents, history and notes. | P1 |
| `LND-WF-007` | Request additional information or documents from the borrower, with the request appearing in their app. | P1 |
| `LND-WF-008` | Auto-generated credit memo from case data, editable by the analyst. | P1 |
| `LND-WF-009` | Counter-offer (different amount, tenor or pricing) that the borrower accepts or rejects in-app. | P1 |
| `LND-WF-010` | Credit committee workflow: case circulation, voting, quorum rules and minutes. | P1 |
| `LND-WF-011` | Full activity history on every case: who did what and when, with before and after values. | P1 |
| `LND-WF-012` | Withdrawal, expiry and cancellation handling with configurable time limits. | P1 |

### 6.4 Documents and e-signature (DOC)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-DOC-001` | Document upload from apps and backoffice with type tagging, size and format validation, and virus scanning. | P1 |
| `LND-DOC-002` | OCR and data extraction for IDs, payslips and bank statements, with extracted values flagged for mismatch against declared data. | P1 |
| `LND-DOC-003` | Document checklist tracking per case (received, verified, rejected with reason). | P1 |
| `LND-DOC-004` | Template-based generation of loan agreements, promissory notes, disclosure statements and approval letters, with merge fields. | P1 |
| `LND-DOC-005` | Electronic signature for borrower and bank signatories, with signature audit certificate stored. | P1 |
| `LND-DOC-006` | Versioned, immutable document storage with retention rules per document type. | P1 |
| `LND-DOC-007` | Bank statement analysis: income detection, recurring obligations, cash-flow indicators. | P1 |

### 6.5 Collateral management (COL)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-COL-001` | Register collateral by type (vehicle, real estate, deposit hold, others) with configurable attributes. | P1 |
| `LND-COL-002` | Appraisal request, assignment to appraisers, and capture of valuation reports. | P1 |
| `LND-COL-003` | Loan-to-value calculation and enforcement against product limits. | P1 |
| `LND-COL-004` | Track lien registration, insurance policies and expiry, with renewal alerts. | P1 |
| `LND-COL-005` | Re-appraisal schedules and collateral release on loan closure. | P1 |
| `LND-COL-006` | Deposit-secured loans place and release holds in core automatically. | P1 |

### 6.6 Booking and disbursement (BKG)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-BKG-001` | Pre-booking checklist: conditions precedent met, documents signed, approvals complete. | P1 |
| `LND-BKG-002` | Create the loan account in core via API with approved terms; store the core account reference. | P1 |
| `LND-BKG-003` | Trigger disbursement to the borrower's account or a third party (dealer, developer), including split disbursements. | P1 |
| `LND-BKG-004` | Idempotent booking: retries never create duplicate accounts or disbursements. | P1 |
| `LND-BKG-005` | Booking failure handling with a visible exception queue and reconciliation report. | P1 |
| `LND-BKG-006` | Tranche or staged disbursement for construction and project loans. | P2 |

### 6.7 Borrower self-service (SS)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-SS-001` | Application status tracker with plain-language stages and next actions. | P1 |
| `LND-SS-002` | Offer review and acceptance, including key terms and disclosure statement before signing. | P1 |
| `LND-SS-003` | Loan dashboard reading live from core: balance, next due date, schedule, payment history. | P1 |
| `LND-SS-004` | Repayment from linked accounts and auto-debit enrolment. | P1 |
| `LND-SS-005` | Statements and certificates (balance, full payment) on demand. | P1 |
| `LND-SS-006` | Prepayment and payoff quotes via core. | P1 |
| `LND-SS-007` | Restructuring or payment holiday requests routed to the bank's workflow. | P1 |
| `LND-SS-008` | Top-up and repeat-loan offers for eligible borrowers. | P1 |

### 6.8 Collections and recovery (CLX)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-CLX-001` | Daily delinquency feed from core with configurable buckets (for example 1–30, 31–60, 61–90, 90+ days). | P1 |
| `LND-CLX-002` | Rule-based collection strategies by bucket, product and risk: reminders, calls, field visits, escalation. | P1 |
| `LND-CLX-003` | Automated pre-due and overdue reminders via SMS, email and push. | P1 |
| `LND-CLX-004` | Collector work queues with contact logging, outcome codes and promise-to-pay tracking. | P1 |
| `LND-CLX-005` | Restructuring and settlement proposals with approval workflow, booked in core. | P1 |
| `LND-CLX-006` | External collection agency assignment, tracking and commission reporting. | P2 |
| `LND-CLX-007` | Contact rules enforcing permitted hours, frequency and fair-collection policies. | P1 |
| `LND-CLX-008` | Write-off recommendation workflow and recovery tracking post write-off. | P1 |

### 6.9 Analytics and reporting (RPT)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-RPT-001` | Origination funnel by channel and product: started, submitted, approved, declined, booked. | P1 |
| `LND-RPT-002` | Turnaround time and SLA compliance by stage, team and user. | P1 |
| `LND-RPT-003` | Decision mix: auto-approve, auto-decline, referred, overridden, with reason codes. | P1 |
| `LND-RPT-004` | Portfolio quality: vintage curves, delinquency roll rates, non-performing loan ratio. | P1 |
| `LND-RPT-005` | Collections performance: contact rate, promise-kept rate, cure rate, recovery. | P1 |
| `LND-RPT-006` | Scheduled report exports and a data feed to the client's data warehouse. | P1 |
| `LND-RPT-007` | Regulatory report data extracts (configurable per jurisdiction). | P1 |

### 6.10 Notifications (NTF)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-NTF-001` | Event-driven borrower notifications via push, SMS and email, using configurable templates per tenant and language. | P1 |
| `LND-NTF-002` | Staff notifications for assignments, SLA breaches and approvals. | P1 |
| `LND-NTF-003` | Notification delivery log per case. | P1 |

### 6.11 Platform and administration (PLT)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-PLT-001` | Reuse WhiteBank backoffice identity, roles, SSO and multi-factor authentication. | P1 |
| `LND-PLT-002` | Multi-tenant isolation of data, configuration and integration credentials, so several banks can share one deployment. | P2 |
| `LND-PLT-003` | Tenant branding and localisation (language, currency, date formats) inherited from WhiteBank app theming. | P1 |
| `LND-PLT-004` | Immutable audit log of all user, system and configuration actions, searchable by compliance. | P1 |
| `LND-PLT-005` | Holiday calendars and business-day rules per tenant for SLAs and due dates. | P1 |
| `LND-PLT-006` | Feature flags to switch modules on or off for the bank. | P1 |

*Section 07*

## Decisioning and AI credit scoring

Decisions are mostly automated through a layered pipeline: data gathering, hard policy rules, AI scoring, then configurable decision bands that auto-approve, refer to a human, or auto-decline. The AI model recommends; the bank's policy rules and decision bands decide.

### 7.1 Decision pipeline

1. **Data gathering** Application, bureau, KYC/AML/fraud, income, core data
2. **Policy rules** Deterministic knockouts; always first
3. **AI score** Score, grade, PD, terms, reason codes
4. **Decision bands** Per-product thresholds and triggers

**Auto-approve** Offer goes straight to the borrower

**Refer** Human review with full context and recorded rationale

**Auto-decline** Borrower-safe reason codes

Every path ends in an immutable decision record: inputs, rule version, model version, outcome.

1. **Data gathering.** Application data, credit bureau reports (for example TransUnion), KYC, AML and fraud results, verified income, and internal data from WhiteBank core (deposits, salary credits, transaction behaviour, existing loan performance).
2. **Hard policy rules.** Deterministic knockouts defined by the bank: age limits, sanctions hits, existing defaults, debt-to-income caps, blacklists. These always run before the model and cannot be overridden by it.
3. **AI scoring.** The model returns a risk score, risk grade, probability of default, recommended amount, tenor and pricing, and the top reason codes behind the score.
4. **Decision bands.** Per product, the bank configures score thresholds and referral triggers that map each case to auto-approve, refer, or auto-decline.
5. Human review for referred cases, with full context and recorded rationale.
6. Decision record stored with every input, rule version, model version and outcome.

### 7.2 Rules engine (DEC)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-DEC-001` | No-code rules editor for credit risk users: conditions on any application, bureau, internal or derived attribute, with AND/OR logic. | P1 |
| `LND-DEC-002` | Rule types: knockout, warning, referral trigger, derived variable (for example debt-to-income), pricing adjustment. | P1 |
| `LND-DEC-003` | Rule sets versioned and published under maker-checker, with effective dates. | P1 |
| `LND-DEC-004` | Test harness: run a draft rule set against sample or historical applications and compare outcomes with the live version before publishing. | P1 |
| `LND-DEC-005` | Decision bands per product: score thresholds, maximum auto-approval amount, and outcome mapping. | P1 |
| `LND-DEC-006` | Configurable referral triggers, including: grey-zone score, amount above auto-approval limit, policy exception, fraud or identity flag, thin-file or no bureau hit, declared vs verified income mismatch, related-party or insider applicant, missing data or low model confidence. | P1 |
| `LND-DEC-007` | Every decline carries standardised reason codes usable in borrower communication. | P1 |
| `LND-DEC-008` | Option to call an external decision engine instead of, or in addition to, the built-in one, for clients that already own one. | P1 |
| `LND-DEC-009` | Champion/challenger: route a configurable share of traffic to an alternative rule set or model and compare results. | P2 |

### 7.3 AI credit scoring (AIS)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-AIS-001` | Scoring service returns score, risk grade, probability of default, recommended terms and top reason codes within 2 seconds at the 95th percentile. | P1 |
| `LND-AIS-002` | Features combine bureau data, application data and WhiteBank core data (balances, inflows, transaction patterns, repayment history), subject to consent and licensing. | P1 |
| `LND-AIS-003` | Every score is explainable: per-decision reason codes generated from feature contributions, written in plain language for staff and mapped to borrower-safe decline reasons. | P1 |
| `LND-AIS-004` | Cold-start mode for new tenants: bureau score plus expert scorecard and rules, with no dependency on historical loan data. | P1 |
| `LND-AIS-005` | Tenant-specific models trained once a configurable minimum volume of repayment outcomes exists. | P1 |
| `LND-AIS-006` | Pooled cross-tenant models only where consent, bureau licences and client contracts expressly permit; the default is no pooling. | P2 |
| `LND-AIS-007` | Shadow mode: the model scores every application while humans decide, and the platform reports agreement rates and outcome performance before automation is enabled. | P1 |
| `LND-AIS-008` | Model registry: versioning, training data lineage, validation reports, approval sign-off and deployment history. | P1 |
| `LND-AIS-009` | Production monitoring: score distribution drift, feature drift, approval and default rates by segment, with alerts on thresholds. | P1 |
| `LND-AIS-010` | Fairness testing across available protected or proxy attributes before deployment and periodically after. | P1 |
| `LND-AIS-011` | Override capture: every human decision that differs from the recommendation records a reason, feeding model monitoring. | P1 |
| `LND-AIS-012` | Prohibited features list configurable per tenant and jurisdiction, enforced at training and scoring time. | P1 |

### 7.4 Human review experience

- The reviewer screen (`LND-WF-006`) shows the bureau summary, internal relationship data, each rule result as pass or fail, the AI score with reasons, the recommended decision and terms, documents, and the specific trigger that caused referral.
- Reviewers can approve, decline, counter-offer, request information, or escalate.
- Overriding the recommendation requires a reason code and free-text rationale; overrides above a configurable threshold require a second approver.

### 7.5 Automation rollout controls

- Each product launches with automation off or in shadow mode; tenants widen the auto-approve band in steps as performance data accumulates.
- A global kill switch per product returns all cases to manual review instantly, for incidents or model concerns.
- Straight-through processing rate, override rate and auto-approved loan performance are shown on a decisioning dashboard (`LND-RPT-003`).

*Section 08*

## User flows

Eight end-to-end flows define phase 1; each is clickable in the prototype and must be demonstrable in a test tenant before release. Borrower actions (applying, uploading, accepting, signing, paying) happen in the WhiteBank apps and reach these flows as case events.

### F1 Auto-approved personal loan (Maria Santos, ₱150,000)

| # | Lane | Step |
|---|---|---|
| 01 | Borrower · app | Applies in the app and gives consent |
| 02 | WhiteBank Lending | Pre-fills from core; runs KYC, AML, fraud and bureau |
| 03 | WhiteBank Lending | Rules pass · score 742 (A) · auto-approve *(decision)* |
| 04 | Borrower · app | Reviews disclosure, accepts and e-signs |
| 05 | Loan operations | Checklist passes; books with maker-checker |
| 06 | Core banking | Loan account created; ₱150,000 disbursed |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. Application arrives from the mobile app with consent recorded; known data pre-filled from core.
2. KYC, AML, fraud, bureau and income checks run; all policy rules pass.
3. AI score 742 (grade A) falls in the auto-approve band; the decision record is stored.
4. Borrower accepts the offer and e-signs; documents appear in the case repository.
5. Loan operations (Marco Bautista) sees the case pass the pre-booking checklist, books it in core with maker-checker, and disburses to the borrower's account.

> **Target:** application to cash in under 15 minutes, with no staff touch before booking where the tenant allows straight-through booking.

### F2 Referred thin-file applicant with counter-offer (Joel Reyes, ₱200,000)

| # | Lane | Step |
|---|---|---|
| 01 | WhiteBank Lending | Thin bureau file triggers referral *(decision)* |
| 02 | Loan officer | Reviews case: score 612 (C), reasons, rules |
| 03 | Loan officer | Requests 3 months of bank statements |
| 04 | Borrower · app | Uploads statements in the app |
| 05 | WhiteBank Lending | Statement analysis confirms income |
| 06 | Loan officer | Recommends ₱120,000 / 36 mo with reason code |
| 07 | Approver | Approves within ₱1,000,000 authority |
| 08 | Borrower · app | Accepts counter-offer and signs |
| 09 | Loan operations | Books and disburses |
| 10 | Core banking | Loan account created |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. Bureau returns a thin file; the referral trigger routes the case to the loan officer queue with an SLA timer.
2. Loan officer (Paolo Tan) reviews the case view: score 612 (grade C), reason codes, rule results, bureau summary and core relationship data.
3. Officer requests 3 months of bank statements; the request appears in the borrower's app.
4. Statements arrive; bank statement analysis confirms income.
5. Officer recommends ₱120,000 over 36 months; differing from the AI recommendation requires a reason code.
6. Approver (Rina Aquino) approves within her ₱1,000,000 authority; the counter-offer goes to the borrower, who accepts and signs.
7. Loan operations books and disburses.

> **Target:** decision within 1 business day of complete documents.

### F3 Branch-assisted application with income mismatch (Liza Navarro, ₱300,000)

| # | Lane | Step |
|---|---|---|
| 01 | Branch officer | Starts assisted application, pre-filled from core |
| 02 | Branch officer | Captures consent; scans payslip and ID |
| 03 | WhiteBank Lending | OCR flags income mismatch *(decision)* |
| 04 | Branch officer | Confirms the verified income |
| 05 | WhiteBank Lending | Same pipeline · referred: income mismatch *(decision)* |
| 06 | Loan officer | Reviews and recommends |
| 07 | Approver | Approves |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. Branch officer (Grace Lim) starts a new assisted application, pre-filled from core, with the loan calculator using core figures; consent captured on the customer's behalf.
2. Scanned payslip and ID are extracted by OCR; declared income differs from the payslip and is flagged.
3. The officer confirms the verified figure; the case follows the same decision pipeline as digital and is referred for income mismatch.
4. Review and approval continue as in F2.

### F4 Email or file intake

| # | Lane | Step |
|---|---|---|
| 01 | Branch officer | Receives email bundle or partner spreadsheet |
| 02 | Branch officer | Uploads in Email and file intake |
| 03 | WhiteBank Lending | OCR creates draft applications |
| 04 | Loan officer | Reviews and completes each draft |
| 05 | WhiteBank Lending | Submits drafts into the standard pipeline |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. A bundle arrives by email, or a partner (developer, employer HR) sends a spreadsheet or documents.
2. Branch or loan officer uploads it in Email and file intake; OCR extracts data and creates draft applications.
3. Staff review and complete each draft, then submit into the standard pipeline.

### F5 Home loan through committee (Carlo Mendoza, ₱4,500,000)

| # | Lane | Step |
|---|---|---|
| 01 | WhiteBank Lending | Referred: above authority limits *(decision)* |
| 02 | Loan operations | Registers condo unit as collateral |
| 03 | WhiteBank Lending | Appraisal ₱5.6M · LTV 80.4% vs 80% limit *(decision)* |
| 04 | Loan officer | Prepares committee pack |
| 05 | Approver | Committee votes; quorum and conditions |
| 06 | WhiteBank Lending | Minutes generated on the case |
| 07 | Loan operations | Documents, signatures, lien, insurance |
| 08 | Core banking | Booked; disbursed to developer |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. Application is referred because it exceeds the auto-approval and individual authority limits.
2. Collateral (condominium unit) is registered; appraisal returns ₱5,600,000; loan-to-value of 80.4% against an 80% limit raises a warning requiring approval or an amount change.
3. The case pack goes to credit committee; approvers vote with quorum tracked and conditions recorded; minutes are generated.
4. Loan operations generates documents, tracks signatures, confirms lien registration and insurance, books in core, and disburses to the developer.

### F6 Auto-decline and compliance escalation (Ramon Cruz, ₱50,000)

| # | Lane | Step |
|---|---|---|
| 01 | WhiteBank Lending | AML screening: sanctions hit |
| 02 | WhiteBank Lending | Knockout · auto-decline with reason codes *(decision)* |
| 03 | Borrower · app | Sees respectful decline, no scores |
| 04 | Compliance | Reviews AML escalation |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. AML screening returns a sanctions hit; the policy knockout auto-declines with reason codes.
2. The case is read-only and escalated to Compliance (Diane Yu) under AML escalations; the borrower sees a respectful decline without internal scores.

### F7 Delinquent loan through restructuring (Teresa Villanueva, 34 days past due)

| # | Lane | Step |
|---|---|---|
| 01 | Core banking | Daily feed: 34 days past due |
| 02 | WhiteBank Lending | Reminders sent by strategy |
| 03 | Collections | Works case; logs call and promise to pay |
| 04 | WhiteBank Lending | Contact rules block off-hours call *(decision)* |
| 05 | Borrower · app | Requests restructuring in the app |
| 06 | Approver | Approves restructuring |
| 07 | Core banking | Restructure booked |
| 08 | Collections | If needed: write-off and recovery tracking |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. The daily core feed places the loan in the 31–60 day bucket; automated reminders have already been sent.
2. Collections (Jun Ramos) works the case from the collector queue, logs a call and a promise to pay; contact rules block calls outside permitted hours.
3. Teresa requests restructuring in the app; the proposal is approved through workflow and booked in core.
4. If the account later qualifies, write-off is recommended, approved by authority level, and recoveries tracked.

### F8 Configuration and model change

| # | Lane | Step |
|---|---|---|
| 01 | Credit risk | Drafts a rule-set change |
| 02 | Credit risk | Runs test harness on past applications |
| 03 | Credit risk | Submits for review |
| 04 | Second approver | Second user approves and publishes |
| 05 | WhiteBank Lending | In-flight cases keep the old version |
| 06 | Credit risk | Shadow mode, then widens the auto band |
| 07 | Credit risk | Kill switch if anything goes wrong *(decision)* |

*Swimlane flow, read top to bottom. Steps marked (decision) are decision points.*

1. Credit risk manager (Celia Ortiz) drafts a rule-set change and runs it in the test harness against historical applications.
2. She submits it for review; a second user approves and publishes; in-flight applications stay on the old version.
3. For a new model, she runs shadow mode, reviews the agreement and outcome report, enables automation, and widens the auto-approve band in steps; the kill switch returns all cases to manual review instantly.

*Section 09*

## Integrations and APIs

All external services connect through an integration hub of reusable, tenant-configurable adapters, so a new client enables a provider rather than commissioning a build. Specific vendors per market are to be confirmed during provider selection.

### 9.1 Integration hub requirements (IH)

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-IH-001` | Adapter framework with a standard internal contract per service category, so providers can be swapped without changing workflows or rules. | P1 |
| `LND-IH-002` | Per-tenant provider selection and credentials, stored in a secrets vault; the client bank is the subscriber of record where providers require it. | P1 |
| `LND-IH-003` | Timeouts, retries with backoff, circuit breakers and fallback rules (for example, refer to human if the bureau is unavailable). | P1 |
| `LND-IH-004` | Raw request and response logging for every external call, retained per data-retention policy and masked in UI. | P1 |
| `LND-IH-005` | Result caching with configurable validity (for example, reuse a bureau report for 30 days within the same tenant). | P1 |
| `LND-IH-006` | Per-call cost tracking by provider for pass-through charges; broken down by bank once multi-tenancy arrives. | P1 |
| `LND-IH-007` | A simulated provider for every adapter, using synthetic data only: deterministic responses driven by test personas, and configurable delays, timeouts, outages and malformed replies. Used for development, demos, automated tests and training. | P1 |
| `LND-IH-008` | Provider mode per adapter (simulated, sandbox or live), set in configuration. Live mode cannot be enabled outside production, and anything produced in simulated or sandbox mode is labelled as such in the UI, the decision record and the audit log. | P1 |
| `LND-IH-009` | One conformance test suite per service category. Every simulated, sandbox and live provider must pass it before it can be enabled. | P1 |

### 9.2 External services

| CATEGORY | PURPOSE | EXAMPLE PROVIDERS | PRIORITY |
|---|---|---|---|
| Credit bureaus | Credit reports and scores; borrower data submission | TransUnion and other locally accredited bureaus | P1 |
| eKYC and identity | ID verification, face match, liveness | To be selected per market | P1 |
| AML and sanctions | Watchlist, PEP and adverse media screening | To be selected; reuse existing WhiteBank screening if available | P1 |
| Fraud | Device intelligence, identity and application fraud signals | To be selected | P1 |
| E-signature | Legally binding signatures and audit certificates | To be selected | P1 |
| OCR and document AI | Data extraction from IDs, payslips, statements | To be selected or built | P1 |
| SMS and email gateways | Borrower notifications | Reuse WhiteBank notification services | P1 |
| Income and employment verification | Employer, payroll or government records | To be selected per market | P1 |
| Appraisal and valuation | Property appraisers, vehicle price guides | To be selected | P1 |
| Collateral registries | Lien and mortgage registration status | Per jurisdiction | P2 |
| Collection agencies | Account placement and recovery updates | Per client | P2 |

### 9.3 WhiteBank internal interfaces

| INTERFACE | DIRECTION | KEY OPERATIONS |
|---|---|---|
| Core banking: customer | Lending reads | Customer profile, KYC status, accounts, relationship data |
| Core banking: products | Lending reads | Product catalogue, servicing parameters, rate limits |
| Core banking: calculation | Lending calls | Repayment schedule and quote calculation |
| Core banking: account | Lending writes | Create loan account, place and release holds |
| Core banking: payments | Lending writes | Disbursement, auto-debit mandate |
| Core banking: events | Core pushes | Repayments, delinquency status, closure, restructuring |
| Core banking: behavioural data | Lending reads | Balances, inflows and transaction aggregates for scoring |
| Mobile and web apps | Apps call | Application, documents, offers, status, loan dashboard (SDK + REST) |
| Backoffice platform | Embedded | Identity, roles, UI shell, audit, notifications |

### 9.4 Public lending API

- REST APIs with OpenAPI specifications for applications, documents, decisions, offers, status and loans, used by WhiteBank apps and client systems.
- Webhooks for application status changes, decisions, booking and delinquency events.
- OAuth 2.0 client credentials for client systems, with scopes limited to the tenant's own data; mutual TLS for bank-to-bank integrations.
- Versioned APIs with a deprecation policy of at least 12 months.
- A sandbox tenant with mock providers for client development.

### 9.5 Building integrations before provider contracts

Product teams build and test every integration before any bank signs provider contracts, and without paid or enterprise accounts. Each adapter ships with a simulated provider (`LND-IH-007`). Where a free route gives a more realistic test, the team uses it. Paid subscriptions are a go-live task for each client bank, which holds its own provider contracts.

| CATEGORY | BEFORE PROVIDER CONTRACTS | AT GO-LIVE |
|---|---|---|
| Credit bureaus | Simulator with sample reports for synthetic personas. The CIC submission file is still generated and validated in full against the published format. | The bank's own bureau subscriptions |
| eKYC and identity | Simulator, using the OCR route below for ID data | Provider chosen by the bank |
| AML and sanctions | Real screening against free public lists (the OFAC SDN list and the UN Security Council consolidated list) with fuzzy name matching | The bank's licensed screening tool, through the adapter |
| Fraud | Rules-based signals: velocity, duplicate identities, mismatched data | Fraud provider chosen by the bank |
| E-signature | Simulator, or a vendor's free developer sandbox to test a real signing flow | Provider chosen by the bank |
| OCR and document AI | Open-source OCR (Tesseract) on synthetic IDs and payslips | Document AI provider chosen by the bank |
| Bank statement and income analysis | Rule-based parser over synthetic statements | Provider chosen by the bank |
| SMS and email | A local mail catcher and an SMS log | WhiteBank notification services |
| Income verification and appraisal | Simulator | Providers chosen by the bank |
| WhiteBank core banking | WhiteBank core sandbox, which White Cloak runs | The bank's WhiteBank core |
| AI scoring | Models trained on public credit datasets or synthetic data, with the cold-start scorecard (`LND-AIS-004`) | Models trained on the bank's own history |

Vendor sandbox terms change, so confirm them before relying on one. Simulators follow each vendor's published API specification, so the switch to a live provider changes configuration, not workflows or rules.

*Section 10*

## Data model overview

The application is the central entity; everything produced during origination hangs off it, and the core account reference links it to servicing after booking. Engineering will refine this into a physical schema.

| ENTITY | DESCRIPTION | KEY RELATIONSHIPS |
|---|---|---|
| Tenant | A client bank or lender | Owns all configuration and data below |
| Loan product (origination) | Origination configuration referencing a core product | Has versions; references core product ID |
| Configuration version | Immutable published snapshot of product, rules, workflow | Pinned to each application |
| Party | Applicant, co-borrower, guarantor | Linked to core customer ID when known |
| Application | A request for credit | Has parties, product, version, documents, checks, decisions, tasks |
| Consent record | Consent type, terms version, timestamp, channel | Belongs to party and application |
| Document | Uploaded or generated file with type, status, extracted data | Belongs to application; stored in document store |
| Check result | Response from bureau, KYC, AML, fraud, income | Belongs to application; raw payload stored separately |
| Decision record | Outcome, rule results, score, reasons, rule and model versions, inputs snapshot | Belongs to application; immutable |
| Offer | Approved terms; may be a counter-offer | Belongs to decision; accepted or rejected by borrower |
| Task | Work item in a queue with assignee and SLA | Belongs to application or collection case |
| Collateral | Asset securing a loan, with valuations, liens, insurance | Linked to application and core account |
| Loan reference | Pointer to booked core loan account | One per booked application |
| Collection case | Delinquent loan under collection | References loan; has contacts, promises, actions |
| Model version | Registered AI model with metadata and validation | Referenced by decision records |
| Audit event | Who, what, when, before and after | Any entity |

**Data ownership rule:** balances, schedules and transactions are never copied into lending as a system of record; they are read from core on demand or cached read-only with a timestamp.

*Section 11*

## Non-functional requirements

Targets below are starting proposals for architecture review; final figures should align with WhiteBank core and app SLAs.

| ID | CATEGORY | REQUIREMENT |
|---|---|---|
| `LND-NFR-001` | Availability | 99.9% monthly for borrower-facing APIs and decisioning; planned maintenance outside business hours with notice. |
| `LND-NFR-002` | Performance | Borrower-facing API responses under 500 ms at the 95th percentile, excluding external provider time. |
| `LND-NFR-003` | Performance | End-to-end automated decision, including external checks, under 60 seconds at the 95th percentile. |
| `LND-NFR-004` | Scalability | One bank supports at least 10,000 applications per day and 500 concurrent staff users; services scale horizontally with load. |
| `LND-NFR-005` | Resilience | No loss of submitted applications on component failure; external provider outages degrade to referral, not rejection. |
| `LND-NFR-006` | Recovery | Recovery point objective of 15 minutes or less and recovery time objective of 4 hours or less. |
| `LND-NFR-007` | Multi-tenancy | Phase 1: one dedicated deployment for a single bank, with a tenant identifier on every record and every bank-specific setting held as configuration, never code. Phase 2: logical isolation of data, configuration, encryption keys and credentials so several banks can share one deployment, keeping dedicated deployment as an option. |
| `LND-NFR-008` | Security | Encryption in transit (TLS 1.2+) and at rest; field-level encryption for government IDs and financial data; secrets in a vault. |
| `LND-NFR-009` | Security | Role-based and attribute-based access control (by branch, product, amount); MFA for all staff. |
| `LND-NFR-010` | Security | Annual third-party penetration testing and continuous vulnerability scanning; OWASP ASVS alignment. |
| `LND-NFR-011` | Auditability | All decisions reproducible from stored inputs, rule version and model version. |
| `LND-NFR-012` | Observability | Centralised logging, metrics and tracing across services and external calls, with tenant-level dashboards and alerting. |
| `LND-NFR-013` | Usability | Borrower journeys meet WCAG 2.1 AA; a standard personal loan application completes in under 10 minutes. |
| `LND-NFR-014` | Localisation | Multi-language, multi-currency, configurable date and number formats. |
| `LND-NFR-015` | Deployment | Cloud-native, containerised, deployable to WhiteBank's standard hosting options, including client private cloud where required. |
| `LND-NFR-016` | Maintainability | API-first, modular services so modules (collections, collateral) can be sold and deployed independently. |

*Section 12*

## Compliance, security and governance

Compliance capabilities ship as configurable product features (principle P3). Exact obligations vary by jurisdiction, so each must be validated with legal counsel and the client bank's compliance team for every market WhiteBank sells into.

| ID | REQUIREMENT | PRIORITY |
|---|---|---|
| `LND-CMP-001` | Consent management: granular consents (credit check, data processing, marketing, data sharing) captured, versioned, viewable and revocable where law allows. | P1 |
| `LND-CMP-002` | Disclosure statements generated from approved terms (effective interest rate, total cost of credit, fees, schedule) and acknowledged before signing. | P1 |
| `LND-CMP-003` | Credit bureau data submission: periodic borrower and loan performance files in the bureau's required format, generated from core and lending data. | P1 |
| `LND-CMP-004` | Data privacy: data minimisation, purpose limitation, data subject access and correction requests, and configurable retention and deletion per data category. | P1 |
| `LND-CMP-005` | AML: screening at onboarding and before disbursement, with case escalation to the bank's compliance team; suspicious activity flags exported to the bank's AML system. | P1 |
| `LND-CMP-006` | Related-party and insider lending controls: flagging, mandatory referral and special approval workflows, with reporting. | P1 |
| `LND-CMP-007` | Fair lending: decline reason codes, prohibited-feature enforcement (`LND-AIS-012`) and fairness testing (`LND-AIS-010`). | P1 |
| `LND-CMP-008` | Model risk governance: documented development, independent validation, approval before deployment, monitoring and periodic revalidation, all recorded in the model registry. | P1 |
| `LND-CMP-009` | Fair collection practices: contact hour and frequency limits, scripts, and complaint logging. | P1 |
| `LND-CMP-010` | Complete, tamper-evident audit trail of applications, decisions, overrides, configuration and data access. | P1 |
| `LND-CMP-011` | Segregation of duties enforced by role design and maker-checker on sensitive actions. | P1 |
| `LND-CMP-012` | Data residency: tenant data stored in the region required by the client's regulator. | P1 |

> **Bureau and data licensing.**
>
>  Before building scoring features on bureau data, confirm with each bureau: who is the subscriber of record (default assumption: the client bank, with WhiteBank as technology provider), permitted purposes, whether data may be used for model training, and whether pooling across clients is permitted (default assumption: not permitted).

*Section 13*

## Release phasing

Phase 1 delivers consumer and secured lending across all channels, with full collections and recovery; phase 2 adds SME, embedded and advanced decisioning. Durations are for R&D to estimate; each phase closes only when its exit criteria are met.

| PHASE | SCOPE | EXIT CRITERIA |
|---|---|---|
| Phase 1: consumer and secured lending, all channels | All P1 requirements: product configurator, app, branch and email intake, workflow, approvals and credit committee, rules engine, AI scoring (cold-start, shadow mode, tenant-specific models, monitoring, fairness testing), bureau, KYC, AML, fraud, income and appraisal adapters, documents, e-signature and statement analysis, collateral management, booking and disbursement, borrower self-service, full collections and recovery including write-off workflows, bureau data submission, portfolio and regulatory reporting | User flows F1–F8 pass in a pilot tenant; at least one unsecured and one secured product live; collections live for at least one tenant; 100% of decisions reproducible; shadow-mode model report reviewed by the pilot client's risk team |
| Phase 2: SME, embedded and advanced decisioning | All P2 requirements, including multi-tenancy for additional banks (`LND-PLT-002`, `LND-NFR-007`), the platform console with tenant onboarding, and reusable bank templates, plus SME lending extensions (financial statement spreading, facilities and limits, covenant monitoring), BNPL and merchant-embedded lending, champion/challenger, pooled models where permitted, staged disbursement, collateral registry and collection agency integrations | Defined at phase 1 close based on client demand |

Phase 1 non-goals: multi-tenancy and the platform console (phase 1 serves one bank), SME and corporate lending, embedded lending, champion/challenger, pooled AI models, staged disbursement and external agency management are excluded from phase 1. Because phase 1 is broad, R&D should plan it as internal release waves (for example: unsecured digital journey first, then secured lending, then collections) so a pilot can go live before all of phase 1 is complete.

*Section 14*

## Assumptions, decisions and risks

### Assumptions

- WhiteBank core supports loan servicing (schedules, accruals, penalties, restructuring) and exposes APIs for product catalogue, calculation, account creation, holds, payments and events.
- WhiteBank backoffice identity, roles, audit and notification services can be reused by lending.
- Client banks hold their own bureau subscriptions and regulatory licences; WhiteBank acts as technology provider.
- Pilot clients will provide historical loan data or accept a cold-start scorecard for the MVP.

### Dependencies

- Core banking API gaps identified in the core boundary review are closed before phase 1 booking work starts.
- Commercial agreements with at least one bureau, one eKYC, one e-signature and one AML provider before pilot go-live. Until then, development, demos and testing run on simulated providers (section 9.5).
- A pilot client committed to phase 1 with a named product, credit policy and risk team.

### Decisions

- **First release:** personal, salary and home loans in the Philippines. The jurisdiction pack covers BSP requirements, CIC credit data submission, Truth in Lending disclosure statements, the Data Privacy Act and AMLA, validated with local counsel. Home loans make collateral management, appraisal and lien tracking (section 6.5) part of the first release.
- **AI scoring approach:** product engineers own the final design and may combine in-house models, partner models, bureau scores and scorecards, provided the result meets section 7.3 (explainability, shadow mode, model registry, monitoring).
- **Providers:** no preferred providers. Each client bank chooses its own, connected through the integration hub's standard adapters (`LND-IH-001`, `LND-IH-002`). Engineering evaluates the sample providers below to shape the adapter contracts.
- **Integrations before contracts:** every adapter is built and tested against a simulated provider, and no paid or enterprise provider accounts are needed during development (section 9.5). Live providers are connected per bank at go-live.
- **Hosting:** phase 1 runs as one dedicated deployment for a single bank, in-country or in the region its regulator requires. Shared multi-tenant hosting for several banks comes in phase 2, once the product is proven with the first bank.
- **Tenancy:** phase 1 serves one theoretical bank, with multi-tenancy deferred to phase 2. To keep that later step cheap, phase 1 still puts a tenant identifier on every record, keeps all bank-specific settings, branding and provider credentials in configuration, and never writes bank-specific code (`LND-NFR-007`).

### Risks

| RISK | IMPACT | MITIGATION |
|---|---|---|
| Core lacks needed loan servicing or API features | Delays booking; pressure to duplicate logic in lending | Run the core boundary review first; fund core gaps as part of the programme |
| Bureau licences restrict model training or pooling | Weaker AI models | Tenant-specific models by default; confirm terms early; strong use of WhiteBank core data |
| Model underperforms for new tenants | Higher defaults or low automation | Cold-start scorecard, shadow mode, gradual band widening, kill switch |
| Over-customisation per client | Fork in codebase, slow delivery | Enforce principle P1; product council approves any non-configurable request |
| Regulatory differences across markets | Rework per country | Jurisdiction packs for disclosures, reports and rules; legal review per market |
| External provider outages | Stalled applications | Fallback to referral, retries, circuit breakers, multi-provider support |
| Multi-tenancy added late | Costly rework across data, security and operations when the second bank signs | Tenant identifier on every record from day one; bank-specific settings only in configuration; isolation tests written before the second bank onboards |
| Simulated providers behave differently from real ones | Integration defects surface late, at pilot | Build simulators from vendors' published API specifications; run the conformance suites (`LND-IH-009`); test in the pilot bank's provider sandboxes before go-live |

### Sample providers for engineering evaluation

These are starting points for engineers to check, drawn from general market knowledge; none is vetted or endorsed, and each needs a check of local availability, pricing, accreditation and data residency.

| CATEGORY | SAMPLE PROVIDERS | NOTES |
|---|---|---|
| Credit bureaus (Philippines) | CIC (direct access as an accessing entity), TransUnion Philippines, CIBI Information, CRIF Philippines, Compuscan (Experian) | Only CIC-accredited special accessing entities may provide credit reports; confirm the current list on the [CIC accredited bureaus page](http://www.creditinfo.gov.ph/sae) |
| eKYC, ID verification and liveness | HyperVerge, ADVANCE.AI, Jumio, Onfido (Entrust), Veriff, Sumsub | Check support for Philippine government IDs, including PhilSys |
| AML and sanctions screening | LSEG World-Check, Dow Jones Risk & Compliance, ComplyAdvantage, LexisNexis Bridger Insight, Tookitaki | Many banks already license one; the adapter should accept the client's existing tool |
| Fraud detection | SEON, LexisNexis ThreatMetrix, BioCatch, Feedzai, TrustDecision | Covers device, identity, behavioural and application fraud signals |
| E-signature | DocuSign, Adobe Acrobat Sign, Dropbox Sign | Confirm legal recognition under the Philippine E-Commerce Act and each client's policy |
| OCR and document AI | Google Document AI, AWS Textract, Azure AI Document Intelligence, ABBYY | Test accuracy on local payslips, IDs and bank statements |
| Bank statement and income analysis | Perfios, Ocrolus | Supports `LND-DOC-007`; check coverage of Philippine bank statement formats |

### Glossary

| TERM | MEANING |
|---|---|
| LOS | Loan origination system: manages applications from intake to booking |
| STP | Straight-through processing: a decision made with no human touch |
| Decision band | Score range mapped to auto-approve, refer or auto-decline |
| Referral trigger | A condition that sends a case to human review regardless of score |
| Shadow mode | Model scores applications without affecting decisions, for validation |
| Cold start | Scoring a new tenant without its own historical loan data |
| Maker-checker | One user prepares an action, a second user approves it |
| Thin file | An applicant with little or no credit bureau history |
| Champion/challenger | Comparing a live strategy against an alternative on a share of traffic |
| Tenant | A bank or lender using WhiteBank Lending. Phase 1 runs one tenant; phase 2 lets several share one deployment |
| Multi-tenancy | Serving several banks from one deployment with their data, configuration and credentials kept strictly apart |

WhiteBank Lending · Product Requirements Document · Draft v0.1 · 25 November 2026 · Prepared by White Cloak Technologies, Inc. Confidential.
