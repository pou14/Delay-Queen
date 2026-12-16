import {
  afterAll,beforeAll,describe,expect,it
} from 'vitest';
import {readFileSync} from 'node:fs';
import {syncAffectedAchievements} from '../worker/achievement-sync';
import type {Env} from '../worker/auth';
import {readAchievementFlights} from '../worker/achievement-flights';

import type {Miniflare as MiniflareType} from 'miniflare';
import {
  syncAchievementUnlocks,
  readAchievementUnlocks,
  acknowledgeAchievementNotifications,
} from '../worker/achievement-storage';

describe.skipIf(process.env.DQ_D1_TEST!=='1')(
  'permanent achievement storage',
  ()=>{
    let mf:MiniflareType;
    let db:D1Database;

    const airports = {
      TPE:{country:'TW',city:'Taipei',lat:1,lon:1},
      IAH:{country:'US',city:'Houston',lat:2,lon:2},
    };

    const now = new Date('2026-12-15T12:00:00Z');

    async function addUser(id:string) {
      await db.prepare(
        'INSERT INTO users (id,email,name,role,revoked) VALUES (?,?,?,?,0)'
      ).bind(id,id+'@test','Traveler','owner').run();
    }

    async function addFlight(
      owner:string,
      id:string,
      delay=0,
      seed:string|null=null
    ) {
      await db.prepare(`
        INSERT INTO flights (
          id,number,date,airline,origin,destination,
          operational,departure_delay,arrival_delay,
          notes,created_at,updated_at,owner_id,
          development_seed
        ) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)
      `).bind(
        id,id,'2025-01-15','EVA','TPE','IAH',
        'landed',delay,0,'','now','now',owner,seed
      ).run();
    }

    const sync = (id:string) =>
      syncAchievementUnlocks(db,id,airports,now);

    beforeAll(async()=>{
      const {
        Miniflare,convertV4MiniflareOptions
      } = await import('miniflare');

      mf = new Miniflare(convertV4MiniflareOptions({
        modules:true,
        script:'export default {fetch(){return new Response("ok")}}',
        d1Databases:['DB'],
      }));

      db = await mf.getD1Database('DB') as unknown as D1Database;

      const schema = [
        'CREATE TABLE users (id TEXT PRIMARY KEY,email TEXT,name TEXT,role TEXT,revoked INTEGER)',
        'CREATE TABLE sessions (token_hash TEXT PRIMARY KEY,user_id TEXT,expires_at INTEGER)',
        'CREATE TABLE flights (id TEXT PRIMARY KEY,number TEXT,date TEXT,airline TEXT,origin TEXT,destination TEXT,operational TEXT,departure_delay INTEGER,arrival_delay INTEGER,notes TEXT,created_at TEXT,updated_at TEXT)',
      ];

      const migrations = [
        '0003_flight_tracking.sql',
        '0005_provider_history.sql',
        '0006_aerodatabox.sql',
        '0007_provider_claims.sql',
        '0008_usage_detail.sql',
        '0009_personal_diaries.sql',
        '0012_provider_reconciliation.sql',
        '0015_manual_flight_times.sql',
        '0016_flight_field_overrides.sql',
        '0020_achievement_unlocks.sql',
        '0021_achievement_legacy.sql','0022_achievement_notifications.sql',
      ].map(name=>readFileSync(
        'migrations/'+name,'utf8'
      )).join('\n')
        .replace(/^--.*$/gm,'')
        .split(';')
        .map(s=>s.trim())
        .filter(Boolean);

      await db.batch(
        [...schema,...migrations].map(s=>db.prepare(s))
      );

      await db.prepare(
        'ALTER TABLE flights ADD COLUMN development_seed TEXT'
      ).run();

      const retainedMigration=readFileSync(
        'migrations/0019_retained_departure_estimates.sql',
        'utf8'
      ).replace(/^--.*$/gm,'').trim();

      const triggerStart=retainedMigration.indexOf(
        'CREATE TRIGGER'
      );

      if(triggerStart<0)
        throw new Error('Retained estimate trigger missing.');

      await db.batch([
        db.prepare(
          retainedMigration.slice(0,triggerStart).trim()
        ),
        db.prepare(
          retainedMigration.slice(triggerStart).trim()
        ),
      ]);

    });

    afterAll(async()=>{await mf?.dispose()});


    describe('silent achievement initialization',()=>{

      async function existingAccount(owner:string){
        await addUser(owner);
        await db.prepare(
          'INSERT INTO achievement_legacy_accounts (user_id) VALUES (?)'
        ).bind(owner).run();
      }

      it('silently initializes historical earned medals',async()=>{
        const owner='baseline-existing';
        await existingAccount(owner);
        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(
          row=>row.notified_at===now.getTime()
        )).toBe(true);

        expect(await sync(owner)).toEqual(rows);
      });

      it('notifies only new medals after initialization',async()=>{
        const owner='baseline-new-medals';
        await existingAccount(owner);
        await addFlight(owner,owner+'-1',300);

        const before=await sync(owner);

        expect(before.length).toBeGreaterThan(0);
        expect(before.every(
          row=>row.notified_at!==null
        )).toBe(true);

        await addFlight(owner,owner+'-2',720);

        const after=await sync(owner);
        const pending=after.filter(
          row=>row.notified_at===null
        );

        expect(pending.length).toBeGreaterThan(0);
        expect(pending).toEqual(expect.arrayContaining([
          expect.objectContaining({
            achievement_id:'Walking Might Be Faster',
            level:5,
          })
        ]));

        for(const medal of before)
          expect(after).toContainEqual(medal);
      });

      it('keeps new account notifications enabled',async()=>{
        const owner='baseline-new-account';
        await addUser(owner);
        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(
          row=>row.notified_at===null
        )).toBe(true);
      });

      it('initializes empty existing accounts',async()=>{
        const owner='baseline-empty';
        await existingAccount(owner);

        expect(await sync(owner)).toEqual([]);

        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(
          row=>row.notified_at===null
        )).toBe(true);
      });

      it('handles concurrent baseline synchronization',async()=>{
        const owner='baseline-concurrent';
        await existingAccount(owner);
        await addFlight(owner,owner+'-1',720);

        await Promise.all([
          sync(owner),sync(owner),sync(owner)
        ]);

        const rows=await readAchievementUnlocks(db,owner);

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(
          row=>row.notified_at!==null
        )).toBe(true);

        const keys=rows.map(row=>
          JSON.stringify([row.achievement_id,row.level])
        );

        expect(new Set(keys).size).toBe(keys.length);
      });

    });

    describe('notification persistence across sessions',()=>{

      it('keeps medals pending when earned in the background',async()=>{
        const owner='notification-background';
        await addUser(owner);
        await addFlight(owner,owner+'-1',720);

        await syncAffectedAchievements(
          achievementEnv(),[owner],now.getTime()
        );

        const rows=await readAchievementUnlocks(db,owner);

        expect(rows.length).toBeGreaterThan(0);
        expect(rows.every(row=>row.notified_at===null))
          .toBe(true);

        expect(await sync(owner)).toEqual(rows);
      });

      it('persists acknowledgement across subsequent reads',async()=>{
        const owner='notification-device';
        await addUser(owner);
        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);
        expect(rows.length).toBeGreaterThan(0);

        const acknowledgedAt=now.getTime()+1000;

        await acknowledgeAchievementNotifications(
          db,owner,rows,acknowledgedAt
        );

        const after=await sync(owner);

        expect(after).toEqual(rows.map(row=>({
          ...row,notified_at:acknowledgedAt
        })));
      });

      it('does not change timestamps on repeated acknowledgement',async()=>{
        const owner='notification-repeat';
        await addUser(owner);
        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);
        expect(rows.length).toBeGreaterThan(0);

        await acknowledgeAchievementNotifications(
          db,owner,rows,now.getTime()+1000
        );

        const first=await readAchievementUnlocks(db,owner);

        await acknowledgeAchievementNotifications(
          db,owner,[...rows,...rows],now.getTime()+2000
        );

        expect(await readAchievementUnlocks(db,owner))
          .toEqual(first);
      });

      it('isolates notification acknowledgement by account',async()=>{
        const ownerA='notification-private-a';
        const ownerB='notification-private-b';

        await addUser(ownerA);
        await addUser(ownerB);

        await addFlight(ownerA,ownerA+'-1',720);
        await addFlight(ownerB,ownerB+'-1',720);

        const a=await sync(ownerA);
        const b=await sync(ownerB);

        expect(a.length).toBeGreaterThan(0);
        expect(b.length).toBeGreaterThan(0);

        await acknowledgeAchievementNotifications(
          db,ownerA,a,now.getTime()+1000
        );

        expect(await readAchievementUnlocks(db,ownerB))
          .toEqual(b);

        expect((await readAchievementUnlocks(db,ownerA))
          .every(row=>row.notified_at!==null)).toBe(true);
      });

      it('silently acknowledges legacy medals',async()=>{
        const owner='notification-legacy';

        await addUser(owner);

        await db.prepare(
          'INSERT INTO achievement_legacy_accounts (user_id) VALUES (?)'
        ).bind(owner).run();

        await addFlight(owner,owner+'-1');

        const rows=await sync(owner);

        const legacy=rows.find(
          row=>row.achievement_id==='Personal Best'
        );

        expect(legacy).toMatchObject({
          level:1,
          source:'legacy',
          notified_at:now.getTime(),
        });
      });

      it('handles concurrent acknowledgements without losing medals',async()=>{
        const owner='notification-concurrent';

        await addUser(owner);
        await addFlight(owner,owner+'-1',720);

        const rows=await sync(owner);
        expect(rows.length).toBeGreaterThan(0);

        const times=[
          now.getTime()+1000,
          now.getTime()+2000
        ];

        await Promise.all(times.map(time=>
          acknowledgeAchievementNotifications(
            db,owner,rows,time
          )
        ));

        const after=await readAchievementUnlocks(db,owner);

        expect(after).toHaveLength(rows.length);

        for(const row of after){
          expect(times).toContain(row.notified_at);
        }

        expect(after.map(row=>({
          ...row,notified_at:null
        }))).toEqual(rows);
      });
    });


    it('records every earned level',async()=>{
      await addUser('earned');
      await addFlight('earned','earned-1',720);

      const rows = await sync('earned');

      const levels = rows
        .filter(r=>r.achievement_id==='Walking Might Be Faster')
        .map(r=>r.level);

      expect(levels).toEqual([1,2,3,4,5]);
    });

    it('keeps medals after deleting flights',async()=>{
      await addUser('deleted');
      await addFlight('deleted','deleted-1',720);

      const before = await sync('deleted');
      expect(before.length).toBeGreaterThan(0);

      await db.prepare(
        'DELETE FROM flights WHERE owner_id=?'
      ).bind('deleted').run();

      expect(await sync('deleted')).toEqual(before);
    });

    it('keeps medals after correcting delay values',async()=>{
      await addUser('corrected');
      await addFlight('corrected','corrected-1',720);

      const before = await sync('corrected');
      expect(before.length).toBeGreaterThan(0);

      await db.prepare(
        'UPDATE flights SET departure_delay=0 WHERE owner_id=?'
      ).bind('corrected').run();

      const after = await sync('corrected');

      for(const medal of before)
        expect(after).toContainEqual(medal);
    });

    it('does not duplicate medals on repeated synchronization',async()=>{
      await addUser('repeat');
      await addFlight('repeat','repeat-1',720);

      const first = await sync('repeat');
      expect(first.length).toBeGreaterThan(0);
      expect(await sync('repeat')).toEqual(first);
      expect(await sync('repeat')).toEqual(first);
    });

    it('isolates accounts',async()=>{
      await addUser('private-a');
      await addUser('private-b');

      await addFlight('private-a','private-1',720);

      expect((await sync('private-a')).length)
        .toBeGreaterThan(0);

      expect(await sync('private-b')).toEqual([]);
      expect(await readAchievementUnlocks(db,'private-b'))
        .toEqual([]);
    });

    it('excludes fictional development flights',async()=>{
      await addUser('fictional');

      await addFlight(
        'fictional','fictional-1',1440,'test-fixture'
      );

      expect(await sync('fictional')).toEqual([]);
    });

    it('requires new accounts to meet the new threshold',async()=>{
      await addUser('new-account');
      await addFlight('new-account','new-1');

      expect((await sync('new-account')).some(
        r=>r.achievement_id==='Personal Best'
      )).toBe(false);

      for(let i=2;i<=5;i++)
        await addFlight('new-account','new-'+i);

      expect(await sync('new-account')).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            achievement_id:'Personal Best',
            level:1,
            source:'earned',
          })
        ])
      );
    });

    it('silently preserves eligible legacy bronze medals',async()=>{
      await addUser('legacy');

      await db.prepare(
        'INSERT INTO achievement_legacy_accounts (user_id) VALUES (?)'
      ).bind('legacy').run();

      await addFlight('legacy','legacy-1');

      const rows = await sync('legacy');

      expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({
          achievement_id:'Personal Best',
          level:1,
          source:'legacy',
        })
      ]));

      const account = await db.prepare(
        'SELECT migrated_at FROM achievement_legacy_accounts WHERE user_id=?'
      ).bind('legacy').first();

      expect(account?.migrated_at).toBe(now.getTime());
      expect(await sync('legacy')).toEqual(rows);
    });

    it('handles concurrent synchronization without duplicate medals',async()=>{
      await addUser('concurrent');
      await addFlight('concurrent','concurrent-1',720);

      await Promise.all([
        sync('concurrent'),
        sync('concurrent'),
        sync('concurrent'),
      ]);

      const rows = await readAchievementUnlocks(
        db,'concurrent'
      );

      expect(rows.length).toBeGreaterThan(0);

      const keys = rows.map(
        r=>JSON.stringify([r.achievement_id,r.level])
      );

      expect(new Set(keys).size).toBe(keys.length);
    });

    function achievementEnv():Env {
      return {
        DB:db,
        ASSETS:{
          fetch:async()=>Response.json(airports),
        } as unknown as Fetcher,
      } as Env;
    }

    it('automatically synchronizes earned medals',async()=>{
      await addUser('auto-earned');
      await addFlight('auto-earned','auto-earned-1',720);

      expect(await readAchievementUnlocks(db,'auto-earned'))
        .toEqual([]);

      await syncAffectedAchievements(
        achievementEnv(),['auto-earned'],now.getTime()
      );

      const rows=await readAchievementUnlocks(db,'auto-earned');

      expect(rows.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      ).map(r=>r.level)).toEqual([1,2,3,4,5]);
    });

    it('synchronizes multiple affected owners independently',async()=>{
      await addUser('auto-owner-a');
      await addUser('auto-owner-b');

      await addFlight('auto-owner-a','auto-a-1',720);
      await addFlight('auto-owner-b','auto-b-1',300);

      await syncAffectedAchievements(
        achievementEnv(),
        ['auto-owner-a','auto-owner-b'],
        now.getTime()
      );

      const a=await readAchievementUnlocks(db,'auto-owner-a');
      const b=await readAchievementUnlocks(db,'auto-owner-b');

      expect(a.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      ).map(r=>r.level)).toEqual([1,2,3,4,5]);

      expect(b.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      ).map(r=>r.level)).toEqual([1]);
    });

    it('does not synchronize unaffected accounts',async()=>{
      await addUser('auto-affected');
      await addUser('auto-unaffected');

      await addFlight('auto-affected','affected-1',720);
      await addFlight('auto-unaffected','unaffected-1',720);

      await syncAffectedAchievements(
        achievementEnv(),['auto-affected'],now.getTime()
      );

      expect(
        await readAchievementUnlocks(db,'auto-affected')
      ).not.toEqual([]);

      expect(
        await readAchievementUnlocks(db,'auto-unaffected')
      ).toEqual([]);
    });

    it('deduplicates affected owners and repeated synchronization',async()=>{
      await addUser('auto-repeat');
      await addFlight('auto-repeat','auto-repeat-1',720);

      const env=achievementEnv();

      await syncAffectedAchievements(
        env,['auto-repeat','auto-repeat'],now.getTime()
      );

      const first=await readAchievementUnlocks(db,'auto-repeat');
      expect(first.length).toBeGreaterThan(0);

      await syncAffectedAchievements(
        env,['auto-repeat','auto-repeat'],now.getTime()
      );

      expect(await readAchievementUnlocks(db,'auto-repeat'))
        .toEqual(first);

      const keys=first.map(
        r=>JSON.stringify([r.achievement_id,r.level])
      );

      expect(new Set(keys).size).toBe(keys.length);
    });

    it('awards permanent medals from saved historical snapshots',async()=>{
      await addUser('auto-historical');
      await addFlight('auto-historical','auto-history-1');

      await db.prepare(`
        UPDATE flights SET
          operational='unknown',
          departure_delay=NULL,
          arrival_delay=NULL,
          airline='',
          origin='',
          destination=''
        WHERE id=?
      `).bind('auto-history-1').run();

      await db.prepare(
        'INSERT INTO historical_provider_snapshots VALUES (?,?,?,?)'
      ).bind(
        'auto-history-1',
        JSON.stringify({
          operational:'landed',
          departure_delay:1440,
          arrival_delay:0,
          airline:'EVA',
          origin:'TPE',
          destination:'IAH',
        }),
        now.getTime(),
        now.getTime()+86400000
      ).run();

      await syncAffectedAchievements(
        achievementEnv(),['auto-historical'],now.getTime()
      );

      const earned = await readAchievementUnlocks(
        db,'auto-historical'
      );

      const walking = earned.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      );

      expect(walking.map(r=>r.level)).toEqual([1,2,3,4,5]);
      expect(walking.every(r=>r.notified_at===null)).toBe(true);

      // Repeated synchronization must not duplicate medals.
      expect(await sync('auto-historical')).toEqual(earned);

      // Historical flights must not award medals to another account.
      await addUser('historical-isolated');
      expect(await sync('historical-isolated')).toEqual([]);

      // Deleting the flight must not remove earned medals.
      await db.prepare(
        'DELETE FROM flights WHERE id=?'
      ).bind('auto-history-1').run();

      expect(await sync('auto-historical')).toEqual(earned);
    });


    it('respects historical departure delay overrides',async()=>{
      await addUser('historical-override');
      await addFlight('historical-override','historical-override-1');

      await db.prepare(
        'INSERT INTO historical_provider_snapshots VALUES (?,?,?,?)'
      ).bind(
        'historical-override-1',
        JSON.stringify({
          operational:'landed',
          departure_delay:1440,
          arrival_delay:0,
          airline:'EVA',
          origin:'TPE',
          destination:'IAH',
        }),
        now.getTime(),
        now.getTime()+86400000
      ).run();

      await db.prepare(`
        INSERT INTO flight_field_overrides
          (flight_id,field,kind,value_json)
        VALUES (?,?,?,?)
        ON CONFLICT(flight_id,field)
        DO UPDATE SET kind=excluded.kind,
                      value_json=excluded.value_json
      `).bind(
        'historical-override-1',
        'departure_delay','manual','0'
      ).run();

      const earned=await sync('historical-override');

      expect(earned.some(
        r=>r.achievement_id==='Walking Might Be Faster'
      )).toBe(false);
    });

    it('silently awards historical baseline medals',async()=>{
      await addUser('historical-baseline');
      await addFlight('historical-baseline','historical-baseline-1');

      await db.prepare(
        'INSERT INTO historical_provider_snapshots VALUES (?,?,?,?)'
      ).bind(
        'historical-baseline-1',
        JSON.stringify({
          operational:'landed',
          departure_delay:1440,
          arrival_delay:0,
          airline:'EVA',
          origin:'TPE',
          destination:'IAH',
        }),
        now.getTime(),
        now.getTime()+86400000
      ).run();

      await db.prepare(`
        INSERT INTO achievement_legacy_accounts
          (user_id,migrated_at)
        VALUES (?,NULL)
      `).bind('historical-baseline').run();

      const earned=await sync('historical-baseline');

      expect(earned.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      ).map(r=>r.level)).toEqual([1,2,3,4,5]);

      expect(earned.every(
        r=>r.notified_at!==null
      )).toBe(true);

      expect(await sync('historical-baseline')).toEqual(earned);
    });

    it('recovers when the airport dataset becomes available again',async()=>{
      await addUser('auto-recovery');
      await addFlight('auto-recovery','auto-recovery-1',720);

      const unavailable={
        ...achievementEnv(),
        ASSETS:{
          fetch:async()=>new Response('',{status:503}),
        } as unknown as Fetcher,
      } as Env;

      await expect(syncAffectedAchievements(
        unavailable,['auto-recovery'],now.getTime()
      )).resolves.toBeUndefined();

      expect(
        await readAchievementUnlocks(db,'auto-recovery')
      ).toEqual([]);

      await syncAffectedAchievements(
        achievementEnv(),['auto-recovery'],now.getTime()
      );

      expect(
        await readAchievementUnlocks(db,'auto-recovery')
      ).not.toEqual([]);
    });

    async function addRetained(
      owner:string,
      minutes=720,
      provenance=true,
      seed:string|null=null
    ){
      await addUser(owner);

      const id=owner+'-1';

      await addFlight(owner,id,0,seed);

      await db.prepare(
        'UPDATE flights SET departure_delay=NULL WHERE id=?'
      ).bind(id).run();

      await db.prepare(`
        INSERT INTO flightaware_departure_estimates
          (flight_id,minutes,estimated)
        VALUES (?,?,1)
      `).bind(id,minutes).run();

      if(provenance){
        await db.prepare(`
          INSERT INTO flight_provenance
            (flight_id,source,recorded_at)
          VALUES (?,'flightaware',?)
        `).bind(id,now.getTime()).run();
      }

      return id;
    }

    function retainedEnv(shared:boolean,history:boolean):Env{
      return {
        ...achievementEnv(),
        FLIGHTAWARE_SHARED_APPROVED:String(shared),
        FLIGHTAWARE_HISTORY_APPROVED:String(history),
      } as Env;
    }

    async function walkingLevels(owner:string){
      const rows=await readAchievementUnlocks(db,owner);

      return rows.filter(
        r=>r.achievement_id==='Walking Might Be Faster'
      ).map(r=>r.level);
    }

    it('awards approved retained departure estimates',async()=>{
      const owner='retained-approved';

      await addRetained(owner);

      const flights=await readAchievementFlights(
        db,owner,true,now.getTime()
      );

      expect(flights).toHaveLength(1);
      expect(flights[0].departure_delay).toBe(720);

      await syncAffectedAchievements(
        retainedEnv(true,true),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([1,2,3,4,5]);
    });

    it('ignores retained estimates without shared approval',async()=>{
      const owner='retained-no-shared';

      await addRetained(owner);

      await syncAffectedAchievements(
        retainedEnv(false,true),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([]);
    });

    it('ignores retained estimates without history approval',async()=>{
      const owner='retained-no-history';

      await addRetained(owner);

      await syncAffectedAchievements(
        retainedEnv(true,false),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([]);
    });

    it('requires FlightAware provenance for retained estimates',async()=>{
      const owner='retained-no-provenance';

      await addRetained(owner,720,false);

      const flights=await readAchievementFlights(
        db,owner,true,now.getTime()
      );

      expect(flights).toHaveLength(1);
      expect(flights[0].departure_delay).toBe(0);

      await syncAffectedAchievements(
        retainedEnv(true,true),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([]);
    });

    it('prioritizes manual delay corrections over retained estimates',async()=>{
      const owner='retained-manual';

      const id=await addRetained(owner);

      await db.prepare(`
        INSERT INTO flight_field_overrides
          (flight_id,field,kind,value_json)
        VALUES (?,'departure_delay','manual','52')
      `).bind(id).run();

      const flights=await readAchievementFlights(
        db,owner,true,now.getTime()
      );

      expect(flights).toHaveLength(1);
      expect(flights[0].departure_delay).toBe(52);

      await syncAffectedAchievements(
        retainedEnv(true,true),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([]);
    });

    it('does not restore explicitly cleared departure delays',async()=>{
      const owner='retained-cleared';

      const id=await addRetained(owner);

      await db.prepare(`
        INSERT INTO flight_field_overrides
          (flight_id,field,kind,value_json)
        VALUES (?,'departure_delay','cleared','null')
      `).bind(id).run();

      const flights=await readAchievementFlights(
        db,owner,true,now.getTime()
      );

      expect(flights).toHaveLength(1);
      expect(flights[0].departure_delay).toBeNull();

      await syncAffectedAchievements(
        retainedEnv(true,true),[owner],now.getTime()
      );

      expect(await walkingLevels(owner)).toEqual([]);
    });

    it('matches estimated on-time diary completion rules',async()=>{
      const owner='retained-estimated-ontime';

      await addUser(owner);

      for(let i=1;i<=5;i++){
        const id=owner+'-'+i;

        await addFlight(owner,id);

        await db.prepare(
          'UPDATE flights SET departure_delay=NULL WHERE id=?'
        ).bind(id).run();
      }

      const flights=await readAchievementFlights(
        db,owner,false,now.getTime()
      );

      expect(flights).toHaveLength(5);

      for(const flight of flights){
        expect(flight.departure_delay).toBe(0);
        expect(flight.departure_source).toBe('estimated');
      }

      const rows=await sync(owner);

      expect(rows).toEqual(expect.arrayContaining([
        expect.objectContaining({
          achievement_id:'Personal Best',
          level:1,
          source:'earned',
        }),
      ]));
    });

    it('excludes fictional flights even with approved retained estimates',async()=>{
      const owner='retained-fictional';

      await addRetained(
        owner,720,true,'fictional-test'
      );

      expect(await readAchievementFlights(
        db,owner,true,now.getTime()
      )).toEqual([]);

      await syncAffectedAchievements(
        retainedEnv(true,true),[owner],now.getTime()
      );

      expect(
        await readAchievementUnlocks(db,owner)
      ).toEqual([]);
    });
  }
);
