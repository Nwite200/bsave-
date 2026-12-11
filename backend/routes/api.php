<?php

use App\Http\Controllers\Admin\AdminAjoController;
use App\Http\Controllers\Admin\AdminAlatPayController;
use App\Http\Controllers\Admin\AdminPayoutController;
use App\Http\Controllers\Admin\AdminVipInvestmentController;
use App\Http\Controllers\Admin\AdminDailySavingsController;
use App\Http\Controllers\Admin\AdminApplicationController;
use App\Http\Controllers\Admin\AdminBankingController;
use App\Http\Controllers\Admin\AdminAuditController;
use App\Http\Controllers\Admin\AdminAuditController as AuditController;
use App\Http\Controllers\Admin\AdminCollectionsController;
use App\Http\Controllers\Admin\AdminCommunicationController;
use App\Http\Controllers\Admin\AdminCustomerController;
use App\Http\Controllers\Admin\AdminDashboardController;
use App\Http\Controllers\Admin\AdminGuarantorController;
use App\Http\Controllers\Admin\AdminKycController;
use App\Http\Controllers\Admin\AdminLeadController;
use App\Http\Controllers\Admin\AdminLoanController;
use App\Http\Controllers\Admin\AdminProductController;
use App\Http\Controllers\Admin\AdminReportController;
use App\Http\Controllers\Admin\AdminSettingsController;
use App\Http\Controllers\Admin\AdminStaffController;
use App\Http\Controllers\Admin\AdminSupportController;
use App\Http\Controllers\AjoController;
use App\Http\Controllers\AlatPayController;
use App\Http\Controllers\AlatPayWebhookController;
use App\Http\Controllers\DailySavingsController;
use App\Http\Controllers\AiController;
use App\Http\Controllers\AuthController;
use App\Http\Controllers\BillPaymentController;
use App\Http\Controllers\ComplaintController;
use App\Http\Controllers\CsrfTokenController;
use App\Http\Controllers\CustomerController;
use App\Http\Controllers\CustomerLoanController;
use App\Http\Controllers\IdentityVerificationController;
use App\Http\Controllers\NotificationController;
use App\Http\Controllers\PayoutController;
use App\Http\Controllers\PublicController;
use App\Http\Controllers\SandboxBankingController;
use App\Http\Controllers\SavingsGoalController;
use App\Http\Controllers\VipInvestmentController;
use App\Http\Controllers\VirtualCardController;
use App\Http\Controllers\VoiceController;
use App\Http\Controllers\WebAuthnController;
use Illuminate\Support\Facades\Route;

Route::get('/csrf-token', CsrfTokenController::class)->middleware('throttle:60,1');

// ALATPay webhook. Signature is verified inside the controller; no session or CSRF.
Route::post('/webhooks/alatpay', AlatPayWebhookController::class)->middleware('throttle:120,1');

Route::prefix('public')->group(function () {
    Route::get('/config', [PublicController::class, 'config']);
    Route::get('/products', [PublicController::class, 'products']);
    Route::get('/faqs', [PublicController::class, 'faqs']);
    Route::get('/stats', [PublicController::class, 'stats']);
    Route::get('/quote', [PublicController::class, 'quote'])->middleware('throttle:120,1');
    Route::post('/quote', [PublicController::class, 'quote'])->middleware('throttle:60,1');
    Route::post('/contact', [PublicController::class, 'contact'])->middleware('throttle:10,1');
    Route::post('/complaints', [PublicController::class, 'complaint'])->middleware('throttle:10,1');
});

