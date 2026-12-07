-- Reference data only. Demo users are seeded separately and never committed
-- with real credentials.

INSERT INTO roles (id, slug, name) VALUES
  (1, 'customer', 'Customer'),
  (2, 'staff', 'Staff'),
  (3, 'super_admin', 'Super Administrator');

INSERT INTO permissions (id, slug, name) VALUES
  (1, 'dashboard.view', 'View staff dashboard'),
  (2, 'customers.view', 'View customers'),
  (3, 'loans.view', 'View loans'),
  (4, 'loans.approve', 'Approve loans'),
  (5, 'settings.manage', 'Manage settings');

INSERT INTO role_permissions (role_id, permission_id) VALUES
  (2, 1), (2, 2), (2, 3),
  (3, 1), (3, 2), (3, 3), (3, 4), (3, 5);

INSERT INTO branches (id, name, code) VALUES
  (1, 'Head Office', 'HQ');
