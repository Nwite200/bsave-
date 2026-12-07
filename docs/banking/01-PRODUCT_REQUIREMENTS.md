# Budget S — Product Requirements Document (Digital Banking Platform)

**Version:** 1.0 draft for review
**Date:** 2026-12-07
**Status:** Awaiting product, compliance and partner review. No implementation authorised by this document alone.
**Basis:** existing Budget S lending platform at milestone `d61d0a9`, expanded — not rebuilt.

---

## 1. Product identity

**Product:** Budget S
**Business:** Budget Save International Limited
**Category:** Digital banking and financial-services platform
**Positioning:** “Your money. Your goals. Your financial future.”

Budget S is a customer-facing banking experience delivered through an authorised financial partner. The partner is the licensed institution; Budget S is the software and service layer.

**What changes:** Budget S stops being loan-first. Accounts, money movement, savings, budgeting and insight become primary. Loans remain one module.

**What does not change:** the existing React frontend, Laravel/PostgreSQL reference implementation, Android app, authentication, RBAC, audit, maker-checker, ledger discipline, AI restrictions and regulatory gate.

## 2. Hard constraints

1. No simulated bank accounts, balances, deposits, transfers or withdrawals in any customer-facing environment.
2. No invented account numbers, partner references, settlement references or receipts.
3. No claim that Budget S is a licensed bank.
4. No real customer funds held by Budget S outside an authorised arrangement.
5. No payment screenshot treated as confirmed funds.
6. No partner status shown as successful until the partner confirms it.
7. No AI-initiated money movement, approval or permission change.
8. No floating-point money; integer kobo in the Cloudflare target.
9. No production data migration or production deployment without explicit written approval.
10. No removal of the Laravel/PostgreSQL reference until parity is proven.

## 3. Personas

| Persona | Needs |
| --- | --- |
| Prospective customer | Understand the product, eligibility and partner protection before registering |
| Customer | Open an account, verify identity, receive money, pay out, save, budget, borrow, get help |
| Business owner | Business profile, business account, higher limits, statements |
| Support agent | See customer context, resolve issues without seeing secrets |
| KYC officer | Review identity documents and evidence |
| Operations manager | Run daily banking operations and escalations |
| Finance officer | Monitor settlement, fees and reconciliation |
| Reconciliation officer | Match partner ledger to internal records and clear exceptions |
| Risk/fraud officer | Monitor velocity, anomalies and blocked transactions |
| Compliance officer | Oversight, regulatory evidence, audit access |
| Auditor | Read-only access to immutable records |
| Super administrator | Platform configuration with maker-checker limits |
| Sandra (AI) | Guide, explain, prepare — never execute financial actions |

## 4. Product principles

1. **Partner ledger is authoritative** for funds held and transactions executed by the partner.
2. **Budget S records intent, status and reconciliation**, not invented balances.
3. **Every financial action is idempotent, auditable and reversible by compensating entry**, never by editing history.
4. **Show uncertainty honestly**: pending, processing, failed, reversed and unknown are distinct states.
5. **One customer, one identity**: existing customer, KYC and loan records connect to the new account model.
6. **Progressive trust**: limits and capabilities grow with KYC tier and risk status.
7. **No dead ends**: every failure state has a next step and a support path.

## 5. Functional requirements

### 5.1 Accounts

| ID | Requirement | Acceptance |
| --- | --- | --- |
| ACC-01 | Customer can request an account through the partner | Request records consent, KYC tier and partner response; no local account number is invented |
| ACC-02 | Partner-issued account number and bank name are displayed only after partner confirmation | UI shows “pending” until a verified partner response exists |
| ACC-03 | Show ledger and available balance distinctly where the partner supports both | Values carry source and timestamp; stale data is labelled |
| ACC-04 | Account status supports pending, active, restricted, frozen, closed | Each status has customer-facing explanation and support route |
| ACC-05 | Account details can be copied and a confirmation-of-account-name check is available where supported | No fabricated name enquiry result |
| ACC-06 | Account opening is resumable after KYC or partner failure | Draft state persists; duplicate submissions are idempotent |

### 5.2 Identity and KYC

| ID | Requirement | Acceptance |
| --- | --- | --- |
| KYC-01 | Reuse existing customer profile, documents, consents and KYC records | No duplicate identity store |
| KYC-02 | Tiered KYC maps to partner requirements and transaction limits | Tier and limits are server-enforced |
| KYC-03 | Document upload stores files privately in R2 with signed access | No public URLs; access is audited |
| KYC-04 | Review supports approve, reject, request more information with reasons | Maker-checker where policy requires |
| KYC-05 | Identity data is minimised in logs, AI context and analytics | Passwords, OTPs, PINs and raw documents never enter AI context |