Route::prefix('auth')->group(function () {
    Route::post('/register', [AuthController::class, 'register'])->middleware('throttle:6,1');
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:10,1');
    Route::post('/staff/login', [AuthController::class, 'staffLogin'])->middleware('throttle:10,1');
    Route::post('/webauthn/login/options', [WebAuthnController::class, 'loginOptions'])->middleware('throttle:10,1');
    Route::post('/webauthn/login', [WebAuthnController::class, 'login'])->middleware('throttle:10,1');
    Route::post('/webauthn/register', [WebAuthnController::class, 'register'])->middleware('throttle:10,1');
    Route::post('/forgot-password', [AuthController::class, 'forgotPassword'])->middleware('throttle:5,1');
    Route::post('/reset-password', [AuthController::class, 'resetPassword'])->middleware('throttle:5,1');
    Route::post('/two-factor/verify', [AuthController::class, 'verifyTwoFactor'])->middleware('throttle:10,1');

    Route::middleware('auth:sanctum')->group(function () {
        Route::get('/me', [AuthController::class, 'me']);
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::post('/email/send-code', [AuthController::class, 'sendEmailCode'])->middleware('throttle:3,1');
        Route::post('/email/verify', [AuthController::class, 'verifyEmail']);
        Route::post('/phone/send-code', [AuthController::class, 'sendPhoneCode'])->middleware('throttle:3,1');
        Route::post('/phone/verify', [AuthController::class, 'verifyPhone']);
        Route::get('/webauthn', [WebAuthnController::class, 'status']);
        Route::post('/webauthn/register/options', [WebAuthnController::class, 'registerOptions'])->middleware('throttle:6,1');
        Route::delete('/webauthn/{credential}', [WebAuthnController::class, 'destroy']);
    });
});

Route::middleware('throttle:ai')->group(function () {
    Route::get('/ai/greeting', [AiController::class, 'greeting'])->middleware('throttle:30,1');
    Route::post('/ai/chat', [AiController::class, 'chat']);
    Route::get('/ai/history/{token}', [AiController::class, 'history']);
});

