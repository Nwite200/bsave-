# Budget S Global Loading Identity

The real Budget Save logo is the loading identity of the entire platform. One provider drives every full and compact loading state; pages do not implement disconnected spinners.

## Architecture

- `BudgetSLoadingProvider` — global counter, show delay, minimum display time, 25s safety reset, full/compact variants, `useGlobalLoading()` and a `track()` wrapper using `try/finally`.
- `BudgetSGlobalLoader` (inside the provider) — real logo, entrance, gold sweep, emerald glow, orbit rings, upward arrow, dots and contextual message. Full overlay for meaningful operations; compact pill for background requests.
- `NavigationLoading` — captures internal link clicks, starts the loader before route transition, waits for React Query activity to settle, and stops when the destination is ready. It skips the initial mount because the brand intro handles that.
- `loadingBus` / request interceptor — every Axios request starts a loader with an operation-specific message and stops in both success and failure paths. WebAuthn ceremony options, AI greetings and noisy read-only public calls are skipped to avoid flicker. AI chat uses the non-blocking compact pill because the assistant already renders its own typing state.
- Minimum display: 700ms. Show delay: 160ms (0ms for AI/report/loan/KYC operations). Errors are never swallowed; toast feedback sits above the loader.
- Android launch is separate from work loading. The native splash and branded reveal run once per full application load; internal navigation still uses the lightweight contextual loader. Opening the assistant or receiving a chat reply never covers the screen with a full-page overlay.

## Coverage

Navigation: home, personal/business loans, calculator, savings, how-it-works, eligibility, about, FAQ, contact, support, complaints, legal; all customer portal pages; all admin sections and detail pages; back/forward route changes. The personal, business and savings campaign images are local derivatives with third-party branding removed.

Customer actions: registration, login, staff login, biometric login, profile update, address/business/guarantor updates, KYC documents and submission, loan application submit/accept/cancel, repayment history, receipts, settlement quote, savings goal create/update/contribute/summary, complaints, notifications, AI/voice.

Admin actions: customer updates/messages, KYC review/verify/reject, application assignment/approval/rejection, loan product create/update/toggle, loan payment/reversal/refund/refresh, reports and CSV exports, communications, support updates, staff/role permissions, settings, audit/report reads, AI actions.

## Android loading rules

- Native splash: lightweight system splash, maximum 500ms hold.
- Branded launch: ~1.9 seconds of visible animation on a cold start, then a fade.
- Full launch animation: never replayed on internal React Router navigation.
- Onboarding: shown once, never on top of an authenticated dashboard.
- Boot cover: a branded native cover stays above the public homepage until session, onboarding and the initial route resolve, preventing an authenticated-user flash of the public site.
- AI chat uses a compact pill so the conversation remains usable; AI greeting and `/auth/me` do not start a loader.
- Meaningful work (loan submission, savings goal, payment status, report export, KYC) still uses the global contextual loader.
- Biometric prompt is the system dialog, not a custom loading screen.
- Offline first load uses the bundled recovery page instead of an indefinite spinner.
- Session/API calls time out (20 s API, 15 s CSRF) so the boot cover cannot wait forever on a dead backend.
- Reduced motion: the static lockup is shown; orbit, shimmer and logo-burst animations are disabled.

## Manual verification performed

- Public navigation: loader shows contextual “Loading loan products…”, destination renders, loader clears.
- Customer login: “Signing you in…” then portal; no stuck state.
- Admin navigation: “Loading loan applications…”, clears after data.
- AI assistant: compact “Budget S is thinking…” pill shown for a fast deterministic response, clears on completion; the conversation remains usable.
- Android onboarding preview: three slides render at 390×844 with no loading overlay and no console errors.
- Android first-load failure: the bundled offline page renders without depending on the loader or the API.
- Fast failed login: no pointless flicker; validation error shown.
- Public calculator: fast/read-only requests use compact or no loader, avoiding slider flicker.
- Reduced motion: logo stays static; no orbit/shimmer animation.
- Mobile: full loader is responsive; compact pill avoids navigation controls.
- Android runtime: onboarding, cold/warm launch, session restore, biometric lock, offline banner, first-load recovery and retry verified on the emulator.
- Android responsive: 320 dp and 412 dp show no horizontal overflow; the assistant launcher is compact on phones and sits above the portal bottom navigation.
