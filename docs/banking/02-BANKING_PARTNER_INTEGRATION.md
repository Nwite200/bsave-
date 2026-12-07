# Budget S — Banking Partner Integration Requirements

**Version:** 1.0 draft for review
**Status:** Discovery template. No partner has been selected or contracted.
**Rule:** do not build banking behaviour against assumed APIs. Obtain documentation, sandbox credentials and written permission first.

---

## 1. Purpose

Budget S has no confirmed financial-services licence. Banking capability must be delivered through an appropriately authorised institution or banking-as-a-service provider.

This document defines:

- what the partner must provide,
- what Budget S must provide to the partner,
- the integration contract and security controls,
- the evidence required before sandbox certification,
- the questions that must be answered before any implementation.

It intentionally contains **no invented endpoint paths, field names or account numbers**. Those come from the partner's official documentation.

## 2. Partner model options

| Model | Description | Fit | Cautions |
| --- | --- | --- | --- |
| Licensed bank / microfinance bank partnership | Budget S is a technology and distribution partner; the bank issues accounts and holds funds | Strongest regulatory fit | Bank API quality, slower change cycles, commercial terms |
| Banking-as-a-service platform | Aggregator provides accounts, ledgers and payment rails under a licensed sponsor | Faster integration | Sub-partner risk, layered fees, dependency on aggregator uptime |
| Agent / introducer model | Budget S refers customers; partner owns the entire relationship | Lowest regulatory burden | Weak product control, limited branding and data |
| Budget S obtains its own licence | Budget S becomes the licensed entity | Full control | Long, costly, capital and compliance heavy; not the current path |

**Recommendation:** evaluate a licensed bank/MFB partnership and a BaaS provider in parallel against the scorecard in §11. Do not commit until counsel confirms the model.

## 3. Required partner capabilities

Mark each as **Required**, **Preferred** or **Not needed** during discovery.

### 3.1 Identity and onboarding

- Customer creation with unique partner customer id.
- Tiered KYC submission and status.
- BVN/NIN verification where lawfully permitted, with consent evidence.
- Document upload or secure document reference.
- Liveness/selfie check if the partner requires it.
- Sanctions/PEP screening and adverse media.
- Risk rating and periodic review.
- Webhook or poll for KYC status changes.

### 3.2 Accounts

- Account opening request and idempotent response.
- Partner-issued account number and bank identifier.
- Account status lifecycle.
- Ledger and available balance.
- Account limits and restrictions.
- Account statement (date range) and transaction listing.
- Account name enquiry for beneficiaries.
- Closure and dormancy handling.

### 3.3 Money in

- Deposit instructions with a unique reconciliation reference.
- Virtual account / dedicated virtual account if available.
- Inbound transfer notification webhook.
- Settlement timing and value date.
- Reversal and chargeback notices.
- Duplicate and late-event behaviour.

### 3.4 Money out

- Withdrawal/transfer initiation with idempotency key.
- Beneficiary verification and name enquiry.
- Fee calculation and disclosure.
- Status query by partner reference.
- Cancellation where supported.
- Failure reasons and reversal.
- Limits and velocity controls.
- Step-up authentication requirements.

### 3.5 Savings

- Savings/term-deposit product catalogue.
- Account opening, funding, withdrawal and maturity.
- Interest accrual and posting.
- Statements and certificates.
- Early-withdrawal rules and penalties.
- Clear distinction from Budget S planning goals.

### 3.6 Cards (only if offered)

- Issuer programme, BIN sponsorship, KYC and consent.
- Virtual/physical card issuance.
- Freeze/unfreeze, limits, PIN set.
- Authorisation and settlement events.
- Dispute/chargeback flow.

### 3.7 Operations and reporting

- Daily settlement file or API.
- Partner ledger extract for reconciliation.
- Fee and commission statements.
- Failed/pending transaction report.
- Dispute/case API or agreed manual process.
- Named operational contacts and escalation matrix.
- Sandbox and certification process.

## 4. Integration contract to be agreed

### 4.1 Authentication

- OAuth2 client credentials, mTLS, signed requests, or partner-specific scheme.
- Key rotation and overlap window.
- IP allowlisting where offered.
- Separate sandbox and production credentials.
- No partner secret in frontend, APK, logs or Git.

### 4.2 Idempotency

- Every outbound financial instruction carries a Budget S idempotency key.
- Partner must return the original result for a repeated key.
- Budget S stores request hash, key, partner reference and final status.
- Retries only for safe/unknown outcomes, never after a confirmed success.
- Timeout is **unknown**, not failure.

### 4.3 Webhooks

Required controls:

1. Signature verification with partner key and timestamp.
2. Timestamp tolerance and replay window.
3. Event id uniqueness constraint.
4. Raw payload retention (private, encrypted at rest).
5. Idempotent processing: one internal effect per event id.
6. Out-of-order handling: state machine accepts older events without regressing.
7. Authenticated query fallback when an event is missed.
8. Dead-letter queue and replay tooling with audit.
9. No trust in webhook amount alone; reconcile against partner transaction query where available.

### 4.4 Status model

Budget S maps partner states to a stable internal model:

`received → validated → processing → pending_partner → succeeded | failed | reversed | unknown`

Rules:

- `unknown` is a first-class state and triggers reconciliation.
- Customer copy never says “sent” or “successful” before partner confirmation.
- Reversal creates a compensating record; it never edits the original.