### 5.3 Deposits

| ID | Requirement | Acceptance |
| --- | --- | --- |
| DEP-01 | Customer receives partner-supported deposit instructions with a unique reference | Reference is partner-issued or partner-validated |
| DEP-02 | Incoming deposits are credited only from verified partner webhook or authenticated query | Screenshot upload never credits an account |
| DEP-03 | Deposit states: pending, successful, failed, reversed | Each transition is audited with partner event id |
| DEP-04 | Duplicate/replayed webhooks are idempotent | One credit per partner event |
| DEP-05 | Deposit history and receipt are available | Receipt shows partner reference and timestamp |

### 5.4 Withdrawals

| ID | Requirement | Acceptance |
| --- | --- | --- |
| WDR-01 | Customer selects a verified destination account | Beneficiary verification is partner-supported |
| WDR-02 | Withdrawal shows amount, fee, total debit and destination before confirmation | Preview is server-calculated |
| WDR-03 | Step-up authentication (transaction PIN and/or biometric) is required | Server enforces; client cannot bypass |
| WDR-04 | Limits are enforced by tier, channel and risk | Exceeding limit returns a clear, actionable error |
| WDR-05 | Success is shown only after partner confirmation | Pending state until then; no optimistic “sent” copy |
| WDR-06 | Failure and reversal paths exist with reconciliation | Funds are never silently lost |

### 5.5 Transfers

| ID | Requirement | Acceptance |
| --- | --- | --- |
| TRF-01 | Internal transfer where the partner supports it | Both sides referenced by partner transaction ids |
| TRF-02 | External bank transfer through the partner | Beneficiary name enquiry where supported |
| TRF-03 | Idempotency key per instruction; retries cannot double-send | Duplicate request returns the original result |
| TRF-04 | Fees and disclosures shown before confirmation | Fee source is explicit |
| TRF-05 | Status, receipt, dispute and reversal flows exist | Every state maps to a partner state |
| TRF-06 | Beneficiary management with verification status | Unverified beneficiaries cannot receive funds |

### 5.6 Savings

| ID | Requirement | Acceptance |
| --- | --- | --- |
| SAV-01 | Distinguish planning goals from partner-held savings accounts | Clear label on every screen and statement |
| SAV-02 | Partner savings account opening and balances where offered | Only partner-confirmed values |
| SAV-03 | Goals: target, date, category, recurring plan, progress | Progress derives from confirmed contributions only |
| SAV-04 | Contributions move money only through partner-authorised rails | No internal IOU balances |
| SAV-05 | Withdrawal/maturity instructions follow product terms | Terms displayed before acceptance |
| SAV-06 | No guaranteed return claims without contractual and legal approval | Marketing copy reviewed |

### 5.7 Personal finance

| ID | Requirement | Acceptance |
| --- | --- | --- |
| PFM-01 | Manual income and expense entry with categories | Amounts are integer kobo |
| PFM-02 | Optional import of authorised bank transactions | Import is traceable and de-duplicated |
| PFM-03 | Monthly budgets and spending limits | Overspend is highlighted without shame copy |
| PFM-04 | Cash-flow summary and charts | Totals reconcile to source records |
| PFM-05 | Exportable reports (CSV/PDF) | Export is generated from server data |
| PFM-06 | No fabricated income or expenses from balances | Every figure has a source |

### 5.8 Loans and credit

| ID | Requirement | Acceptance |
| --- | --- | --- |
| LON-01 | Preserve existing loan products, calculator, applications and approvals | Existing tests and flows remain green |
| LON-02 | Reuse customer, KYC and account data | No duplicate onboarding |
| LON-03 | Repayment can use the customer’s partner account where supported | Partner confirmation before closure |
| LON-04 | Disbursement only through an authorised channel and gate | Regulatory gate remains enforced |
| LON-05 | Pricing snapshots and disclosures reviewed before live use | Legal sign-off recorded |

### 5.9 Administration

| ID | Requirement | Acceptance |
| --- | --- | --- |
| ADM-01 | Operations console for accounts, KYC, deposits, withdrawals, transfers, beneficiaries, suspense, disputes, reconciliation | Every queue has owner and SLA |
| ADM-02 | Role-specific access for all banking roles listed in §3 | Least privilege verified by tests |
| ADM-03 | Maker-checker for manual credits, fee waivers, limit changes, reversals and account restrictions | Different actor required |
| ADM-04 | Immutable audit log with actor, action, before/after, request id and partner reference | Append-only and exportable |
| ADM-05 | Partner integration health and failed-event replay | Replay is controlled and audited |
| ADM-06 | Reports: trial balance, settlement, reconciliation, exceptions, transaction volume, fees | Figures reconcile |

