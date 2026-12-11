#!/bin/bash
# Usage: tests/run.sh  (needs a scratch Postgres; PSQL env var = connection command)
set -e
cd "$(dirname "$0")/.."
PSQL=${PSQL:-"psql -h localhost -U postgres"}
$PSQL -q -c "drop database if exists boafo_test" -c "create database boafo_test"
run() { $PSQL -d boafo_test -v ON_ERROR_STOP=1 -q "$@"; }
run -f tests/00_supabase_stubs.sql
for f in migrations/*.sql; do sed 's/^create extension if not exists pg_cron;//' "$f" | run; done
run -f seed.sql
for t in tests/[1-9]*.sql; do echo "== $t"; run -f "$t"; done
