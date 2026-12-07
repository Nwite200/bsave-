# Admin User Guide

## Access

Staff sign in at the dedicated gateway `/staff/login` — customer accounts are rejected there. The role determines visible navigation and server permissions. Demo super admin: `admin@budgets.ng` / `BudgetS!Admin2026`.

After signing in, open **System settings → Biometric sign-in** to enroll this device’s fingerprint/Face ID/Windows Hello. Keep password sign-in as the fallback and remove lost devices from the same panel.

## Daily workflow

1. **Dashboard** — check outstanding portfolio, repayment receipts, pending applications, overdue loans and operational queues.
2. **KYC verification** — open a customer, download documents privately, verify each required document, then verify KYC. Record notes. Provider checks remain `awaiting_provider` unless configured.
3. **Applications** — review affordability, documents and history. Assign an officer. Approve/reject. The assigned officer cannot approve their own file. Approval moves the application to customer acceptance.
4. **Loans** — inspect schedules and ledger trail. Record a repayment only after authorised reconciliation. Reversals require a reason and retain the original record. Release security deposits through the deposit control.
5. **Collections/Overdue** — contact borrowers respectfully; use templates and the reminder engine. No shaming, threats or third-party contact scraping.
6. **AI leads** — review consented enquiries captured by Sandra, assign a staff owner and progress the follow-up status. Never treat an AI lead as a completed application.
7. **Reports** — verify the trial balance is balanced, inspect portfolio/collections, export CSVs.
8. **Settings** — brand, limits, reminder channels and AI configuration. Regulatory keys are protected and cannot be changed from the ordinary form.

## Controls and cautions

- Live disbursement is disabled in Phase 1. Do not attempt to bypass the gate.
- Pricing changes apply only to future applications; historical snapshots are immutable.
- Never share full BVN/NIN, documents or passwords. The AI cannot access them.
- Manual payment recording requires provider confirmation or authorised reconciliation. A screenshot is not proof.
- Messages without configured providers remain queued and are not marked delivered.
- Every sensitive action is audit logged with actor and IP.

## Staff and permissions

Use **Staff** to create accounts and **Permissions** to adjust roles. Assign the least privilege needed. Super administrator is powerful and should be limited and MFA-protected.