Route::middleware('auth:sanctum')->group(function () {
    Route::post('/ai/transcribe', [VoiceController::class, 'transcribe']);
    Route::post('/ai/speak', [VoiceController::class, 'speak']);

    Route::get('/notifications', [NotificationController::class, 'index']);
    Route::post('/notifications/{notification}/read', [NotificationController::class, 'read']);
    Route::post('/notifications/read-all', [NotificationController::class, 'readAll']);

    Route::prefix('customer')->middleware('customer')->group(function () {
        Route::get('/dashboard', [CustomerController::class, 'dashboard']);
        Route::get('/profile', [CustomerController::class, 'show']);
        Route::put('/profile', [CustomerController::class, 'updateProfile']);
        Route::post('/addresses', [CustomerController::class, 'storeAddress']);
        Route::put('/addresses/{address}', [CustomerController::class, 'updateAddress']);
        Route::post('/businesses', [CustomerController::class, 'storeBusiness']);
        Route::post('/guarantors', [CustomerController::class, 'storeGuarantor']);
        Route::get('/documents', [CustomerController::class, 'documents']);
        Route::post('/documents', [CustomerController::class, 'uploadDocument']);
        Route::get('/documents/{document}/download', [CustomerController::class, 'downloadDocument']);
        Route::get('/kyc', [CustomerController::class, 'kycStatus']);
        Route::post('/kyc/submit', [CustomerController::class, 'submitKyc']);
        Route::get('/kyc/identity', [IdentityVerificationController::class, 'status']);
        Route::post('/kyc/identity', [IdentityVerificationController::class, 'submit'])->middleware('throttle:5,1');
        Route::post('/kyc/face', [IdentityVerificationController::class, 'face'])->middleware('throttle:5,1');

        Route::get('/applications', [CustomerLoanController::class, 'applications']);
        Route::post('/applications', [CustomerLoanController::class, 'storeApplication']);
        Route::get('/applications/{application}', [CustomerLoanController::class, 'showApplication']);
        Route::post('/applications/{application}/accept', [CustomerLoanController::class, 'acceptApplication']);
        Route::post('/applications/{application}/cancel', [CustomerLoanController::class, 'cancelApplication']);

        Route::get('/loans', [CustomerLoanController::class, 'loans']);
        Route::get('/loans/{loan}', [CustomerLoanController::class, 'showLoan']);
        Route::get('/loans/{loan}/settlement', [CustomerLoanController::class, 'settlement']);
        Route::get('/payments', [CustomerLoanController::class, 'payments']);
        Route::get('/payments/{payment}/receipt', [CustomerLoanController::class, 'receipt']);

        Route::get('/savings-goals', [SavingsGoalController::class, 'index']);
        Route::post('/savings-goals', [SavingsGoalController::class, 'store']);
        Route::get('/savings-goals/{goal}', [SavingsGoalController::class, 'show']);
        Route::put('/savings-goals/{goal}', [SavingsGoalController::class, 'update']);
        Route::post('/savings-goals/{goal}/status', [SavingsGoalController::class, 'status']);
        Route::post('/savings-goals/{goal}/contributions', [SavingsGoalController::class, 'contribute']);
        Route::delete('/savings-goals/{goal}/contributions/{contribution}', [SavingsGoalController::class, 'destroyContribution']);
        Route::post('/savings-goals/{goal}/images', [SavingsGoalController::class, 'uploadImage']);
        Route::get('/savings-goals/{goal}/images/{image}', [SavingsGoalController::class, 'downloadImage']);
        Route::delete('/savings-goals/{goal}/images/{image}', [SavingsGoalController::class, 'deleteImage']);
        Route::get('/savings-goals/{goal}/summary', [SavingsGoalController::class, 'summary']);

        Route::get('/complaints', [ComplaintController::class, 'index']);
        Route::post('/complaints', [ComplaintController::class, 'store']);

        // Sandbox banking. Fully functional customer journey against test funds;
        // disabled automatically in production until a licensed partner exists.
        Route::prefix('banking')->group(function () {
            Route::get('/', [SandboxBankingController::class, 'dashboard']);
            Route::get('/transactions', [SandboxBankingController::class, 'transactions']);
            Route::get('/statement', [SandboxBankingController::class, 'statement']);
            Route::get('/statement/download', [SandboxBankingController::class, 'statementDownload']);
            Route::get('/pin', [SandboxBankingController::class, 'pinStatus']);
            Route::post('/pin', [SandboxBankingController::class, 'setPin'])->middleware('throttle:10,1');
            Route::post('/deposit', [SandboxBankingController::class, 'deposit']);
            Route::post('/withdraw', [SandboxBankingController::class, 'withdraw']);
            Route::post('/transfer', [SandboxBankingController::class, 'transfer']);
            Route::get('/lookup', [SandboxBankingController::class, 'lookup']);
            Route::get('/banks', [SandboxBankingController::class, 'banks']);
            Route::post('/resolve-bank', [SandboxBankingController::class, 'resolveBank'])->middleware('throttle:30,1');
            Route::post('/bank-transfer', [SandboxBankingController::class, 'bankTransfer'])->middleware('throttle:20,1');
            Route::get('/beneficiaries', [SandboxBankingController::class, 'beneficiaries']);
            Route::post('/beneficiaries', [SandboxBankingController::class, 'storeBeneficiary']);
            Route::delete('/beneficiaries/{beneficiary}', [SandboxBankingController::class, 'destroyBeneficiary']);
            Route::post('/savings-goals/{goal}/fund', [SandboxBankingController::class, 'fundGoal']);
            Route::post('/savings-goals/{goal}/withdraw', [SandboxBankingController::class, 'withdrawGoal']);
            Route::post('/loans/{loan}/repay', [SandboxBankingController::class, 'repayLoan']);
        });

        Route::get('/daily-savings', [DailySavingsController::class, 'summary']);

        // Wema Merchant Payout withdrawals. Live calls are gated by WEMA_PAYOUT_VERIFIED.
        Route::prefix('payouts')->group(function () {
            Route::get('/config', [PayoutController::class, 'config']);
            Route::get('/banks', [PayoutController::class, 'banks']);
            Route::post('/name-enquiry', [PayoutController::class, 'nameEnquiry'])->middleware('throttle:30,1');
            Route::get('/', [PayoutController::class, 'index']);
            Route::post('/', [PayoutController::class, 'store'])->middleware('throttle:10,1');
            Route::get('/{payout}', [PayoutController::class, 'show']);
            Route::post('/{payout}/refresh', [PayoutController::class, 'refresh'])->middleware('throttle:10,1');
        });

        // ALATPay dedicated Wema account (static wallet) funding.
        Route::prefix('alatpay')->group(function () {
            Route::get('/', [AlatPayController::class, 'show']);
            Route::post('/wallet', [AlatPayController::class, 'createWallet'])->middleware('throttle:3,1');
            Route::post('/wallet/verify', [AlatPayController::class, 'verifyWallet'])->middleware('throttle:6,1');
            Route::post('/sync', [AlatPayController::class, 'sync'])->middleware('throttle:6,1');
            Route::get('/collections', [AlatPayController::class, 'collections']);
        });

        // VIP Investment: fixed-term sandbox product with monthly returns.
        Route::prefix('vip-investments')->group(function () {
            Route::get('/', [VipInvestmentController::class, 'index']);
            Route::post('/', [VipInvestmentController::class, 'store'])->middleware('throttle:10,1');
            Route::get('/{investment}', [VipInvestmentController::class, 'show']);
        });

        Route::prefix('ajo-groups')->group(function () {
            Route::get('/', [AjoController::class, 'index']);
            Route::post('/', [AjoController::class, 'store'])->middleware('throttle:10,1');
        });

        // Sandbox branded virtual cards.
        Route::prefix('cards')->group(function () {
            Route::get('/', [VirtualCardController::class, 'index']);
            Route::post('/', [VirtualCardController::class, 'store'])->middleware('throttle:10,1');
            Route::post('/{card}/details', [VirtualCardController::class, 'details'])->middleware('throttle:20,1');
            Route::patch('/{card}', [VirtualCardController::class, 'update'])->middleware('throttle:20,1');
            Route::delete('/{card}', [VirtualCardController::class, 'destroy'])->middleware('throttle:10,1');
        });

        // Sandbox bill payments: electricity, airtime, data, TV, internet, water and ePINs.
        Route::prefix('bills')->group(function () {
            Route::get('/catalog', [BillPaymentController::class, 'catalog']);
            Route::post('/validate', [BillPaymentController::class, 'validateIdentifier'])->middleware('throttle:30,1');
            Route::post('/pay', [BillPaymentController::class, 'pay'])->middleware('throttle:20,1');
            Route::get('/payments', [BillPaymentController::class, 'index']);
            Route::get('/payments/{payment}', [BillPaymentController::class, 'show']);
        });
    });

    Route::prefix('admin')->middleware('admin')->group(function () {
        Route::get('/daily-savings', [AdminDailySavingsController::class, 'index']);
        Route::post('/daily-savings/credit', [AdminDailySavingsController::class, 'credit'])->middleware('throttle:60,1');
        Route::post('/daily-savings/assign', [AdminDailySavingsController::class, 'assign']);
        Route::get('/daily-savings/officers', [AdminDailySavingsController::class, 'officers']);
        Route::get('/daily-savings/officer/customers', [AdminDailySavingsController::class, 'officerCustomers']);
        Route::get('/daily-savings/officer/summary', [AdminDailySavingsController::class, 'officerSummary']);
        Route::get('/daily-savings/remittances', [AdminDailySavingsController::class, 'remittances']);
        Route::post('/daily-savings/remittances', [AdminDailySavingsController::class, 'submitRemittance'])->middleware('throttle:20,1');
        Route::post('/daily-savings/remittances/{remittance}/verify', [AdminDailySavingsController::class, 'verifyRemittance'])->middleware('throttle:20,1');

        Route::get('/ajo-groups', [AdminAjoController::class, 'index'])->middleware('permission:dashboard.view');
        Route::post('/ajo-groups/{group}/approve', [AdminAjoController::class, 'approve'])->middleware('permission:dashboard.view');
        Route::post('/ajo-groups/{group}/reject', [AdminAjoController::class, 'reject'])->middleware('permission:dashboard.view');

        Route::get('/dashboard', [AdminDashboardController::class, 'index'])->middleware('permission:dashboard.view');
        Route::get('/search', [AdminDashboardController::class, 'search']);

        Route::get('/customers', [AdminCustomerController::class, 'index'])->middleware('permission:customers.view');
        Route::get('/customers/{customer}', [AdminCustomerController::class, 'show'])->middleware('permission:customers.view');
        Route::put('/customers/{customer}', [AdminCustomerController::class, 'update'])->middleware('permission:customers.manage');
        Route::post('/customers/{customer}/message', [AdminCustomerController::class, 'sendMessage'])->middleware('permission:communications.send');

        Route::get('/kyc', [AdminKycController::class, 'index'])->middleware('permission:kyc.view');
        Route::get('/kyc/{customer}', [AdminKycController::class, 'show'])->middleware('permission:kyc.view');
        Route::post('/kyc/documents/{document}/review', [AdminKycController::class, 'reviewDocument'])->middleware('permission:kyc.review');
        Route::get('/kyc/documents/{document}/download', [AdminKycController::class, 'downloadDocument'])->middleware('permission:kyc.view');
        Route::post('/kyc/{customer}/verify', [AdminKycController::class, 'verify'])->middleware('permission:kyc.review');
        Route::post('/kyc/{customer}/reject', [AdminKycController::class, 'reject'])->middleware('permission:kyc.review');

        Route::get('/applications', [AdminApplicationController::class, 'index'])->middleware('permission:applications.view');
        Route::get('/applications/{application}', [AdminApplicationController::class, 'show'])->middleware('permission:applications.view');
        Route::post('/applications/{application}/assign', [AdminApplicationController::class, 'assign'])->middleware('permission:applications.review');
        Route::post('/applications/{application}/request-info', [AdminApplicationController::class, 'requestInformation'])->middleware('permission:applications.review');
        Route::post('/applications/{application}/approve', [AdminApplicationController::class, 'approve'])->middleware('permission:applications.approve');
        Route::post('/applications/{application}/reject', [AdminApplicationController::class, 'reject'])->middleware('permission:applications.approve');
        Route::post('/calculator/quote', [AdminApplicationController::class, 'quote'])->middleware('permission:applications.view');

        Route::get('/loans', [AdminLoanController::class, 'index'])->middleware('permission:loans.view');
        Route::get('/loans/{loan}', [AdminLoanController::class, 'show'])->middleware('permission:loans.view');
        Route::post('/loans/{loan}/disburse', [AdminLoanController::class, 'disburse'])->middleware('permission:loans.disburse');
        Route::post('/loans/{loan}/payments', [AdminLoanController::class, 'recordPayment'])->middleware('permission:repayments.record');
        Route::post('/loans/{loan}/deposit/refund', [AdminLoanController::class, 'refundDeposit'])->middleware('permission:deposits.manage');
        Route::get('/loans/{loan}/settlement', [AdminLoanController::class, 'settlement'])->middleware('permission:loans.view');
        Route::post('/loans/{loan}/refresh', [AdminLoanController::class, 'refreshStatus'])->middleware('permission:loans.view');
        Route::post('/payments/{payment}/reverse', [AdminLoanController::class, 'reversePayment'])->middleware('permission:payments.reverse');

        Route::get('/payments', [AdminCollectionsController::class, 'payments'])->middleware('permission:payments.view');
        Route::get('/collections/overdue', [AdminCollectionsController::class, 'overdue'])->middleware('permission:collections.view');
        Route::get('/collections/upcoming', [AdminCollectionsController::class, 'upcoming'])->middleware('permission:collections.view');
        Route::get('/collections/summary', [AdminCollectionsController::class, 'collections'])->middleware('permission:collections.view');
        Route::get('/security-deposits', [AdminCollectionsController::class, 'deposits'])->middleware('permission:deposits.manage');
        Route::get('/insurance', [AdminCollectionsController::class, 'insurance'])->middleware('permission:insurance.view');

        Route::get('/products', [AdminProductController::class, 'index'])->middleware('permission:products.view');
        Route::post('/products', [AdminProductController::class, 'store'])->middleware('permission:products.manage');
        Route::put('/products/{product}', [AdminProductController::class, 'update'])->middleware('permission:products.manage');
        Route::post('/products/{product}/toggle', [AdminProductController::class, 'toggle'])->middleware('permission:products.manage');

        Route::get('/guarantors', [AdminGuarantorController::class, 'index'])->middleware('permission:guarantors.manage');
        Route::post('/guarantors/{guarantor}/review', [AdminGuarantorController::class, 'review'])->middleware('permission:guarantors.manage');

        Route::get('/banking/accounts', [AdminBankingController::class, 'accounts'])->middleware('permission:reports.view');
        Route::get('/banking/transactions', [AdminBankingController::class, 'transactions'])->middleware('permission:reports.view');
        Route::get('/banking/trial-balance', [AdminBankingController::class, 'trialBalance'])->middleware('permission:reports.view');

        Route::get('/payouts', [AdminPayoutController::class, 'index'])->middleware('permission:reports.view');
        Route::get('/payouts/{payout}', [AdminPayoutController::class, 'show'])->middleware('permission:reports.view');
        Route::post('/payouts/{payout}/reconcile', [AdminPayoutController::class, 'reconcile'])->middleware('permission:reports.view');

        Route::get('/alatpay', [AdminAlatPayController::class, 'index'])->middleware('permission:reports.view');
        Route::post('/alatpay/sync', [AdminAlatPayController::class, 'syncAll'])->middleware('permission:reports.view');
        Route::post('/alatpay/wallets/{wallet}/sync', [AdminAlatPayController::class, 'syncWallet'])->middleware('permission:reports.view');

        Route::get('/vip-investments', [AdminVipInvestmentController::class, 'index'])->middleware('permission:reports.view');
        Route::post('/vip-investments/payouts/run', [AdminVipInvestmentController::class, 'runPayouts'])->middleware('permission:reports.view');
        Route::post('/vip-investments/{investment}/advance', [AdminVipInvestmentController::class, 'advance'])->middleware('permission:reports.view');

        Route::get('/reports/portfolio', [AdminReportController::class, 'portfolio'])->middleware('permission:reports.view');
        Route::get('/reports/collections', [AdminReportController::class, 'collections'])->middleware('permission:reports.view');
        Route::get('/reports/trial-balance', [AdminReportController::class, 'trialBalance'])->middleware('permission:reports.view');
        Route::get('/reports/export/{type}', [AdminReportController::class, 'export'])->middleware('permission:reports.view');

        Route::get('/communications', [AdminCommunicationController::class, 'index'])->middleware('permission:communications.view');
        Route::put('/communications/templates/{template}', [AdminCommunicationController::class, 'updateTemplate'])->middleware('permission:communications.send');
        Route::post('/communications/broadcast', [AdminCommunicationController::class, 'broadcast'])->middleware('permission:communications.send');

        Route::get('/leads', [AdminLeadController::class, 'index'])->middleware('permission:leads.view');
        Route::put('/leads/{lead}', [AdminLeadController::class, 'update'])->middleware('permission:leads.manage');

        Route::get('/support', [AdminSupportController::class, 'index'])->middleware('permission:support.view');
        Route::put('/support/complaints/{complaint}', [AdminSupportController::class, 'updateComplaint'])->middleware('permission:support.manage');
        Route::put('/support/messages/{message}', [AdminSupportController::class, 'markMessage'])->middleware('permission:support.manage');

        Route::get('/staff', [AdminStaffController::class, 'index'])->middleware('permission:staff.view');
        Route::post('/staff', [AdminStaffController::class, 'store'])->middleware('permission:staff.manage');
        Route::put('/staff/{user}', [AdminStaffController::class, 'update'])->middleware('permission:staff.manage');
        Route::put('/roles/{role}/permissions', [AdminStaffController::class, 'updateRolePermissions'])->middleware('permission:roles.manage');
        Route::post('/branches', [AdminStaffController::class, 'storeBranch'])->middleware('permission:settings.manage');
        Route::put('/branches/{branch}', [AdminStaffController::class, 'updateBranch'])->middleware('permission:settings.manage');

        Route::get('/audit-logs', [AuditController::class, 'index'])->middleware('permission:audit.view');

        Route::get('/settings', [AdminSettingsController::class, 'index'])->middleware('permission:settings.view');
        Route::put('/settings', [AdminSettingsController::class, 'update'])->middleware('permission:settings.manage');
        Route::post('/settings/regulatory/activate', [AdminSettingsController::class, 'activate'])->middleware('permission:settings.manage');
        Route::post('/settings/regulatory/deactivate', [AdminSettingsController::class, 'deactivate'])->middleware('permission:settings.manage');
    });
});

Route::get('/user', fn () => request()->user())->middleware('auth:sanctum');
