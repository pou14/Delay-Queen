#!/bin/sh
# Disposable localhost-only acceptance environment. Never touches normal local D1.
set -eu
cd "$(dirname "$0")/.."
state_dir=$(mktemp -d "${TMPDIR:-/tmp}/dq-uat.XXXXXX")
worker_pid=''; login_pid=''
cleanup() {
  [ -z "$login_pid" ] || kill "$login_pid" 2>/dev/null || true
  [ -z "$worker_pid" ] || kill "$worker_pid" 2>/dev/null || true
  [ -z "$login_pid" ] || wait "$login_pid" 2>/dev/null || true
  [ -z "$worker_pid" ] || wait "$worker_pid" 2>/dev/null || true
  rm -rf "$state_dir"
}
trap cleanup EXIT INT TERM
umask 077
if curl -s -o /dev/null http://localhost:8791/ || curl -s -o /dev/null http://localhost:8792/; then echo 'Port 8791 or 8792 is already in use.' >&2; exit 1; fi
export XDG_CONFIG_HOME="$state_dir/config"
# A separate config directory prevents Wrangler from loading the project's .dev.vars.
DQ_UAT_ROOT="$PWD" DQ_UAT_CONFIG="$state_dir/wrangler.json" python3 - <<'CONFIG'
import json,os
root=os.environ['DQ_UAT_ROOT']
config={'name':'delay-queen-uat','main':root+'/worker/index.ts','compatibility_date':'2026-11-01','assets':{'directory':root+'/dist','binding':'ASSETS','not_found_handling':'single-page-application','run_worker_first':True},'d1_databases':[{'binding':'DB','database_name':'delay-queen','database_id':'disposable-uat','migrations_dir':root+'/migrations'}]}
with open(os.environ['DQ_UAT_CONFIG'],'w') as f: json.dump(config,f)
CONFIG
npx wrangler d1 migrations apply delay-queen --config "$state_dir/wrangler.json" --local --persist-to "$state_dir/state" > "$state_dir/migrations.log" 2>&1
DQ_UAT_STATE="$state_dir/state" python3 - <<'PY'
import sqlite3,glob,hashlib,base64,time,os,datetime,json,uuid
paths=[p for p in glob.glob(os.environ['DQ_UAT_STATE']+'/v3/d1/miniflare-D1DatabaseObject/*.sqlite') if os.path.basename(p)!='metadata.sqlite'];assert len(paths)==1
c=sqlite3.connect(paths[0]);now=int(time.time()*1000)
for role in ('admin','member','viewer','pending'):
 user={'admin':'00000000-0000-4000-8000-000000000001','member':'00000000-0000-4000-8000-000000000002','viewer':'00000000-0000-4000-8000-000000000003','pending':'00000000-0000-4000-8000-000000000004'}[role];token='disposable-uat-'+role;hashed=base64.urlsafe_b64encode(hashlib.sha256(token.encode()).digest()).decode().rstrip('=')
 dbrole={'admin':'admin','member':'owner','viewer':'viewer','pending':None}[role]
 c.execute('INSERT INTO users VALUES (?,?,?,?,?,0,?)',(user,'sub-'+user,role+'@example.test','Test '+role,dbrole,now))
 c.execute('INSERT INTO sessions VALUES (?,?,?)',(hashed,user,now+12*3600000))
 c.execute('DELETE FROM privacy_review_pending WHERE user_id=?',(user,))
# All records are fictional and confined to this disposable database.
today=datetime.date.today()
users={role:'00000000-0000-4000-8000-00000000000'+str(i) for i,role in enumerate(('admin','member','viewer','pending'),1)}
for role,avatar in [('admin','👑'),('member','🐱'),('viewer','🐼')]:
 c.execute('UPDATE user_profiles SET display_name=?,avatar=?,leaderboard=1,share_history=1 WHERE user_id=?',('測試'+{'admin':'管理員','member':'會員','viewer':'觀察員'}[role],avatar,users[role]))
