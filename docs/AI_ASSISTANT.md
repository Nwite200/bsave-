# Sandra — Budget S AI Relationship & Operations Agent

Sandra is the named Budget S financial guide and internal operations colleague. Her portrait is stored at `frontend/public/brand/sandra-agent.jpg`; the name and avatar are configurable in `system_settings` (`ai_agent_name`, `ai_agent_avatar`, `ai_greeting_frequency`).

## Modes

- **Public:** welcomes visitors, understands the current page, explains products, calculates repayments, explains property/savings planning, captures consented leads, and escalates to support.
- **Customer:** personalised by first name, active loan, outstanding balance, next repayment and savings goals. Scoped strictly to the authenticated customer.
- **Admin/staff:** personalised by first name and role, with actual operational counts and links. Suggestions are filtered by permissions. No restricted record is exposed.

## Context and memory

- Each conversation persists messages and a JSON context (`last_intent`, `last_amount`, `last_months`, page, lead-capture step).
- Follow-up calculation queries reuse the prior amount/duration.
- The active webpage is sent with greeting and chat requests.
- Greeting frequency is configurable: `once_per_session`, `once_per_day` or `every_open`.
- Returning visitors receive a shorter “Welcome back” greeting.

## Proactive intelligence

Admin greetings read live database records and show only permitted cards:
- Applications awaiting review
- KYC reviews pending
- Overdue loans
- Repayments due within seven days
- New AI leads
- Repayments, collections and reports tools remain available through the assistant.

Customer greetings show actual outstanding balance, next repayment and active savings goal count.

## Tools

Existing deterministic tools include calculation, application status, overdue loans, KYC queue, outstanding balances, upcoming repayments, collection reports, reminders (prepared, not sent), customer search with masked phone, payment schedules and savings guidance. The optional self-hosted Ollama provider handles general language only; financial figures are always deterministic.

## Lead capture

Public visitors can ask for a call or enquiry. Sandra collects, step by step:
1. Name
2. Nigerian phone number
3. Email
4. Interest type
5. Preferred contact method
6. Explicit consent

On consent, a `leads` record is created with reference, source page, conversation, summary and status. Admin/staff with `leads.view` can review, assign and progress leads at `/admin/leads`. BVN, NIN, passwords and financial documents are never requested in public chat.
If consent is refused, no contact details are stored.

## Security and control

- Role and permission checks before any tool result.
- Customer isolation at query level.
- Sensitive action refusal (approve, disburse, transfer, deduct, refund, permission changes). Each refusal is logged in `ai_action_logs`.
- AI can prepare reminders/summaries but cannot send or execute sensitive financial actions.
- Public lead capture logs an `ai_action_logs` entry.
- No unrestricted SQL or raw database access.
- No full BVN/NIN exposure; sensitive-number messages are refused.

## Native Android

Sandra is introduced during first-launch onboarding with the message that she can explain and prepare but never approve or move money. In the Android shell, chat uses a compact, non-blocking loader while the assistant shows its own typing state. The assistant remains scoped by the same backend session and permissions.

## Voice

Browser speech recognition and speech synthesis work without paid APIs, using Nigerian English (`en-NG`). Optional self-hosted adapters are wired through `WHISPER_URL` and `PIPER_URL`; they return a clear unconfigured response when absent. Self-hosted Ollama is optional. No paid AI/voice API is required.

## Verified

- Public greeting, admin greeting with real counts/permissions, customer greeting.
- Consented lead flow and admin CRM route.
- Sensitive identity refusal.
- Role-scoped suggestions and dashboard links.
- Existing customer isolation and sensitive-action refusal tests.
- UI: Sandra’s portrait, name, online status, teaser, voice controls and suggestions.

## Incomplete / future

- Real Ollama/Whisper/Piper infrastructure is not installed in this environment; rules + browser voice remain functional.
- Nigerian Pidgin is a planned language enhancement.
- Automatic staff email/SMS alerts for new leads are not enabled; leads are visible in the admin queue.
- Human-support handoff currently directs to the support/complaint workflow; no live chat operator queue.
