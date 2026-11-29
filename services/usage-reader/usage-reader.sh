#!/bin/sh
# Creates (or updates) a read-only Postgres login for Switchboard's live usage view.
# It can SELECT from Flagsmith's two flag-usage tables and nothing else.
set -eu

psql -v ON_ERROR_STOP=1 -h "${PGHOST:-postgres}" -U "${PGUSER:-postgres}" -d "${PGDATABASE:-flagsmith}" \
  -v reader_password="$USAGE_READER_PASSWORD" <<'SQL'
SELECT format('CREATE ROLE switchboard_reader LOGIN PASSWORD %L', :'reader_password')
WHERE NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'switchboard_reader') \gexec
SELECT format('ALTER ROLE switchboard_reader WITH LOGIN PASSWORD %L', :'reader_password') \gexec
GRANT CONNECT ON DATABASE flagsmith TO switchboard_reader;
GRANT USAGE ON SCHEMA public TO switchboard_reader;
GRANT SELECT ON app_analytics_featureevaluationraw, app_analytics_featureevaluationbucket TO switchboard_reader;
SQL

echo "usage-reader: switchboard_reader can read the flag usage tables only"