### 4.5 Data mapping

| Budget S field | Partner field | Notes |
| --- | --- | --- |
| Customer id | To be provided | Stable, never reused |
| Account reference | To be provided | Partner-issued |
| Account number | To be provided | Display only after confirmation |
| Transaction reference | To be provided | Unique per partner |
| Idempotency key | To be provided | Per instruction |
| Amount | To be provided | Minor units; confirm currency exponent |
| Fee | To be provided | Who calculates? |
| Value date | To be provided | Settlement vs initiation |
| Status | To be provided | Mapping table required |
| Failure reason | To be provided | Customer-safe mapping required |

**Currency:** NGN. Confirm whether the partner uses kobo integers, decimal strings or major units. Budget S target is integer kobo. Any conversion must be explicit and tested.

## 5. Security and compliance requirements

- Signed data-processing agreement and confidentiality terms.
- Confirmed lawful basis and consent for BVN/NIN and credit data.
- Partner security questionnaire completed.
- Encryption in transit (TLS 1.2+) and at rest.
- Access control with least privilege and audit.
- Incident notification SLA and joint runbook.
- Data residency and cross-border transfer position.
- Sub-processor list and change notification.
- Penetration-test summary or certification evidence.
- Business continuity and exit plan, including data return/deletion.
- Complaint and dispute handling responsibilities.

## 6. Reconciliation requirements

Daily:

1. Import partner ledger extract or settlement file.
2. Match on partner transaction id and amount.
3. Classify: matched, timing difference, amount mismatch, missing internally, missing at partner, duplicate.
4. Clear timing differences within agreed window.
5. Escalate the rest to the exception queue.
6. Produce a signed reconciliation summary.

Budget S must be able to answer, for any day:

- total customer deposits received,
- total withdrawals paid,
- total transfers and fees,
- partner closing balance,
- internal liability balance,
- difference and owner.

## 7. Sandbox certification checklist

- [ ] Account opened end-to-end with partner-issued number.
- [ ] KYC submitted, rejected, resubmitted and approved.
- [ ] Deposit webhook credited once; replay ignored.
- [ ] Duplicate deposit event does not double-credit.
- [ ] Withdrawal success, failure and timeout paths.
- [ ] Transfer with beneficiary name enquiry.
- [ ] Duplicate transfer request returns original result.
- [ ] Reversal/chargeback handled.
- [ ] Statement matches transaction list.
- [ ] Daily reconciliation matches sandbox ledger.
- [ ] Out-of-order and delayed webhooks handled.
- [ ] Signature failure rejected.
- [ ] Rate limit and partner 5xx behaviour tested.
- [ ] Credentials rotated without downtime.
- [ ] Audit trail contains partner references for every action.

## 8. What Budget S must never do

- Invent an account number, balance, transaction, fee or receipt.
- Credit a customer from an uploaded screenshot.
- Treat a timeout as a failure and re-send blindly.
- Show a transfer as successful before the partner confirms.
- Store partner secrets in the frontend, APK, Git or AI context.
- Use a partner sandbox as if it were a live account.
- Claim partner sponsorship or licensing without written confirmation.

## 9. Partner evaluation scorecard

Score 1–5 per criterion; weight as shown.

| Criterion | Weight | Questions |
| --- | --- | --- |
| Regulatory standing | 20% | Licence, sponsor bank, permitted activities, evidence |
| API completeness | 15% | Accounts, deposits, transfers, savings, statements, disputes |
| Reliability and SLA | 15% | Uptime, latency, incident history, status page |
| Security | 15% | mTLS/OAuth, webhook signing, pen test, SOC2/ISO evidence |
| Commercial terms | 10% | Fees, minimums, settlement, FX, exit costs |
| Sandbox quality | 10% | Docs, test data, certification support |
| Reconciliation | 10% | Files/API, timing, exception support |
| Support and escalation | 5% | Named contacts, hours, SLA |

Minimum to proceed: regulatory and security each ≥ 4, total weighted ≥ 3.5, and counsel approval.

## 10. Discovery questions to send partners

1. Which legal entity issues and holds customer accounts?
2. Which activities may Budget S perform as agent/partner?
3. What is the onboarding and KYC API, and which documents are required?
4. Are account numbers partner-issued per customer? Are virtual accounts available?
5. What are the exact authentication, signing and IP requirements?
6. What are the idempotency and retry semantics?
7. How are webhooks signed, retried and ordered?
8. What are the deposit notification latency and settlement cut-offs?
9. How are withdrawals and transfers confirmed, and what are the timeout semantics?
10. What fees exist and who calculates/discloses them?
11. What statements, receipts and reconciliation files are available?
12. How are disputes and chargebacks handled?
13. What are the sandbox limits and certification requirements?
14. What data residency, retention and deletion commitments apply?
15. What is the exit plan and data return format?
16. What is the commercial model and minimum volume?
17. Which savings products are available, and who bears the interest obligation?
18. Are cards available, and through which issuer?

## 11. Decision record required before build

Produce `docs/banking/PARTNER_DECISION.md` containing:

- shortlisted partners and scores,
- legal opinion on the model,
- signed or draft agreement reference,
- confirmed capability list and gaps,
- sandbox access status,
- data-processing terms,
- approved launch scope.

No banking integration code should be written before this record exists.
