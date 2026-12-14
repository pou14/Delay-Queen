#!/bin/sh
# Uses an isolated D1 database and disposable sessions; never touches the normal local database.
set -eu
cd "$(dirname "$0")/.."
state_dir=$(mktemp -d "${TMPDIR:-/tmp}/dq-local-d1.XXXXXX")
worker_pid=''
port=${DQ_TEST_PORT:-8791}
cleanup() { if [ -n "$worker_pid" ]; then kill "$worker_pid" 2>/dev/null || true; wait "$worker_pid" 2>/dev/null || true; fi; rm -rf "$state_dir"; }
trap cleanup EXIT INT TERM
export XDG_CONFIG_HOME="$state_dir/config"
npx wrangler d1 migrations apply delay-queen --local --persist-to "$state_dir/state" > "$state_dir/migrations.log"
DQ_TEST_STATE="$state_dir/state" python3 - <<'PY'
import sqlite3,glob,hashlib,base64,time,os
paths=[p for p in glob.glob(os.environ['DQ_TEST_STATE']+'/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if os.path.basename(p)!='metadata.sqlite'];assert len(paths)==1
c=sqlite3.connect(paths[0]);now=int(time.time()*1000)
for role in ('admin','owner','viewer','viewer2','pending','legacy','onboarding'):
 user_id='00000000-0000-4000-8000-000000000002' if role=='viewer2' else '00000000-0000-4000-8000-000000000003' if role=='owner' else '00000000-0000-4000-8000-000000000004' if role=='legacy' else 'test-'+role
 token='isolated-test-'+role;hashed=base64.urlsafe_b64encode(hashlib.sha256(token.encode()).digest()).decode().rstrip('=')
 c.execute('INSERT INTO users VALUES (?,?,?,?,?,0,?)',(user_id,'sub-'+role,role+'@example.test',role,None if role in ('pending','onboarding') else 'viewer' if role=='viewer2' else 'owner' if role=='legacy' else role,now))
 c.execute('INSERT INTO sessions VALUES (?,?,?)',(hashed,user_id,now+86400000))
c.execute("UPDATE user_profiles SET leaderboard=0,share_history=0 WHERE user_id='00000000-0000-4000-8000-000000000004'")
c.execute("DELETE FROM privacy_review_pending WHERE user_id NOT IN ('test-pending','test-onboarding','00000000-0000-4000-8000-000000000004')")
c.execute("INSERT OR IGNORE INTO privacy_review_pending VALUES ('00000000-0000-4000-8000-000000000004')")
logout_token='isolated-test-admin-logout';logout_hash=base64.urlsafe_b64encode(hashlib.sha256(logout_token.encode()).digest()).decode().rstrip('=')
c.execute('INSERT INTO sessions VALUES (?,?,?)',(logout_hash,'test-admin',now+86400000))
device_token='isolated-test-legacy-device';device_hash=base64.urlsafe_b64encode(hashlib.sha256(device_token.encode()).digest()).decode().rstrip('=')
c.execute('INSERT INTO sessions VALUES (?,?,?)',(device_hash,'00000000-0000-4000-8000-000000000004',now+86400000))
onboarding_token='isolated-test-onboarding-device';onboarding_hash=base64.urlsafe_b64encode(hashlib.sha256(onboarding_token.encode()).digest()).decode().rstrip('=')
c.execute('INSERT INTO sessions VALUES (?,?,?)',(onboarding_hash,'test-onboarding',now+86400000))
poyi_id='00000000-0000-4000-8000-000000000005'
c.execute('INSERT INTO users VALUES (?,?,?,?,?,0,?)',(poyi_id,'sub-poyi','fixture@example.test','Fictional Test User','owner',now))
c.execute("INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)",('genuine-poyi','BR990','2024-12-01','EVA Air','TPE','NRT','landed',0,0,'Existing genuine local record','2024-12-01','2024-12-01',poyi_id))
c.commit()
PY
export DQ_LOCAL_D1_PERSIST_TO="$state_dir/state"
export DQ_SEED_EMAIL="fixture@example.test"
./scripts/dev-flights.sh seed > /dev/null
DQ_TEST_STATE="$state_dir/state" python3 - <<'PY'
import sqlite3,glob,os
path=[p for p in glob.glob(os.environ['DQ_TEST_STATE']+'/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if os.path.basename(p)!='metadata.sqlite'][0]
c=sqlite3.connect(path)
assert c.execute("SELECT COUNT(*) FROM flights WHERE development_seed='poyi-v5-fictional-2026'").fetchone()[0]==18
assert c.execute("SELECT COUNT(*) FROM flights WHERE id='genuine-poyi' AND development_seed IS NULL").fetchone()[0]==1
PY
./scripts/dev-flights.sh seed > /dev/null
DQ_TEST_STATE="$state_dir/state" python3 - <<'PY'
import sqlite3,glob,os
path=[p for p in glob.glob(os.environ['DQ_TEST_STATE']+'/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if os.path.basename(p)!='metadata.sqlite'][0]
c=sqlite3.connect(path)
assert c.execute("SELECT COUNT(*) FROM flights WHERE development_seed='poyi-v5-fictional-2026'").fetchone()[0]==18
PY
./scripts/dev-flights.sh cleanup > /dev/null
DQ_TEST_STATE="$state_dir/state" python3 - <<'PY'
import sqlite3,glob,os
path=[p for p in glob.glob(os.environ['DQ_TEST_STATE']+'/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if os.path.basename(p)!='metadata.sqlite'][0]
c=sqlite3.connect(path)
assert c.execute("SELECT COUNT(*) FROM flights WHERE development_seed='poyi-v5-fictional-2026'").fetchone()[0]==0
assert c.execute("SELECT COUNT(*) FROM flights WHERE id='genuine-poyi' AND development_seed IS NULL").fetchone()[0]==1
PY
unset DQ_LOCAL_D1_PERSIST_TO
if curl -s -o /dev/null http://localhost:$port/; then echo "Port $port is already in use; stop its server before running this test." >&2; exit 1; fi
npx wrangler dev --ip localhost --port "$port" --persist-to "$state_dir/state" --var GOOGLE_CLIENT_ID:integration-client --var GOOGLE_CLIENT_SECRET:integration-secret --var GOOGLE_REDIRECT_URI:http://localhost:$port/api/auth/google/callback --var ADMIN_GOOGLE_EMAIL:admin@example.test --var AERODATABOX_ENABLED:false --var AERODATABOX_BACKFILL_APPROVED:false --var AERODATABOX_API_KEY:disabled-for-test --var AUTOMATIC_MONITORING_ENABLED:false --var FLIGHTAWARE_RECONCILIATION_ENABLED:false --var FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:false --var AERODATABOX_BOOTSTRAP_ALLOWED:false --var FLIGHT_PROVIDER:mock --var FLIGHTAWARE_MONTHLY_REQUEST_LIMIT:800 --var FLIGHTAWARE_MONTHLY_COST_LIMIT_CENTS:400 --var FLIGHTAWARE_EXTERNAL_REQUESTS:0 --var FLIGHTAWARE_EXTERNAL_MICROUSD:0 --var AERODATABOX_EXTERNAL_REQUESTS:0 --var AERODATABOX_EXTERNAL_UNITS:0 --var FLIGHTAWARE_ENABLED:false --var FLIGHTAWARE_LICENSE_CONFIRMED:false --var FLIGHTAWARE_API_KEY:disabled-for-test > "$state_dir/worker.log" 2>&1 &
worker_pid=$!
for i in $(seq 1 60); do if curl -s -o /dev/null http://localhost:$port/api/auth/me; then break; fi; if ! kill -0 "$worker_pid" 2>/dev/null; then cat "$state_dir/worker.log"; exit 1; fi; sleep 1; done
if [ "${DQ_TEST_GREP:-}" != "" ]; then DQ_LOCAL_D1_TEST=1 DQ_BASE_URL=http://localhost:$port npx playwright test e2e/local-d1.spec.ts --project=desktop --workers=1 --grep "$DQ_TEST_GREP"; exit; fi
DQ_BASE_URL=http://localhost:$port npx playwright test e2e/diary.spec.ts e2e/public.spec.ts
DQ_LOCAL_D1_TEST=1 DQ_BASE_URL=http://localhost:$port npx playwright test e2e/local-d1.spec.ts --project=desktop --workers=1
