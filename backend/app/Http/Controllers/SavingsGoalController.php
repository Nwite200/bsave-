<?php

namespace App\Http\Controllers;

use App\Models\SavingsContribution;
use App\Models\SavingsGoal;
use App\Models\SavingsGoalImage;
use App\Services\AuditLogger;
use Carbon\CarbonImmutable;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\ValidationException;
use Symfony\Component\HttpFoundation\StreamedResponse;

class SavingsGoalController extends Controller
{
    public function __construct(private readonly AuditLogger $audit) {}

    public function index(Request $request): JsonResponse
    {
        $goals = $request->user()->customer->savingsGoals()
            ->with(['contributions', 'images'])->latest()->get()
            ->map(fn (SavingsGoal $goal) => $this->present($goal));

        return response()->json(['data' => $goals]);
    }

    public function store(Request $request): JsonResponse
    {
        $customer = $request->user()->customer;
        $data = $this->validated($request);

        $goal = DB::transaction(function () use ($customer, $data) {
            $contribution = $data['contribution_amount'] ?? null;
            if (! $contribution) {
                $contribution = $this->suggestedContribution($data['target_amount'], $data['target_date'], $data['contribution_frequency']);
            }

            return $customer->savingsGoals()->create([
                'reference' => SavingsGoal::nextReference(),
                'name' => $data['name'],
                'category' => $data['category'],
                'target_amount' => $data['target_amount'],
                'contribution_amount' => $contribution,
                'contribution_frequency' => $data['contribution_frequency'],
                'target_date' => $data['target_date'],
                'notes' => $data['notes'] ?? null,
                'property_details' => $data['property_details'] ?? null,
                'status' => 'active',
            ]);
        });

        $this->audit->record('savings_goal.created', "Savings goal {$goal->reference} created", $goal);

        return response()->json([
            'message' => 'Goal created. This is a planning tool — no money has been collected.',
            'data' => $this->present($goal->load(['contributions', 'images'])),
        ], 201);
    }

    public function show(Request $request, SavingsGoal $goal): JsonResponse
    {
        $this->authorise($request, $goal);

        return response()->json(['data' => $this->present($goal->load(['contributions', 'images']))]);
    }

    public function update(Request $request, SavingsGoal $goal): JsonResponse
    {
        $this->authorise($request, $goal);
        $data = $this->validated($request, partial: true);
        $goal->update($data);
        $this->audit->record('savings_goal.updated', "Savings goal {$goal->reference} updated", $goal);

        return response()->json(['message' => 'Goal updated.', 'data' => $this->present($goal->fresh()->load(['contributions', 'images']))]);
    }

    public function status(Request $request, SavingsGoal $goal): JsonResponse
    {
        $this->authorise($request, $goal);
        $data = $request->validate(['status' => ['required', 'in:active,paused,completed,cancelled']]);

        $goal->update([
            'status' => $data['status'],
            'completed_at' => $data['status'] === 'completed' ? now() : null,
        ]);
        $this->audit->record('savings_goal.status_changed', "Savings goal {$goal->reference} set to {$data['status']}", $goal);

        return response()->json(['message' => 'Goal status updated.', 'data' => $this->present($goal->fresh()->load(['contributions', 'images']))]);
    }

    public function contribute(Request $request, SavingsGoal $goal): JsonResponse
    {
        $this->authorise($request, $goal);
        if (! in_array($goal->status, ['active', 'paused'], true)) {
            throw ValidationException::withMessages(['goal' => 'Contributions cannot be planned for this goal status.']);
        }

        $data = $request->validate([
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999999'],
            'contributed_at' => ['required', 'date', 'before_or_equal:today'],
            'note' => ['nullable', 'string', 'max:250'],
        ]);

        $contribution = $goal->contributions()->create([
            'customer_id' => $goal->customer_id,
            'amount' => $data['amount'],
            'source' => 'plan',
            'status' => 'planned',
            'contributed_at' => $data['contributed_at'],
            'note' => $data['note'] ?? null,
        ]);

        $total = $goal->plannedTotal();
        if (bccomp((string) $total, (string) $goal->target_amount, 2) >= 0) {
            $goal->update(['status' => 'completed', 'completed_at' => now()]);
        }
        $this->audit->record('savings_goal.contribution_planned', "Planned contribution recorded for {$goal->reference}", $contribution);

        return response()->json([
            'message' => 'Contribution recorded in your plan. This does not move money; the module is not a deposit account.',
            'data' => $this->present($goal->fresh()->load(['contributions', 'images'])),
        ], 201);
    }

