# Regulatory Launch Checklist

**Current state: NOT APPROVED. Live lending and savings collection are OFF.**

## Legal and licensing

- [ ] Confirm the legal entity, ownership and permitted lending activity with Nigerian counsel.
- [ ] Obtain any required state money-lending registration or licence.
- [ ] Confirm whether CBN licensing/partnership is required; do not claim bank/MFB status without it.
- [ ] Execute authorised lender/partner agreements where the business operates through a licensed entity.
- [ ] Legal review of loan agreement, pricing, APR/consumer disclosure, default and recovery terms.
- [ ] FCCPC digital lending and consumer-protection compliance review.
- [ ] Debt collection policy review: no shaming, threats, contact-list scraping or harassment.
- [ ] NDPA 2023/NDPC registration where applicable, privacy notice, DPIA, data subject request process, retention schedule.
- [ ] Confirm lawful BVN access; do not query restricted databases without eligibility and consent.
- [ ] Savings/dividend structure legally authorised before any collection or return promise.

## Provider readiness

- [ ] Eligible KYC provider agreement, consent capture and sandbox certification.
- [ ] Payment provider agreement, webhook signature verification, reconciliation and idempotency tests.
- [ ] SMS/WhatsApp/email provider credentials, opt-outs, delivery receipts and retry policy.
- [ ] Insurance partner and policy issuance process.
- [ ] Credit bureau access where authorised.
- [ ] Data processing agreements and security questionnaires for every provider.

## Platform controls

- [ ] Set `COMPLIANCE_GATE_KEY` in the server secret manager (never in Git/UI).
- [ ] Obtain written compliance approval and record the approval reference.
- [ ] Activate the regulatory gate with the key; verify audit entry.
- [ ] Confirm maker-checker separation for approval and disbursement.
- [ ] Reconcile trial balance and opening capital to bank accounts.
- [ ] Penetration test, vulnerability remediation, backup restore test, incident response plan.
- [ ] Production monitoring/alerting, queue workers, scheduler, WAF and rate limits.
- [ ] Customer support and complaint escalation staffed to the published SLA.
- [ ] Remove demo data and demo credentials; rotate all secrets.
- [ ] Disable simulation banners only when the facts support it.

## Sign-off

| Role | Name | Decision | Date |
| --- | --- | --- | --- |
| Compliance owner | | | |
| Legal counsel | | | |
| Finance controller | | | |
| Technology owner | | | |

Do not activate live disbursement or savings collection until every applicable item is evidenced and signed off.
