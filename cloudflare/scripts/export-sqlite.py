#!/usr/bin/env python3
"""
Export the current SQLite dataset as D1-compatible INSERT statements.

The current dataset is demo/test data. Sensitive session, token and webhook
payload tables are excluded. The export is written outside the repository by
default so customer data is not committed.
"""
import argparse
import sqlite3
from pathlib import Path

EXCLUDED = {
    'sqlite_sequence',
    'migrations',
    'sessions',
    'cache',
    'cache_locks',
    'jobs',
    'job_batches',
    'failed_jobs',
    'personal_access_tokens',
    'password_reset_tokens',
    'alatpay_webhook_events',
    'audit_logs',
    'communication_logs',
}


def quote(value):
    if value is None:
        return 'NULL'
    if isinstance(value, (int, float)):
        return str(value)
    if isinstance(value, bytes):
        return "X'" + value.hex() + "'"
    return "'" + str(value).replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--database', default='backend/database/database.sqlite')
    parser.add_argument('--output', default='/tmp/bsave-staging-data.sql')
    args = parser.parse_args()

    db = sqlite3.connect(args.database)
    db.row_factory = sqlite3.Row
    tables = [row[0] for row in db.execute(
        "SELECT name FROM sqlite_master WHERE type='table' ORDER BY rowid"
    ) if row[0] not in EXCLUDED and not row[0].startswith('sqlite_')]

    lines = ['PRAGMA defer_foreign_keys = ON;']
    counts = {}
    for table in tables:
        columns = [row[1] for row in db.execute(f'PRAGMA table_info("{table}")')]
        if not columns:
            continue
        rows = list(db.execute(f'SELECT * FROM "{table}"'))
        counts[table] = len(rows)
        for row in rows:
            values = ','.join(quote(row[column]) for column in columns)
            cols = ','.join(f'"{column}"' for column in columns)
            lines.append(f'INSERT OR IGNORE INTO "{table}" ({cols}) VALUES ({values});')

    Path(args.output).write_text('\n'.join(lines) + '\n')
    print(f'wrote {args.output}')
    print(f'tables={len(counts)} rows={sum(counts.values())}')
    for table, count in sorted(counts.items(), key=lambda item: item[1], reverse=True):
        if count:
            print(f'{table}\t{count}')


if __name__ == '__main__':
    main()
