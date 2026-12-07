<?php

namespace Database\Seeders;

use App\Models\Permission;
use App\Models\Role;
use Illuminate\Database\Seeder;

class RolePermissionSeeder extends Seeder
{
    public function run(): void
    {
        $permissions = [
            ['dashboard.view', 'View dashboard', 'dashboard'],
            ['customers.view', 'View customers', 'customers'],
            ['customers.manage', 'Manage customers', 'customers'],
            ['kyc.view', 'View KYC records', 'kyc'],
            ['kyc.review', 'Review and verify KYC', 'kyc'],
            ['applications.view', 'View applications', 'applications'],
            ['applications.review', 'Review applications', 'applications'],
            ['applications.approve', 'Approve or reject applications', 'applications'],
            ['loans.view', 'View loans', 'loans'],
            ['loans.disburse', 'Disburse approved loans', 'loans'],
            ['products.view', 'View loan products', 'products'],
            ['products.manage', 'Manage loan products', 'products'],
            ['payments.view', 'View payments', 'collections'],
            ['repayments.record', 'Record repayments', 'collections'],
            ['payments.reverse', 'Reverse payments', 'collections'],
            ['collections.view', 'View collections', 'collections'],
            ['guarantors.manage', 'Manage guarantors', 'guarantors'],
            ['deposits.manage', 'Manage security deposits', 'deposits'],
            ['insurance.view', 'View insurance records', 'insurance'],
            ['reports.view', 'View financial reports', 'reports'],
            ['staff.view', 'View staff', 'administration'],
            ['staff.manage', 'Manage staff', 'administration'],
            ['roles.manage', 'Manage roles and permissions', 'administration'],
            ['audit.view', 'View audit logs', 'administration'],
            ['settings.view', 'View settings', 'administration'],
            ['settings.manage', 'Manage settings', 'administration'],
            ['communications.view', 'View communications', 'communications'],
            ['communications.send', 'Send communications', 'communications'],
            ['support.view', 'View support desk', 'support'],
            ['support.manage', 'Manage complaints and messages', 'support'],
            ['leads.view', 'View AI leads', 'leads'],
            ['leads.manage', 'Manage and assign AI leads', 'leads'],
        ];

        foreach ($permissions as [$slug, $name, $group]) {
            Permission::updateOrCreate(['slug' => $slug], ['name' => $name, 'group_name' => $group]);
        }

        $map = [
            'super_admin' => ['name' => 'Super Administrator', 'permissions' => '*'],
            'admin' => ['name' => 'Administrator', 'permissions' => '*'],
            'credit_officer' => ['name' => 'Credit Officer', 'permissions' => [
                'dashboard.view', 'customers.view', 'kyc.view', 'applications.view', 'applications.review',
                'applications.approve', 'loans.view', 'products.view', 'guarantors.manage', 'reports.view', 'support.view', 'leads.view', 'leads.manage',
            ]],
            'collections_officer' => ['name' => 'Collections Officer', 'permissions' => [
                'dashboard.view', 'customers.view', 'loans.view', 'payments.view', 'repayments.record',
                'payments.reverse', 'collections.view', 'deposits.manage', 'insurance.view',
                'communications.view', 'communications.send', 'support.view', 'leads.view',
            ]],
            'compliance_officer' => ['name' => 'Compliance Officer', 'permissions' => [
                'dashboard.view', 'customers.view', 'kyc.view', 'kyc.review', 'applications.view',
                'audit.view', 'reports.view', 'settings.view', 'leads.view',
            ]],
            'support_agent' => ['name' => 'Support Agent', 'permissions' => [
                'dashboard.view', 'customers.view', 'kyc.view', 'applications.view', 'loans.view',
                'support.view', 'support.manage', 'communications.view', 'communications.send', 'leads.view',
            ]],
            'customer' => ['name' => 'Customer', 'permissions' => []],
        ];

        $allPermissions = Permission::pluck('id')->all();

        foreach ($map as $slug => $config) {
            $role = Role::updateOrCreate(['slug' => $slug], [
                'name' => $config['name'],
                'description' => $config['name'].' role',
                'is_system' => true,
            ]);

            if ($config['permissions'] === '*') {
                $role->permissions()->sync($allPermissions);
            } elseif (in_array($slug, ['credit_officer', 'collections_officer', 'compliance_officer', 'support_agent'], true)) {
                $role->permissions()->sync(Permission::whereIn('slug', $config['permissions'])->pluck('id'));
            } else {
                $role->permissions()->sync([]);
            }
        }
    }
}
