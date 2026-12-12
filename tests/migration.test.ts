import {execFileSync} from 'node:child_process';
import {expect,it} from 'vitest';
it('preserves existing flights and enforces one-use invitation redemption atomically',()=>{
 const code=`import sqlite3, pathlib
c=sqlite3.connect(':memory:')
c.executescript(pathlib.Path('migrations/0001_initial.sql').read_text())
c.execute("INSERT INTO flights VALUES ('f','BR52','2025-01-01','','','','unknown',NULL,NULL,'','now','now')")
c.commit()
c.executescript(pathlib.Path('migrations/0002_google_membership.sql').read_text())
assert c.execute('SELECT COUNT(*) FROM flights').fetchone()[0]==1
c.executemany('INSERT INTO users VALUES (?,?,?,?,?,0,0)', [('u1','s1','a@x','A',None),('u2','s2','b@x','B',None)])
c.execute("INSERT INTO invitations VALUES ('i','hash','viewer',1,0,10000,0,0)")
c.execute("INSERT INTO invitation_redemptions VALUES ('u1','i',100)")
try: c.execute("INSERT INTO invitation_redemptions VALUES ('u2','i',100)")
except sqlite3.IntegrityError: pass
else: raise AssertionError('exhausted invitation accepted')
assert c.execute("SELECT role FROM users WHERE id='u1'").fetchone()[0]=='viewer'
assert c.execute("SELECT role FROM users WHERE id='u2'").fetchone()[0] is None
assert c.execute('SELECT uses FROM invitations').fetchone()[0]==1
`;
 expect(()=>execFileSync('python3',['-c',code],{cwd:process.cwd()})).not.toThrow();
});
it('keeps legacy flights unassigned and requires an owner for new flights',()=>{
 const code=`import sqlite3,pathlib
c=sqlite3.connect(':memory:')
for p in sorted(pathlib.Path('migrations').glob('*.sql')):
 if p.name=='0009_personal_diaries.sql':
  c.execute("INSERT INTO flights VALUES ('legacy','BR52','2025-01-01','','','','unknown',NULL,NULL,'','now','now')")
  c.commit()
 c.executescript(p.read_text())
assert c.execute("SELECT owner_id FROM flights WHERE id='legacy'").fetchone()==(None,)
assert c.execute("SELECT development_seed FROM flights WHERE id='legacy'").fetchone()==(None,)
try:c.execute("INSERT INTO flights (id,number,date,operational,created_at,updated_at) VALUES ('new','BR53','2025-01-01','unknown','now','now')")
except sqlite3.IntegrityError:pass
else:raise AssertionError('unowned new record accepted')
assert c.execute('SELECT count(*) FROM flights').fetchone()[0]==1
`;
 expect(()=>execFileSync('python3',['-c',code],{cwd:process.cwd()})).not.toThrow();
});
it('preserves old sharing choices and requires one-time confirmation for new accounts',()=>{
 const code=`import sqlite3,pathlib
c=sqlite3.connect(':memory:')
for p in sorted(pathlib.Path('migrations').glob('*.sql')):
 if p.name=='0011_sharing_confirmation.sql':
  c.execute("INSERT INTO users (id,google_sub,email,name,role,created_at) VALUES ('old','old-sub','old@example.test','Old','owner',0)")
  c.execute("INSERT INTO user_profiles VALUES ('old','Old','',0,0,1,1,1)")
  c.commit()
 c.executescript(p.read_text())
c.execute("INSERT INTO users (id,google_sub,email,name,role,created_at) VALUES ('new','new-sub','new@example.test','New','owner',1)")
assert c.execute("SELECT leaderboard,share_history,share_map,share_achievements,share_wrapped FROM user_profiles WHERE user_id='old'").fetchone()==(0,0,0,0,0)
assert c.execute("SELECT leaderboard,share_history FROM user_profiles WHERE user_id='new'").fetchone()==(1,1)
assert c.execute("SELECT user_id FROM privacy_review_pending ORDER BY user_id").fetchall()==[('new',),('old',)]
`;
 expect(()=>execFileSync('python3',['-c',code],{cwd:process.cwd()})).not.toThrow();
});