### 5.10 Sandra AI

| ID | Requirement | Acceptance |
| --- | --- | --- |
| AI-01 | Page-aware greeting for customers and staff by name and role | No generic “valued customer” |
| AI-02 | Explain balances, transactions, budgets and loan status from authorised backend data | Data is masked and permission-scoped |
| AI-03 | Prepare actions (e.g. transfer draft) but require explicit user confirmation and backend authorisation | AI cannot execute |
| AI-04 | Never receive passwords, OTPs, PINs or raw identity documents | Redaction tested |
| AI-05 | Escalate to human support with context and conversation reference | Handoff is recorded |

### 5.11 Cards (future)

| ID | Requirement | Acceptance |
| --- | --- | --- |
| CRD-01 | Architecture supports issuer integration | No simulated cards |
| CRD-02 | Freeze/unfreeze, limits, transaction history when an issuer exists | Partner-confirmed only |

## 6. Key journeys

1. **Register → verify → open account → fund → transact → save → budget.**
2. **Existing customer → add banking → KYC upgrade → account opening.**
3. **Deposit pending → partner confirmation → balance update → notification.**
4. **Withdrawal with step-up → partner processing → success/failure → reconciliation if needed.**
5. **Transfer with beneficiary verification → preview → confirmation → status → receipt.**
6. **Dispute → evidence → partner case → provisional credit policy → resolution.**
7. **Loan application → approval → disbursement → repayment from account.**
8. **AI guidance → prepared action → explicit confirmation → backend authorisation.**

## 7. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Money | Integer kobo in Cloudflare services; no floating point; documented rounding |
| Availability | Customer read paths 99.9% target; money movement degrades safely, never silently |
| Latency | p95 read < 800 ms, p95 transfer initiation < 1.5 s excluding partner |
| Durability | No confirmed financial record lost; backup and restore rehearsed |
| Security | MFA for privileged users, step-up for money movement, least privilege, rate limits, WAF |
| Privacy | NDPA-aligned consent, minimisation, retention and data-subject process |
| Audit | Immutable, exportable, retained per policy |
| Accessibility | WCAG 2.2 AA target for customer flows |
| Localisation | Nigerian English, NGN, integer kobo |
| Observability | Structured logs, request ids, partner latency/error metrics, alerts |
| Recovery | Documented RPO/RTO; D1 Time Travel plus export; partner recon after restore |

## 8. Out of scope until approved

- Real customer funds, real account numbers, live deposits/transfers/withdrawals.
- Card issuance.
- Credit bureau, AML screening vendor and BVN access without agreements.
- Production data migration.
- Production Cloudflare DNS or paid services.
- Claims of licensing, deposit insurance or regulatory approval.

## 9. Delivery phases

| Phase | Outcome | Exit gate |
| --- | --- | --- |
| 0 | Partner and regulatory discovery | Signed partner term sheet or sandbox agreement; counsel sign-off |
| 1 | Cloudflare infrastructure and audit | Environments, secrets, baseline |
| 2 | D1 integrity assessment (banking scope) | Test plan passed or fallback chosen |
| 3 | Identity, KYC and account integration | Sandbox account opening end-to-end |
| 4 | Deposits, withdrawals, transfers | Sandbox money movement with recon |
| 5 | Savings and account management | Partner savings sandbox |
| 6 | Personal finance | Budgets and reports reconcile |
| 7 | Loans on the new platform | Functional and financial parity |
| 8 | Admin operations and reconciliation | Daily close rehearsed |
| 9 | Sandra AI | Banking intents, no execution |
| 10 | Android integration | Physical-device QA and stable HTTPS |
| 11 | Security and production readiness | Pentest, DR test, approvals |

## 10. Success measures

- Account opening completion rate and time.
- Deposit confirmation time and unmatched-deposit rate.
- Transfer success rate and duplicate-instruction rate (target zero).
- Reconciliation exceptions per day and ageing.
- Budget engagement and savings-goal completion.
- Loan repayment parity with the Laravel reference.
- Support contacts per 1,000 transactions.
- Zero simulated financial records in customer-facing environments.

## 11. Open product decisions

1. Which partner capabilities are actually available (accounts, savings, cards, transfers)?
2. Is Budget S the contracting entity or an agent of the partner?
3. Which KYC tiers and limits apply?
4. Who holds customer funds and issues statements?
5. What is the customer-support and dispute SLA?
6. Which data must remain in Nigeria or with the partner?
7. Which existing lending pricing and disclosures survive legal review?
8. Which markets and languages launch first?
