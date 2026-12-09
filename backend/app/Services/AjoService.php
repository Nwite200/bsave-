<?php

namespace App\Services;

use App\Models\AjoGroup;
use App\Models\AjoMember;
use App\Models\Customer;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class AjoService
{
    public function create(Customer $creator, array $data): AjoGroup
    {
        $limit = (int) $data['member_limit'];
        if (! in_array($limit, [5, 10, 20, 30], true)) {
            throw ValidationException::withMessages(['member_limit' => 'Choose a group size of 5, 10, 20 or 30.']);
        }
        if (! in_array($data['frequency'] ?? 'monthly', ['weekly', 'monthly'], true)) {
            throw ValidationException::withMessages(['frequency' => 'Choose weekly or monthly.']);
        }
        $amount = bcadd((string) $data['contribution_amount'], '0', 2);
        if (bccomp($amount, '1000', 2) === -1 || bccomp($amount, '1000000', 2) === 1) {
            throw ValidationException::withMessages(['contribution_amount' => 'Contribution must be between ₦1,000 and ₦1,000,000.']);
        }
        if (\Carbon\CarbonImmutable::parse($data['start_date'])->isBefore(today())) {
            throw ValidationException::withMessages(['start_date' => 'Start date cannot be in the past.']);
        }

        $members = collect($data['members'] ?? [])->map(fn ($m) => [
            'name' => trim((string) ($m['name'] ?? '')),
            'phone' => preg_replace('/\D+/', '', (string) ($m['phone'] ?? '')),
            'email' => $m['email'] ?? null,
        ])->filter(fn ($m) => $m['name'] !== '' && $m['phone'] !== '')->values();

        if ($members->count() < 2 || $members->count() > $limit) {
            throw ValidationException::withMessages(['members' => "Add between 2 and {$limit} members."]);
        }
        if ($members->pluck('phone')->duplicates()->isNotEmpty()) {
            throw ValidationException::withMessages(['members' => 'Member phone numbers must be unique.']);
        }
        if ($members->pluck('phone')->contains($creator->phone)) {
            $members = $members->reject(fn ($m) => $m['phone'] === preg_replace('/\D+/', '', $creator->phone))->values();
        }
        $members->prepend(['name' => preg_replace('/\s+/', ' ', trim((string) $creator->full_name)), 'phone' => preg_replace('/\D+/', '', $creator->phone), 'email' => $creator->email]);
        if ($members->count() > $limit) {
            throw ValidationException::withMessages(['members' => "This group only has {$limit} slots, including you."]);
        }

        $order = collect($data['payout_order'] ?? range(0, $members->count() - 1))
            ->map(fn ($v) => (int) $v)->filter(fn ($v) => $v >= 0 && $v < $members->count())->unique()->values();
        foreach (range(0, $members->count() - 1) as $index) {
            if (! $order->contains($index)) $order->push($index);
        }

        return DB::transaction(function () use ($creator, $data, $amount, $members, $order, $limit) {
            $group = AjoGroup::create([
                'reference' => 'AJO-'.now()->format('Ymd').'-'.Str::upper(Str::random(6)),
                'creator_id' => $creator->id,
                'name' => trim((string) $data['name']),
                'contribution_amount' => $amount,
                'frequency' => $data['frequency'] ?? 'monthly',
                'member_limit' => $limit,
                'start_date' => $data['start_date'],
                'status' => 'pending_approval',
                'payout_order' => $order->all(),
                'metadata' => ['sandbox' => true, 'members_target' => $limit],
            ]);

            foreach ($members as $index => $member) {
                AjoMember::create([
                    'group_id' => $group->id,
                    'name' => strtoupper(preg_replace('/\s+/', ' ', trim($member['name']))),
                    'phone' => $member['phone'],
                    'email' => $member['email'],
                    'position' => $index,
                    'is_creator' => $index === 0,
                    'status' => 'active',
                ]);
            }

            return $group->load('members');
        });
    }

    public function approve(AjoGroup $group, int $adminId): AjoGroup
    {
        if ($group->status !== 'pending_approval') {
            throw ValidationException::withMessages(['group' => 'This group has already been reviewed.']);
        }
        $members = $group->members->values();
        $order = collect($group->payout_order ?? range(0, $members->count() - 1))->map(fn ($v) => (int) $v)->values();
        $pot = bcmul((string) $group->contribution_amount, (string) $members->count(), 2);
        $schedule = [];
        $start = \Carbon\CarbonImmutable::parse($group->start_date);
        foreach ($order as $cycleIndex => $memberIndex) {
            $member = $members[$memberIndex] ?? $members[$cycleIndex] ?? null;
            if (! $member) continue;
            $date = $group->frequency === 'weekly' ? $start->addWeeks($cycleIndex) : $start->addMonthsNoOverflow($cycleIndex);
            $schedule[] = [
                'cycle' => $cycleIndex + 1,
                'date' => $date->toDateString(),
                'recipient_member_id' => $member->id,
                'recipient_name' => $member->name,
                'amount' => $pot,
            ];
        }

        $group->update(['status' => 'active', 'approved_by' => $adminId, 'approved_at' => now(), 'schedule' => $schedule]);

        return $group->fresh(['members']);
    }

    public function reject(AjoGroup $group, string $reason): AjoGroup
    {
        if ($group->status !== 'pending_approval') {
            throw ValidationException::withMessages(['group' => 'This group has already been reviewed.']);
        }
        $group->update(['status' => 'rejected', 'rejection_reason' => $reason]);

        return $group->fresh();
    }

    public function forCustomer(Customer $customer): array
    {
        return AjoGroup::with('members')->where('creator_id', $customer->id)->latest()->get()
            ->map(fn (AjoGroup $group) => $this->present($group))->all();
    }

    public function present(AjoGroup $group): array
    {
        $group->loadMissing('members');

        return [
            'id' => $group->id,
            'reference' => $group->reference,
            'name' => $group->name,
            'contribution_amount' => $group->contribution_amount,
            'frequency' => $group->frequency,
            'member_limit' => $group->member_limit,
            'start_date' => $group->start_date?->toDateString(),
            'status' => $group->status,
            'rejection_reason' => $group->rejection_reason,
            'schedule' => $group->schedule ?? [],
            'members' => $group->members->map(fn (AjoMember $member) => [
                'id' => $member->id, 'name' => $member->name, 'phone' => $member->phone,
                'position' => $member->position, 'is_creator' => $member->is_creator, 'status' => $member->status,
            ])->all(),
            'created_at' => optional($group->created_at)->toIso8601String(),
        ];
    }

    public function adminList(?string $status = null): array
    {
        return AjoGroup::with('members', 'creator')
            ->when($status, fn ($q) => $q->where('status', $status))
            ->latest()->limit(100)->get()
            ->map(fn (AjoGroup $group) => $this->present($group) + ['creator' => ['name' => $group->creator?->full_name, 'reference' => $group->creator?->reference]])->all();
    }
}
