# Budget S — Banking Operations Workflow

**Version:** 1.0 draft for review
**Status:** Operating model for review. No live operations until a partner and licence model exist.

---

## 1. Purpose

Define how Budget S operates a digital banking service alongside a licensed partner: who does what, which controls apply, how exceptions are handled, and what evidence proves the day closed correctly.

## 2. Separation of duties

| Role | Responsibilities | Must not |
| --- | --- | --- |
| Support agent | Triage, explain status, raise cases | Change limits, credit accounts, reverse transactions |
| KYC officer | Review identity evidence | Approve own exceptions or move money |
| Operations manager | Queue ownership, escalations, staffing | Approve own financial adjustments |
| Finance officer | Settlement, fees, journals, reporting | Operate reconciliation independently of the reconciler |
| Reconciliation officer | Match partner and internal records, clear timing differences | Post manual credits or approve own write-offs |
| Risk/fraud officer | Monitor velocity, anomalies, block/restrict | Reverse transactions without four-eyes |
| Compliance officer | Policy, regulatory evidence, audits | Operate money movement |
| Auditor | Read-only evidence and sampling | Mutate records |
| Super administrator | Platform configuration | Bypass maker-checker for financial actions |

**Maker-checker:** the maker prepares, a different checker approves. The same user cannot be both, even if they hold both permissions.

## 3. Core workflows

### 3.1 Customer onboarding and account opening

```
Register / existing customer
→ consent capture (terms, privacy, data processing)
→ profile and KYC tier
→ document upload to private R2
→ KYC review (maker-checker where required)
→ partner customer creation
→ partner account opening
→ partner-issued account number stored
→ account activated
→ welcome and limits explained
```

Controls:

- No account number shown before partner confirmation.
- Duplicate submissions idempotent.
- Rejections include reason and next step.
- Every partner call stores reference and status.
- Timeout leaves the case `pending_partner`, not failed.

SLA: first review within 1 business day; partner-dependent steps shown honestly.

### 3.2 Deposits

```
Partner webhook or scheduled query
→ signature/timestamp verified
→ raw event stored in R2
→ event id de-duplicated
→ customer/account matched
→ transaction recorded
→ balance snapshot updated
→ notification
→ reconciliation
```

Exceptions:

| Case | Action | Owner |
| --- | --- | --- |
| Unknown account/reference | Suspense queue; do not credit a random customer | Recon |
| Amount mismatch | Hold; query partner | Recon |
| Duplicate event | Ignore; log | Ops |
| Late event | Apply once if not already applied | Ops |
| Signature failure | Reject; alert security | Risk |
| Missing webhook | Cron query by reference | Ops |

### 3.3 Withdrawals and transfers

```
Customer initiates
→ limits and available balance checked
→ fee preview
→ step-up (PIN/biometric)
→ instruction created with idempotency key
→ partner call
→ processing
→ webhook/poll
→ success | failed | reversed | unknown
→ receipt and notification
→ reconciliation
```

Controls:

- No success message before partner confirmation.
- Duplicate request returns the original instruction.
- Timeout stays `unknown` and is polled.
- Manual retry requires a new check and is audited.
- Reversals are compensating, never edits.

SLA: customer-visible status update within 5 minutes of partner confirmation; unknown resolution within 15 minutes or escalated.

### 3.4 Beneficiaries

- Creation requires account number and bank.
- Name enquiry result is stored with source and timestamp.
- Unverified beneficiaries cannot receive funds.
- Changes require step-up.
- Fraud holds can block a beneficiary with reason.

### 3.5 Savings

- Planning goals are labelled “plan”, not “account”.
- Partner savings accounts show partner-confirmed balances.
- Contributions use partner rails.
- Maturity and early withdrawal follow product terms.
- Interest is posted only from partner statements.
- No guaranteed-return copy without approval.

### 3.6 Loans on the banking platform

- Existing application and approval workflow preserved.
- Disbursement only through an authorised channel and regulatory gate.
- Repayment from a partner account requires partner confirmation.
- Overdue and collections remain as today, with banking notifications added.
- AI never approves or disburses.

### 3.7 Disputes and complaints

```
Customer raises dispute
→ acknowledge with case id and SLA
→ gather evidence
→ partner case (if applicable)
→ provisional credit only per policy and approval
→ resolve: refund | reject | partial
→ communicate
→ close and record
```