    public function destroyContribution(Request $request, SavingsGoal $goal, SavingsContribution $contribution): JsonResponse
    {
        $this->authorise($request, $goal);
        abort_unless($contribution->savings_goal_id === $goal->id, 404);
        $contribution->delete();

        return response()->json(['message' => 'Plan entry removed.', 'data' => $this->present($goal->fresh()->load(['contributions', 'images']))]);
    }

    public function uploadImage(Request $request, SavingsGoal $goal): JsonResponse
    {
        $this->authorise($request, $goal);
        $data = $request->validate([
            'image' => ['required', 'file', 'image', 'mimes:jpg,jpeg,png,webp', 'max:5120'],
            'caption' => ['nullable', 'string', 'max:120'],
        ]);

        $file = $data['image'];
        $path = $file->store('savings-goals/'.$goal->id, 'local');
        $image = $goal->images()->create([
            'path' => $path,
            'original_name' => $file->getClientOriginalName(),
            'mime_type' => $file->getClientMimeType(),
            'size' => $file->getSize(),
            'caption' => $data['caption'] ?? null,
            'sort_order' => (int) $goal->images()->max('sort_order') + 1,
        ]);

        $this->audit->record('savings_goal.image_added', "Property image added to {$goal->reference}", $image);

        return response()->json([
            'message' => 'Property image added.',
            'data' => $this->present($goal->fresh()->load(['contributions', 'images'])),
        ], 201);
    }

    public function deleteImage(Request $request, SavingsGoal $goal, SavingsGoalImage $image): JsonResponse
    {
        $this->authorise($request, $goal);
        abort_unless($image->savings_goal_id === $goal->id, 404);
        Storage::disk('local')->delete($image->path);
        $image->delete();
        $this->audit->record('savings_goal.image_removed', "Property image removed from {$goal->reference}", $goal);

        return response()->json([
            'message' => 'Property image removed.',
            'data' => $this->present($goal->fresh()->load(['contributions', 'images'])),
        ]);
    }

    public function downloadImage(Request $request, SavingsGoal $goal, SavingsGoalImage $image)
    {
        $this->authorise($request, $goal);
        abort_unless($image->savings_goal_id === $goal->id, 404);
        abort_unless(Storage::disk('local')->exists($image->path), 404);

        return Storage::disk('local')->response($image->path, $image->original_name, [
            'Content-Type' => $image->mime_type,
            'Cache-Control' => 'private, max-age=300',
        ]);
    }

    public function summary(Request $request, SavingsGoal $goal): StreamedResponse
    {
        $this->authorise($request, $goal);
        $goal->load('contributions');
        $presented = $this->present($goal);

        return response()->streamDownload(function () use ($goal, $presented) {
            $out = fopen('php://output', 'w');
            fputcsv($out, ['Budget S Bank Savings & Goals — Planning Summary']);
            fputcsv($out, ['Goal', $goal->name]);
            fputcsv($out, ['Reference', $goal->reference]);
            fputcsv($out, ['Category', $goal->category]);
            fputcsv($out, ['Target (NGN)', $goal->target_amount]);
            fputcsv($out, ['Planned to date (NGN)', $presented['planned_total']]);
            fputcsv($out, ['Remaining (NGN)', $presented['remaining_amount']]);
            fputcsv($out, ['Progress %', $presented['progress_percent']]);
            fputcsv($out, ['Target date', $goal->target_date->toDateString()]);
            fputcsv($out, ['Contribution frequency', $goal->contribution_frequency]);
            fputcsv($out, ['Suggested contribution', $presented['suggested_contribution']]);
            fputcsv($out, []);
            fputcsv($out, ['Date', 'Amount (NGN)', 'Status', 'Note']);
            foreach ($goal->contributions as $contribution) {
                fputcsv($out, [$contribution->contributed_at->toDateString(), $contribution->amount, $contribution->status, $contribution->note]);
            }
            fputcsv($out, []);
            fputcsv($out, ['Disclaimer', 'Budget S Bank Savings & Goals is a planning tool. It does not accept deposits, hold customer funds or pay returns.']);
            fclose($out);
        }, 'budget-s-goal-'.$goal->reference.'.csv', ['Content-Type' => 'text/csv']);
    }

