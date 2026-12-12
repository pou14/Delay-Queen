#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  seed) sql_file="scripts/dev-flights-seed.sql" ;;
  cleanup) sql_file="scripts/dev-flights-cleanup.sql" ;;
  *) echo "Usage: DQ_SEED_EMAIL=<local account email> $0 {seed|cleanup} (local D1 only)" >&2; exit 2 ;;
esac
: "${DQ_SEED_EMAIL:?Set DQ_SEED_EMAIL to the intended existing local account}"
umask 077
tmp_sql=$(mktemp "${TMPDIR:-/tmp}/dq-seed.XXXXXX")
trap 'rm -f "$tmp_sql"' EXIT HUP INT TERM
python3 - "$sql_file" "$tmp_sql" <<'PY'
import os, pathlib, re, sys
email = os.environ['DQ_SEED_EMAIL'].strip().lower()
if not re.fullmatch(r"[a-z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-z0-9.-]+", email) or len(email) > 254:
    raise SystemExit('Invalid DQ_SEED_EMAIL')
source = pathlib.Path(sys.argv[1]).read_text()
assert source.count('{{SEED_EMAIL_SQL}}') == 1
pathlib.Path(sys.argv[2]).write_text(source.replace('{{SEED_EMAIL_SQL}}', "'" + email.replace("'", "''") + "'"))
PY
if [ -n "${DQ_LOCAL_D1_PERSIST_TO:-}" ]; then
  npx wrangler d1 execute delay-queen --local --persist-to "$DQ_LOCAL_D1_PERSIST_TO" --file "$tmp_sql"
else
  npx wrangler d1 execute delay-queen --local --file "$tmp_sql"
fi