Controls:

- Provisional credit requires maker-checker and a policy reference.
- Customer is never told a chargeback succeeded before the partner confirms.
- Every case has an owner and due date.

### 3.8 Reconciliation (daily)

```
T-1 partner extract / settlement file
→ import to staging tables
→ match on partner txn id, amount, direction
→ classify:
   matched
   timing difference
   amount mismatch
   missing internally
   missing at partner
   duplicate
→ clear timing differences within window
→ assign exceptions
→ resolve or escalate
→ signed reconciliation summary
→ close day
```

Daily checklist:

- [ ] Partner file received and hashed.
- [ ] Row counts and totals recorded.
- [ ] Internal ledger trial balance balanced.
- [ ] Suspense account reconciled.
- [ ] Unknown/processing transactions reviewed.
- [ ] Exceptions assigned with owners.
- [ ] Differences explained or escalated.
- [ ] Summary signed by recon and finance.

Monthly:

- Fee and commission reconciliation.
- Customer liability proof.
- Statement completeness.
- Aged exceptions and write-off review.
- Access and audit review.

### 3.9 Partner incident

1. Detect via monitoring or partner notice.
2. Freeze money-out if integrity is uncertain.
3. Show honest customer messaging.
4. Record affected instruction ids.
5. Poll or reconcile when restored.
6. Resolve `unknown` items.
7. Publish incident review.

## 4. State models

**Money-out instruction**

`draft → validated → step_up_required → submitted → processing → succeeded | failed | reversed | unknown`

Rules: `unknown` only leaves via verified partner query; no direct jump from `submitted` to `succeeded` without a partner reference.

**Deposit**

`received → verified → posted | held | rejected | reversed`

**Account**

`pending → active → restricted → frozen → closed`

**Dispute**

`open → evidence → partner_review → provisional | rejected → resolved → closed`

## 5. Limits and controls

- Tier-based daily, monthly and per-transaction limits.
- Velocity checks per customer, device, beneficiary and IP.
- New-beneficiary cooling period.
- Step-up for high-value or high-risk actions.
- Blocklist and watchlist checks where lawful.
- Manual override only with maker-checker and reason.

## 6. Customer communication

- Every state has plain-language copy.
- Pending is not success.
- Failures include reason category and next step.
- Receipts include partner reference, amount, fee and timestamp.
- Statements are generated from confirmed records only.
- Support handoff includes case id.

## 7. Reporting

Daily: deposits, withdrawals, transfers, fees, failed, pending, unknown, exceptions, recon difference.

Weekly: ageing, repeat failures, fraud alerts, complaint themes, partner latency.

Monthly: statement completeness, liability proof, fee reconciliation, access review, incident summary.

## 8. Audit events

At minimum:

- login/logout, failed login, step-up success/failure,
- account opening request/approval/rejection,
- KYC review actions,
- deposit posted/held/reversed,
- transfer/withdrawal created/submitted/succeeded/failed/reversed,
- limit or beneficiary change,
- manual adjustment and approval,
- reconciliation run/close/exception,
- dispute action,
- permission change,
- AI-prepared action accepted/rejected.

Each event includes actor, timestamp, request id, partner reference and before/after where relevant.

## 9. RACI (summary)

| Activity | Customer | Support | Ops Mgr | Recon | Finance | Risk | Compliance | Auditor |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Account opening | R | C | A | I | I | I | C | I |
| Deposit posting | I | I | A | R | C | I | I | I |
| Transfer | R | C | A | C | I | C | I | I |
| Dispute | R | R | A | C | C | C | C | I |
| Reconciliation | I | I | A | R | C | I | I | I |
| Manual adjustment | I | I | A | C | R | C | C | I |
| Regulatory evidence | I | I | C | C | C | C | A/R | I |

R = responsible, A = accountable, C = consulted, I = informed.

## 10. Go-live readiness

- [ ] Roles and permissions tested.
- [ ] Maker-checker enforced in code.
- [ ] Limits and step-up tested.
- [ ] Partner sandbox certification complete.
- [ ] Reconciliation rehearsal with zero unexplained difference.
- [ ] Dispute and incident runbooks staffed.
- [ ] Support scripts and SLAs published.
- [ ] Audit export verified.
- [ ] Rollback rehearsed.
- [ ] Compliance and technology sign-off recorded.
