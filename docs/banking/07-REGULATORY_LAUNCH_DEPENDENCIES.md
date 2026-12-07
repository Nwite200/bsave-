# Budget S — Regulatory Launch Dependency Checklist (Banking)

**Version:** 1.0 draft for review
**Status:** NOT APPROVED. No live banking, lending or savings collection is authorised.
**Important:** this is an internal planning checklist, not legal advice. Nigerian counsel and the chosen partner must confirm every item.

---

## 1. Current position

- Budget S has **no confirmed financial-services licence**.
- The existing product operates in simulation for lending and savings.
- No bank accounts, deposits, transfers or withdrawals exist.
- The partner model is undecided.
- Nothing in this repository constitutes regulatory approval.

## 2. Dependency map

```
Licensed partner / licence
        │
        ├── permitted activities and agent status
        ├── customer funds custody and safeguarding
        ├── account issuance and statements
        ├── payment rails and settlement
        └── complaints and dispute obligations
                │
Regulatory registrations ── NDPA/NDPC, AML/CFT, consumer protection
                │
Technology controls ── KYC, AML, fraud, audit, security, DR
                │
Operations ── support, reconciliation, disputes, incident response
                │
Commercial ── fees, disclosures, contracts, insurance
                │
Go-live approval ── evidence, sign-off, monitoring
```

## 3. Legal and licensing

- [ ] Confirm the legal entity, ownership and permitted activities with Nigerian counsel.
- [ ] Decide the operating model: licensed bank/MFB partner, BaaS sponsor, agent, or own licence.
- [ ] Obtain written confirmation of which activities Budget S may perform.
- [ ] Execute the partner agreement, agency terms and data-processing agreement.
- [ ] Confirm whether CBN licensing, approval or registration applies.
- [ ] Do not claim bank, MFB or licensed status without written evidence.
- [ ] Confirm deposit-taking is performed only by the licensed partner.
- [ ] Confirm customer funds are segregated and safeguarded by the partner.
- [ ] Confirm the partner's deposit-insurance position and whether it can be communicated.
- [ ] Review account terms, fees, limits, dormancy and closure.
- [ ] Review loan agreements, pricing, APR and consumer disclosures.
- [ ] Review collections and recovery conduct.
- [ ] Confirm cross-border data transfer and outsourcing approvals.
- [ ] Confirm tax treatment of fees, interest and commissions.

## 4. Partner and payment rails

- [ ] Partner due diligence and security questionnaire.
- [ ] Sandbox access, documentation and certification plan.
- [ ] Account issuance, balance, statement and name-enquiry capability confirmed.
- [ ] Deposit notification, settlement and reversal behaviour confirmed.
- [ ] Withdrawal/transfer API, idempotency and timeout semantics confirmed.
- [ ] Webhook signing, retry and ordering confirmed.
- [ ] Reconciliation file/API and cut-off times confirmed.
- [ ] Dispute and chargeback process confirmed.
- [ ] Partner incident and escalation contacts recorded.
- [ ] Exit plan, data return and deletion terms agreed.
- [ ] NIBSS/NIP or other rail participation confirmed by the partner, not assumed.

## 5. Identity, KYC and AML/CFT

- [ ] KYC tiers and limits defined and approved.
- [ ] Acceptable identity documents defined.
- [ ] BVN/NIN access lawful basis, consent and provider agreement confirmed.
- [ ] Liveness and facial matching requirements confirmed.
- [ ] Sanctions, PEP and adverse-media screening provider selected.
- [ ] Customer risk rating and periodic review policy.
- [ ] Enhanced due diligence triggers.
- [ ] Transaction monitoring and velocity rules.
- [ ] Suspicious-transaction reporting process and responsible officer.
- [ ] Record retention aligned with AML and NDPA requirements.
- [ ] Staff training and attestations.
- [ ] Law-enforcement request handling procedure.

## 6. Data protection and privacy

- [ ] NDPA 2023/NDPC registration where applicable.
- [ ] Privacy notice covering banking, partner sharing and AI.
- [ ] Lawful basis and consent capture per purpose.
- [ ] Data protection impact assessment for banking and AI.
- [ ] Data minimisation in logs, analytics and AI context.
- [ ] Retention and deletion schedule.
- [ ] Data-subject request process and SLA.
- [ ] Breach notification process.
- [ ] Processor and sub-processor register.
- [ ] Cross-border transfer assessment.
- [ ] Customer data isolation tests.
- [ ] No production data in staging.

## 7. Consumer protection and disclosures