    private function present(SavingsGoal $goal): array
    {
        $planned = '0.00';
        foreach ($goal->contributions as $contribution) {
            $planned = bcadd($planned, (string) $contribution->amount, 2);
        }
        $funded = '0.00';
        foreach ($goal->contributions as $contribution) {
            if ($contribution->status === 'funded') {
                $funded = bcadd($funded, (string) $contribution->amount, 2);
            }
        }
        $remaining = bcsub((string) $goal->target_amount, $planned, 2);
        if (bccomp($remaining, '0', 2) === -1) {
            $remaining = '0.00';
        }
        $progress = bccomp((string) $goal->target_amount, '0', 2) === 1
            ? bcmul(bcdiv($planned, (string) $goal->target_amount, 6), '100', 2)
            : '0.00';

        return [
            'id' => $goal->id,
            'reference' => $goal->reference,
            'name' => $goal->name,
            'category' => $goal->category,
            'target_amount' => $goal->target_amount,
            'contribution_amount' => $goal->contribution_amount,
            'contribution_frequency' => $goal->contribution_frequency,
            'target_date' => $goal->target_date,
            'status' => $goal->status,
            'notes' => $goal->notes,
            'property_details' => $goal->property_details,
            'planned_total' => number_format((float) $planned, 2, '.', ''),
            'funded_total' => number_format((float) $funded, 2, '.', ''),
            'sandbox_balance' => number_format((float) $goal->sandbox_balance, 2, '.', ''),
            'remaining_amount' => number_format((float) $remaining, 2, '.', ''),
            'progress_percent' => (float) $progress,
            'suggested_contribution' => $this->suggestedContribution((string) $goal->target_amount, $goal->target_date->toDateString(), $goal->contribution_frequency, $planned),
            'contributions' => $goal->contributions,
            'images' => $goal->images->map(fn (SavingsGoalImage $image) => [
                'id' => $image->id,
                'caption' => $image->caption,
                'original_name' => $image->original_name,
                'mime_type' => $image->mime_type,
                'size' => $image->size,
                'url' => '/customer/savings-goals/'.$goal->id.'/images/'.$image->id,
                'created_at' => $image->created_at?->toIso8601String(),
            ])->all(),
            'planner_only' => $goal->sandbox_balance === '0.00',
            'disclosure' => 'Sandbox savings are test funds held in this application. They are not real deposits and are not held by a bank.',
        ];
    }

    private function suggestedContribution(string $target, string $targetDate, string $frequency, string $already = '0.00'): string
    {
        $today = CarbonImmutable::today();
        $end = CarbonImmutable::parse($targetDate);
        $days = max(1, $today->diffInDays($end, false));

        $periods = match ($frequency) {
            'daily' => $days,
            'weekly' => max(1, (int) ceil($days / 7)),
            'monthly' => max(1, $today->diffInMonths($end, false)),
            default => max(1, (int) ceil($days / 7)),
        };

        $remaining = bcsub($target, $already, 2);
        if (bccomp($remaining, '0', 2) < 1) {
            return '0.00';
        }

        return number_format((float) bcdiv($remaining, (string) $periods, 2), 2, '.', '');
    }

    private function validated(Request $request, bool $partial = false): array
    {
        $required = $partial ? 'sometimes' : 'required';

        return $request->validate([
            'name' => [$required, 'string', 'max:120'],
            'category' => [$required, 'in:property,land,house,rent,building,business,education,emergency,personal,custom'],
            'target_amount' => [$required, 'numeric', 'gt:0', 'max:9999999999'],
            'target_date' => [$required, 'date', 'after:today'],
            'contribution_frequency' => [$required, 'in:daily,weekly,monthly'],
            'contribution_amount' => ['nullable', 'numeric', 'gt:0'],
            'notes' => ['nullable', 'string', 'max:1000'],
            'property_details' => ['nullable', 'array'],
            'property_details.property_type' => ['nullable', 'in:land,house,apartment,building_project,rent'],
            'property_details.location' => ['nullable', 'string', 'max:180'],
            'property_details.estimated_cost' => ['nullable', 'numeric', 'min:0'],
            'property_details.agency_fee' => ['nullable', 'numeric', 'min:0'],
            'property_details.legal_fee' => ['nullable', 'numeric', 'min:0'],
            'property_details.survey_fee' => ['nullable', 'numeric', 'min:0'],
        ]);
    }

    private function authorise(Request $request, SavingsGoal $goal): void
    {
        abort_unless($goal->customer_id === $request->user()->customer->id, 404);
    }
}
