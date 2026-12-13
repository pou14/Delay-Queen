import {execFileSync} from 'node:child_process';
import {expect,it} from 'vitest';
it('adds conservative legacy state without changing records, jobs, retention, or accounting',()=>{
 const code=`import sqlite3,pathlib,json
c=sqlite3.connect(':memory:')
for p in sorted(pathlib.Path('migrations').glob('*.sql')):
 if p.name=='0016_flight_field_overrides.sql': break
 c.executescript(p.read_text())
c.execute("INSERT INTO users (id,google_sub,email,name,role,created_at) VALUES ('u','sub','fake@example.test','User','owner',0)")
c.execute("INSERT INTO flights (id,number,date,airline,origin,destination,operational,departure_delay,arrival_delay,notes,created_at,updated_at,owner_id) VALUES ('f','BR123','2025-01-01','Example','TPE','SFO','landed',52,NULL,'private','a','b','u')")
c.execute("INSERT INTO flight_manual_times VALUES ('f','2025-01-01T12:30:00Z',NULL)")
c.execute("INSERT INTO tracking_jobs (flight_id,owner_id,provider,next_check_at,monitoring_state,snapshot,snapshot_expires_at) VALUES ('f','u','flightaware',123,'active','{}',456)")
c.execute("INSERT INTO api_reservations (id,owner_id,month,reserved_microusd,reserved_result_sets,attempted_at) VALUES ('r','u','2025-01',5000,1,1)")
c.execute("INSERT INTO sessions VALUES ('fake-hash','u',999)")
c.execute("INSERT INTO invitations VALUES ('invite','fake-invite','owner',1,0,999,0,0)")
c.execute("INSERT INTO provider_usage_observations VALUES ('flightaware',0,999,1,2,10000,999,'{}')")
c.execute("INSERT INTO provider_quota_headers (id,observed_at,reset_at,valid,details) VALUES ('quota',1,999,1,'{}')")
c.execute('INSERT INTO historical_provider_snapshots VALUES (?,?,?,?)',('f',json.dumps({'provider_marker':'restricted'}),5,6))
accounting={name:c.execute('SELECT * FROM '+name).fetchall() for name in ['sessions','invitations','provider_usage_observations','provider_quota_headers','historical_provider_snapshots','user_profiles']}
flight=c.execute('SELECT * FROM flights').fetchone();job=c.execute('SELECT * FROM tracking_jobs').fetchone();reservation=c.execute('SELECT * FROM api_reservations').fetchone();c.commit()
c.executescript(pathlib.Path('migrations/0016_flight_field_overrides.sql').read_text())
assert c.execute('SELECT * FROM flights').fetchone()==flight
assert c.execute('SELECT * FROM tracking_jobs').fetchone()==job
assert c.execute('SELECT * FROM api_reservations').fetchone()==reservation
for name,rows in accounting.items(): assert c.execute('SELECT * FROM '+name).fetchall()==rows
assert 'restricted' not in str(c.execute('SELECT * FROM flight_field_overrides').fetchall())
items={field:(kind,json.loads(value)) for field,kind,value in c.execute('SELECT field,kind,value_json FROM flight_field_overrides')}
assert items['departure_delay']==('legacy',52)
assert items['arrival_delay']==('legacy',None)
assert items['actual_departure']==('manual','2025-01-01T12:30:00Z')
assert 'actual_arrival' not in items
try: c.execute("INSERT INTO flight_field_overrides VALUES ('f','actual_arrival','cleared',json_quote('2025-01-01'))")
except sqlite3.IntegrityError: pass
else: raise AssertionError('cleared value must be null')
try: c.execute("INSERT INTO flight_field_overrides VALUES ('f','actual_arrival','manual','null')")
except sqlite3.IntegrityError: pass
else: raise AssertionError('manual value cannot be null')
assert c.execute("SELECT count(*) FROM users WHERE id='u'").fetchone()[0]==1
`;
 expect(()=>execFileSync('python3',['-c',code],{cwd:process.cwd()})).not.toThrow();
});