- [ ] Clear disclosure that Budget S is a technology/platform and the partner is the licensed institution.
- [ ] Fees, limits, cut-off times and reversal rules disclosed before confirmation.
- [ ] No guaranteed returns on savings without contractual and legal support.
- [ ] Complaint channels, escalation and response SLAs published.
- [ ] Dispute and chargeback rights explained.
- [ ] Marketing claims reviewed; no “bank” or “insured” claim without evidence.
- [ ] Accessibility and language review.
- [ ] Vulnerable-customer handling.
- [ ] Debt-collection conduct policy.
- [ ] Cooling-off and cancellation rights where applicable.

## 8. Financial controls

- [ ] Chart of accounts approved, including customer liability, partner settlement and suspense.
- [ ] Integer-kobo conversion policy approved.
- [ ] Idempotency and duplicate-prevention controls tested.
- [ ] Maker-checker for manual credits, reversals, fee waivers and limits.
- [ ] Daily reconciliation and sign-off.
- [ ] Suspense account ageing and clearing.
- [ ] Trial balance and liability proof.
- [ ] Fee and commission reconciliation.
- [ ] Write-off and adjustment policy.
- [ ] Opening capital and bank account evidence.
- [ ] External audit readiness.

## 9. Technology and security

- [ ] D1 banking test plan passed for each module.
- [ ] Partner sandbox certification complete.
- [ ] Penetration test and remediation.
- [ ] WAF, rate limits, bot protection and Turnstile.
- [ ] Cloudflare Access for staff tooling.
- [ ] MFA for privileged users and step-up for money movement.
- [ ] Secrets management and rotation.
- [ ] R2 private storage and signed access.
- [ ] Immutable audit and export.
- [ ] Backup, restore and Time Travel rehearsal.
- [ ] Incident response and on-call.
- [ ] Monitoring, alerting and dashboards.
- [ ] Change management and release approval.
- [ ] Vendor and sub-processor risk review.
- [ ] Android release signing and physical-device QA.
- [ ] No debug builds, test credentials or demo data in production.

## 10. Operations and people

- [ ] Banking roles staffed and trained.
- [ ] Support scripts, SLAs and escalation paths.
- [ ] Reconciliation and dispute teams.
- [ ] Fraud/risk monitoring rota.
- [ ] Complaint handling and reporting.
- [ ] Business continuity and disaster recovery.
- [ ] Outsourcing and third-party register.
- [ ] Internal audit plan.
- [ ] Regulatory reporting calendar.
- [ ] Customer communication templates approved.

## 11. Commercial and insurance

- [ ] Partner fee and revenue-share terms.
- [ ] Customer fee schedule approved.
- [ ] Refund and reversal cost allocation.
- [ ] Fraud-loss allocation.
- [ ] Professional indemnity and cyber insurance review.
- [ ] Capital and liquidity obligations (partner or Budget S).
- [ ] Minimum-volume and termination terms.
- [ ] Exit and wind-down plan.

## 12. Go-live gates

No production banking launch until all are true:

1. Signed partner agreement and confirmed permitted activities.
2. Counsel opinion recorded.
3. KYC/AML and data-protection programmes operational.
4. D1 banking integrity gates passed.
5. Partner sandbox certification complete.
6. Reconciliation rehearsal with zero unexplained difference.
7. Penetration test closed at agreed severity.
8. DR and rollback rehearsed.
9. Operations staffed and trained.
10. Customer disclosures and complaint process live.
11. Monitoring and incident response live.
12. Written approval from technology, compliance, finance and executive owners.

## 13. Evidence register

| Item | Owner | Evidence | Status |
| --- | --- | --- | --- |
| Legal entity and permitted activities | Legal | Counsel memo | Missing |
| Partner agreement | Commercial | Signed contract | Missing |
| CBN position | Legal | Written confirmation | Missing |
| KYC/AML policy | Compliance | Approved policy | Missing |
| NDPA/NDPC registration | Compliance | Certificate/assessment | Missing |
| DPIA | Compliance | Approved DPIA | Missing |
| Penetration test | Technology | Report and closure | Missing |
| D1 banking tests | Engineering | Test report | Missing |
| Reconciliation rehearsal | Finance/Recon | Signed summary | Missing |
| DR/restore test | Technology | Evidence | Missing |
| Complaint SLA | Operations | Published policy | Missing |
| Insurance | Finance | Policy | Missing |
| Launch sign-off | Executive | Signed record | Missing |

## 14. Sign-off

| Role | Name | Decision | Date |
| --- | --- | --- | --- |
| Compliance owner | | | |
| Legal counsel | | | |
| Finance controller | | | |
| Risk officer | | | |
| Technology owner | | | |
| Executive sponsor | | | |

Until this page is signed, Budget S remains a simulation and lending platform, not a licensed banking service.
