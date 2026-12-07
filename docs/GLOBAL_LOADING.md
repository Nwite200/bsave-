# Budget S Global Loading Identity

The real Budget Save logo is the loading identity of the entire platform. One provider drives every full and compact loading state; pages do not implement disconnected spinners.

## Architecture

- `BudgetSLoadingProvider` — global counter, show delay, minimum display time, 25s safety reset, full/compact variants, `useGlobalLoading()` and a `track()` wrapper using `try/finally`.
- `BudgetSGlobalLoader` (inside the provider) — real logo, entrance, gold sweep, emerald glow, orbit rings, upward arrow, dots and contextual message. Full overlay for meaningful operations; compact pill for background requests.
- `NavigationLoading` — captures internal link clicks, starts the loader before route transition, waits for React Query activity to settle, and stops when the destination is ready. It skips the initial mount because the brand intro handles that.
- `loadingBus` / request interceptor — every Axios request starts a loader with an operation-specific message and stops in both success and failure paths. WebAuthn ceremony options and noisy read-only public calls are skipped to avoid flicker.
- Minimum display: 700ms. Show delay: 160ms (0ms for AI/report/loan/KYC operations). Errors are never swallowed; toast feedback sits above the loader.

## Coverage

Navigation: home, personal/business loans, calculator, savings, how-it-works, eligibility, about, FAQ, contact, support, complaints, legal; all customer portal pages; all admin sections and detail pages; back/forward route changes. The personal, business and savings campaign images are local derivatives with third-party branding removed.

Customer actions: registration, login, staff login, biometric login, profile update, address/business/guarantor updates, KYC documents and submission, loan application submit/accept/cancel, repayment history, receipts, settlement quote, savings goal create/update/contribute/summary, complaints, notifications, AI/voice.

Admin actions: customer updates/messages, KYC review/verify/reject, application assignment/approval/rejection, loan product create/update/toggle, loan payment/reversal/refund/refresh, reports and CSV exports, communications, support updates, staff/role permissions, settings, audit/report reads, AI actions.

## Manual verification performed

- Public navigation: loader shows contextual “Loading loan products…”, destination renders, loader clears.
- Customer login: “Signing you in…” then portal; no stuck state.
- Admin navigation: “Loading loan applications…”, clears after data.
- AI assistant: “Budget S is thinking…” shown for a fast deterministic response, clears on completion.
- Fast failed login: no pointless flicker; validation error shown.
- Public calculator: fast/read-only requests use compact or no loader, avoiding slider flicker.
- Reduced motion: logo stays static; no orbit/shimmer animation.
- Mobile: full loader is responsive; compact pill avoids navigation controls.
