#!/usr/bin/env bash
# Spins up a throwaway local Postgres, applies the Daily Canvas migration on top of a
# tiny Supabase stand-in, and runs the SQL behaviour tests. Needs PostgreSQL 15+ binaries.
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
BIN="$(ls -d /usr/lib/postgresql/*/bin 2>/dev/null | sort -V | tail -1)"
[ -x "$BIN/initdb" ] || { echo "PostgreSQL server binaries not found; skipping SQL tests."; exit 0; }
DIR="$(mktemp -d)"
PORT=54329
cleanup() { "$BIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"; }
trap cleanup EXIT
RUN=""
if [ "$(id -u)" = "0" ]; then chown -R postgres "$DIR"; RUN="runuser -u postgres --"; fi
$RUN "$BIN/initdb" -D "$DIR/data" -A trust -U postgres >/dev/null
$RUN "$BIN/pg_ctl" -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" start -w >/dev/null
PSQL=(psql -X -q -h "$DIR" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1)
"${PSQL[@]}" -f "$ROOT/supabase/tests/supabase-shim.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0010_daily_canvas.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0010_daily_canvas.sql"   # must be re-runnable
"${PSQL[@]}" -f "$ROOT/supabase/tests/canvas.test.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0011_promptsatori.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0011_promptsatori.sql"  # must be re-runnable
"${PSQL[@]}" -f "$ROOT/supabase/tests/satori.test.sql"
# Post folders + social analytics (0014), on a fresh database with the WriteSatori tables it builds on.
"${PSQL[@]}" -c "create database analytics_test" >/dev/null
APSQL=(psql -X -q -h "$DIR" -p "$PORT" -U postgres -d analytics_test -v ON_ERROR_STOP=1)
"${APSQL[@]}" -f "$ROOT/supabase/tests/supabase-shim.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0002_documents.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0005_posts.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0014_post_folders_analytics.sql" 2>/dev/null
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0014_post_folders_analytics.sql" 2>/dev/null  # must be re-runnable
"${APSQL[@]}" -f "$ROOT/supabase/tests/analytics.test.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0015_satori_connectors.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0015_satori_connectors.sql"   # must be re-runnable
"${PSQL[@]}" -f "$ROOT/supabase/tests/satori-connectors.test.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0016_satori_costs.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/0016_satori_costs.sql"   # must be re-runnable
"${PSQL[@]}" -f "$ROOT/supabase/tests/satori-costs.test.sql"
# Published documents (0017), on the same WriteSatori test database.
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0017_document_published.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0017_document_published.sql" 2>/dev/null  # must be re-runnable
"${APSQL[@]}" -f "$ROOT/supabase/tests/published.test.sql"
# WriteSatori members-only (0018): owner keeps access, a shared-database stranger is kept out,
# and re-running older updates afterwards doesn't loosen anything.
"${APSQL[@]}" -f "$ROOT/supabase/tests/storage-shim.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0009_prompt_packs.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0018_writesatori_members.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0018_writesatori_members.sql" 2>/dev/null  # must be re-runnable
"${APSQL[@]}" -f "$ROOT/supabase/tests/members.test.sql"
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0009_prompt_packs.sql" 2>/dev/null
"${APSQL[@]}" -f "$ROOT/supabase/migrations/0014_post_folders_analytics.sql" 2>/dev/null
"${APSQL[@]}" -f "$ROOT/supabase/tests/members-rerun.test.sql"