records=[
 ('admin','DQ101',-30,'星星航空','TPE','NRT','landed',0,0,'準時'),
 ('admin','DQ102',-29,'雲朵航空','NRT','TPE','landed',0,0,'提早抵達'),
 ('admin','DQ103',-28,'星星航空','TPE','HKG','landed',20,10,'短延誤'),
 ('admin','DQ104',-27,'月亮航空','TPE','LAX','landed',240,210,'長時間延誤、跨國過夜'),
 ('admin','DQ105',-26,'雲朵航空','HKG','SIN','cancelled',None,None,'取消'),
 ('admin','DQ106',-25,'月亮航空','LAX','SFO','landed',None,None,'延誤未知'),
 ('admin','DQ107',10,'星星航空','TPE','SFO','scheduled',None,None,'即將出發、預估延誤'),
 ('admin','DQ108',20,'雲朵航空','SFO','TPE','scheduled',None,None,'跨國過夜'),
 ('member','DQ201',-20,'星星航空','TPE','HND','landed',30,25,'排行榜平手'),
 ('viewer','DQ301',-20,'雲朵航空','TPE','HKG','landed',30,20,'排行榜平手'),
]
for role,number,days,airline,origin,dest,status,delay,arrival,note in records:
 fid=str(uuid.uuid4());date=(today+datetime.timedelta(days=days)).isoformat();stamp=datetime.datetime.now(datetime.timezone.utc).isoformat()
 c.execute('INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id,development_seed) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)',(fid,number,date,airline,origin,dest,status,delay,arrival,'虛構 UAT：'+note,stamp,stamp,users[role],'disposable-uat'))
 if number in ('DQ102','DQ104','DQ107','DQ108'):
  base=datetime.datetime.combine(today+datetime.timedelta(days=days),datetime.time(15),datetime.timezone.utc)
  iso=lambda d:d.isoformat().replace('+00:00','Z')
  snap={'number':number,'airline':airline,'origin':origin,'destination':dest,'operational':status,'scheduled_departure':iso(base),'scheduled_arrival':iso(base+datetime.timedelta(hours=12)),'estimated_departure':iso(base+datetime.timedelta(minutes=45)) if number=='DQ107' else None,'estimated_arrival':iso(base+datetime.timedelta(hours=12,minutes=30)) if number=='DQ107' else None,'actual_departure':iso(base) if number=='DQ102' else None,'actual_arrival':iso(base+datetime.timedelta(hours=11,minutes=45)) if number=='DQ102' else None,'departure_delay':delay,'arrival_delay':arrival}
  c.execute("INSERT INTO tracking_jobs (flight_id,owner_id,provider,monitoring_state,snapshot,snapshot_expires_at) VALUES (?,?,'mock','finalized',?,?)",(fid,users[role],json.dumps(snap),now+12*3600000))
c.commit()
PY
cat > "$state_dir/login.py" <<'PY'
from http.server import HTTPServer,BaseHTTPRequestHandler
class Handler(BaseHTTPRequestHandler):
 def do_GET(self):
  role=self.path.strip('/')
  if role not in ('admin','member','viewer','pending'):
   self.send_response(404);self.end_headers();return
  self.send_response(303);self.send_header('Location','http://localhost:8791/');self.send_header('Set-Cookie','dq_session=disposable-uat-'+role+'; HttpOnly; SameSite=Lax; Path=/');self.send_header('Cache-Control','no-store');self.end_headers()
 def log_message(self,*args): pass
HTTPServer(('127.0.0.1',8792),Handler).serve_forever()
PY
npx wrangler dev --config "$state_dir/wrangler.json" --ip localhost --port 8791 --persist-to "$state_dir/state" --var GOOGLE_CLIENT_ID:uat-client --var GOOGLE_CLIENT_SECRET:uat-secret --var GOOGLE_REDIRECT_URI:http://localhost:8791/api/auth/google/callback --var ADMIN_GOOGLE_EMAIL:admin@example.test --var FLIGHT_PROVIDER:mock --var FLIGHTAWARE_ENABLED:false --var FLIGHTAWARE_API_KEY:disabled-for-uat --var FLIGHTAWARE_RECONCILIATION_ENABLED:false --var FLIGHTAWARE_SCHEDULED_RECONCILIATION_ENABLED:false --var AERODATABOX_ENABLED:false --var AERODATABOX_API_KEY:disabled-for-uat --var AERODATABOX_BOOTSTRAP_ALLOWED:false --var AERODATABOX_BACKFILL_APPROVED:false --var AUTOMATIC_MONITORING_ENABLED:false > "$state_dir/worker.log" 2>&1 &
worker_pid=$!
for i in $(seq 1 60); do if curl -s -o /dev/null http://localhost:8791/api/auth/me; then break; fi; if ! kill -0 "$worker_pid" 2>/dev/null; then echo 'Local Worker could not start.' >&2; exit 1; fi; sleep 1; done
python3 "$state_dir/login.py" & login_pid=$!
printf '\nDisposable UAT ready (same computer only):\n  Admin:   http://localhost:8792/admin\n  Member:  http://localhost:8792/member\n  Viewer:  http://localhost:8792/viewer\n  Pending: http://localhost:8792/pending\nUse separate browser profiles for simultaneous accounts. Press Ctrl-C to stop and erase all UAT data.\n'
wait "$worker_pid"
