import type {Env, User} from './auth';
import {json} from './auth';
import {sharedAllowed} from './tracking';
import {overrideTableExists} from './field-overrides';
import {completedDeparture,diaryDeparture,historicalCompletion,type TimingInput,type DepartureSource} from '../src/smart-flight';
import {estimateTableExists} from './retained-delay';
import {stats,type Flight} from '../src/model';
import {achievementDefinitions} from '../src/achievement-levels';

type Profile = {user_id: string; display_name: string; avatar: string; leaderboard: number; share_history: number};
type Entry = {owner_id: string; number: string; date: string; airline: string; origin: string; destination: string; operational: string; departure_delay: number | null};
type DelayRow = {operational:string;historical_record?:number;operational_override?:number;departure_delay:number|null; departure_source?:DepartureSource|null; delay_snapshot?:string|null; departure_override?:number; actual_cleared?:number; arrival_cleared?:number; retained_estimate?:number|null; retained_is_estimated?:number|null};
type LeaderboardFlight = {owner_id:string;id:string;date:string;airline:string;origin:string} & DelayRow;
function resolveShared<T extends DelayRow>(row:T){
 const {delay_snapshot,departure_override,actual_cleared,arrival_cleared,retained_estimate,retained_is_estimated,historical_record,operational_override,...publicRow}=row;
 let snapshot:TimingInput|null=null;
 try{snapshot=delay_snapshot?JSON.parse(delay_snapshot):null}catch{/* No usable snapshot. */}
 const resolved=diaryDeparture(row.departure_delay,snapshot,!!departure_override,row.departure_source??undefined,retained_estimate,!!actual_cleared,retained_is_estimated!==0,!!arrival_cleared);
 const presumed=!!historical_record&&historicalCompletion(snapshot,row.operational,Date.now(),!!operational_override,!!arrival_cleared);
 const effectiveDelay=completedDeparture(
   resolved,presumed?'landed':row.operational,!!departure_override
 );
 const actual=arrival_cleared?null:snapshot?.actual_arrival,scheduled=snapshot?.scheduled_arrival;
 const early=actual&&scheduled?Math.round((Date.parse(scheduled)-Date.parse(actual))/60000):0;
 return {...publicRow,operational:presumed?'landed':row.operational,completion_estimated:presumed,departure_delay:effectiveDelay.minutes,departure_source:effectiveDelay.source??null,arrival_confirmed:!!actual,early_arrival_minutes:Number.isFinite(early)?Math.max(0,early):0};
}
function effectiveOverride(field:string){return `o.field='${field}' AND NOT (o.kind='legacy' AND (json_extract(o.value_json,'(env:Env,hasOverrides:boolean){
 const liveJoin=sharedAllowed(env)?"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND live.owner_id=f.owner_id AND live.provider='flightaware' AND live.snapshot_expires_at>unixepoch()*1000":"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND 1=0";
 const retained=sharedAllowed(env)&&await estimateTableExists(env.DB);
 const retainedJoin=retained?'LEFT JOIN flightaware_departure_estimates de ON de.flight_id=f.id':'';
 const has=(field:string)=>hasOverrides?`EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverride(field)})`:'0';
 const cleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_departure' AND o.kind='cleared')":'0';
 const arrivalCleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_arrival' AND o.kind='cleared')":'0';
 const fields=`(h.flight_id IS NOT NULL) AS historical_record,${has('operational')} AS operational_override,COALESCE(h.payload,live.snapshot) AS delay_snapshot,${has('departure_delay')} AS departure_override,${cleared} AS actual_cleared,${arrivalCleared} AS arrival_cleared,${retained?'de.minutes':'NULL'} AS retained_estimate,${retained?'de.estimated':'NULL'} AS retained_is_estimated`;
 return {join:liveJoin+' '+retainedJoin,fields};
}

export function isLocalDevelopmentRequest(request: Request, env: Env) {
  const url = new URL(request.url);
  return url.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(url.hostname)
    && !['flightaware', 'aerodatabox'].includes(env.FLIGHT_PROVIDER ?? 'mock')
    && env.FLIGHTAWARE_ENABLED !== 'true'
    && env.AERODATABOX_ENABLED !== 'true';
}

export function validAvatar(value:string){
 if(value.length<=16)return !/[<>\n\r]/.test(value);
 if(value.length>90000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(22));return bytes.length<=65536&&bytes.startsWith('\x89PNG\r\n\x1a\n')&&bytes.slice(12,16)==='IHDR'&&bytes.slice(16,24)==='\x00\x00\x00\x80\x00\x00\x00\x80'}catch{return false}
}

export async function social(request: Request, env: Env, user: User): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/profile' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT user_id,display_name,avatar,leaderboard,share_history FROM user_profiles WHERE user_id=?')
      .bind(user.id).first<Profile>();
    const pending = await env.DB.prepare('SELECT user_id FROM privacy_review_pending WHERE user_id=?').bind(user.id).first();
    return json({
      ...row ?? {display_name: user.name, avatar: '', leaderboard: 0, share_history: 0},
      requires_confirmation: !!pending,
    });
  }

  if (path === '/api/profile' && request.method === 'PATCH') {
    const body = await request.json() as Record<string, unknown>;
    const display = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() : '';
    if (!display || display.length > 40 || !validAvatar(avatar) || /[<>\n\r]/.test(display)
      || typeof body.leaderboard !== 'boolean' || typeof body.share_history !== 'boolean') {
      return json({error: 'Enter a display name and valid privacy settings.'}, 400);
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO user_profiles (user_id,display_name,avatar,leaderboard,share_history,share_map,share_achievements,share_wrapped) VALUES (?,?,?,?,?,0,0,0) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,avatar=excluded.avatar,leaderboard=excluded.leaderboard,share_history=excluded.share_history,share_map=0,share_achievements=0,share_wrapped=0')
        .bind(user.id, display, avatar, body.leaderboard ? 1 : 0, body.share_history ? 1 : 0),
      env.DB.prepare('DELETE FROM privacy_review_pending WHERE user_id=?').bind(user.id),
    ]);
    return json({ok: true});
  }

  if (path === '/api/leaderboard' && request.method === 'GET') {
    const category = url.searchParams.get('category') || 'waiting';
    const year = url.searchParams.get('year') || 'all';
    const month = url.searchParams.get('month');
    if (!['waiting', 'delayed', 'rate'].includes(category) || (year !== 'all' && !/^\d{4}$/.test(year)) || (month!==null&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||(year!=='all'&&month.slice(0,4)!==year)))) {
      return json({error: 'Invalid leaderboard filter.'}, 400);
    }
    const profiles = await env.DB.prepare("SELECT p.user_id,p.display_name,p.avatar,p.leaderboard,p.share_history FROM user_profiles p JOIN users u ON u.id=p.user_id WHERE p.leaderboard=1 AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .all<Profile>();
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const rows = await env.DB.prepare(`SELECT f.owner_id,f.id,f.date,${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields} FROM flights f JOIN user_profiles p ON p.user_id=f.owner_id LEFT JOIN flight_provenance fp ON fp.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE p.leaderboard=1 AND f.development_seed IS NULL AND f.date<=date('now') AND (${effective('operational')} IN ('landed','cancelled') OR h.flight_id IS NOT NULL) AND (fp.source IS NULL OR (fp.source='flightaware' AND ?=1))`)
      .bind(sharedAllowed(env) ? 1 : 0).all<LeaderboardFlight>();
    const definitions = new Map(
      achievementDefinitions
        .map(item=>[item.id,item])
    );

    type SharedAward = {
      id:string;
      icon:string;
      name:string;
      level:number;
    };

    const recentAwards = new Map<string,SharedAward[]>();

    const unlockTable = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='achievement_unlocks'"
    ).first();

    if (unlockTable) {
      const medals = await env.DB.prepare(`
        SELECT m.user_id,m.achievement_id,
               MAX(m.level) AS level,
               MAX(m.unlocked_at) AS recent_at
        FROM achievement_unlocks m
        JOIN user_profiles p ON p.user_id=m.user_id
        JOIN users u ON u.id=m.user_id
        WHERE p.leaderboard=1
          AND u.revoked=0
          AND u.role IN ('admin','owner','viewer')
        GROUP BY m.user_id,m.achievement_id
        ORDER BY recent_at DESC,level DESC,m.achievement_id ASC
      `).all<{
        user_id:string;
        achievement_id:string;
        level:number;
        recent_at:number;
      }>();

      for (const medal of medals.results) {
        const definition = definitions.get(medal.achievement_id);
        if (!definition || !Number.isInteger(medal.level) ||
            medal.level<1 || medal.level>5) continue;

        const list = recentAwards.get(medal.user_id) ?? [];
        if (list.length>=6) continue;

        list.push({
          id:definition.id,
          name:definition.name,
          icon:definition.icon,
          level:medal.level,
        });

        recentAwards.set(medal.user_id,list);
      }
    }

    const entries = profiles.results.map(profile => {
      const all:Flight[]=rows.results.filter(flight=>flight.owner_id===profile.user_id).map(resolveShared)
        .filter(flight=>['landed','cancelled'].includes(flight.operational))
        .map(flight=>({id:flight.id,date:flight.date,number:'',airline:flight.airline??'',origin:flight.origin??'',destination:'',operational:flight.operational,departure_delay:flight.departure_delay,arrival_delay:null,notes:''}));
      const period=all.filter(flight=>(year==='all'||flight.date.slice(0,4)===year)&&(!month||flight.date.slice(0,7)===month));
      const summary=stats(period);
      const awards=recentAwards.get(profile.user_id)??[];
      return {
        id:profile.user_id,name:profile.display_name||'Traveler',avatar:profile.avatar,
        completed:summary.done,waiting:summary.total,delayed:summary.delayed,
        onTime:summary.onTime,rate:summary.rate,average:summary.average,longest:summary.longest,cancelled:summary.cancelled,
        awards,value:category==='waiting'?summary.total:category==='rate'?summary.rate:summary.delayed,
      };
    }).sort((a, b) => (b.value??-1) - (a.value??-1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    let rank = 0;
    let previous: number | null | undefined;
    return json({
      category,
      year,
      month,
      entries: entries.map((entry, index) => {
        if(entry.value===null)return {...entry,rank:0};
        if (entry.value !== previous) rank = index + 1;
        previous = entry.value;
        return {...entry, rank};
      }),
    });
  }

  const adminMatch=path.match(/^\/api\/admin\/members\/([0-9a-f-]+)\/history$/);
  if(adminMatch&&user.role!=='admin')return json({error:'Administrator access required.'},403);
  const match = adminMatch??path.match(/^\/api\/friends\/([0-9a-f-]+)\/history$/);
  if (match && request.method === 'GET') {
    const id = match[1];
    const year = url.searchParams.get('year') || 'all';
    if (year !== 'all' && !/^\d{4}$/.test(year)) return json({error: 'Invalid history year.'}, 400);
    const row = await env.DB.prepare("SELECT u.id AS user_id,COALESCE(p.display_name,u.name) AS display_name,COALESCE(p.avatar,'') AS avatar,COALESCE(p.leaderboard,0) AS leaderboard,COALESCE(p.share_history,0) AS share_history FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .bind(id).first<Profile>();
    const ownHistory = id === user.id;
    if (!row || (!ownHistory && user.role!=='admin')) return json({error: 'This information is private.'}, 404);
    const canPreviewDevelopment = !adminMatch && ownHistory && isLocalDevelopmentRequest(request, env);
    const hasDevelopmentFlights = canPreviewDevelopment
      ? !!(await env.DB.prepare("SELECT 1 FROM flights WHERE owner_id=? AND development_seed IS NOT NULL AND operational='landed' AND date<=date('now') LIMIT 1").bind(id).first())
      : false;
    const developmentPreview = hasDevelopmentFlights && url.searchParams.get('preview') === 'development';
    const developmentColumn = developmentPreview ? ',f.development_seed' : '';
    const developmentFilter = developmentPreview ? '' : 'AND f.development_seed IS NULL';
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const flights = await env.DB.prepare(`SELECT f.id,f.number,f.date,
    CASE WHEN h.flight_id IS NOT NULL
      THEN 'aerodatabox' ELSE p.source END AS provenance,
    CASE WHEN h.flight_id IS NOT NULL
      AND json_extract(h.payload,'$.departure_delay') IS NOT NULL
      ${hasOverrides ? "AND NOT EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='departure_delay')" : ""}
      THEN 'approximate_historical' ELSE NULL END AS departure_source,
    ${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('destination')} AS destination,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields}${developmentColumn} FROM flights f LEFT JOIN flight_provenance p ON p.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE f.owner_id=? ${developmentFilter} AND f.date<=date('now') AND (${effective('operational')}='landed' OR h.flight_id IS NOT NULL) AND (p.source IS NULL OR (p.source='flightaware' AND ?=1)) AND (?='all' OR substr(f.date,1,4)=?) ORDER BY f.date DESC,f.id DESC`)
      .bind(id, sharedAllowed(env) ? 1 : 0, year, year).all<Omit<Entry, 'owner_id'> & DelayRow & {development_seed?: string | null}>();
    return json({
      name: row.display_name,
      year,
      development_preview: developmentPreview,
      can_preview_development: hasDevelopmentFlights,
      flights: flights.results.map(resolveShared).filter(flight=>flight.operational==='landed'),
    });
  }

  return null;
}
) IS NULL OR json_extract(o.value_json,'(env:Env,hasOverrides:boolean){
 const liveJoin=sharedAllowed(env)?"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND live.owner_id=f.owner_id AND live.provider='flightaware' AND live.snapshot_expires_at>unixepoch()*1000":"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND 1=0";
 const retained=sharedAllowed(env)&&await estimateTableExists(env.DB);
 const retainedJoin=retained?'LEFT JOIN flightaware_departure_estimates de ON de.flight_id=f.id':'';
 const has=(field:string)=>hasOverrides?`EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverride(field)})`:'0';
 const cleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_departure' AND o.kind='cleared')":'0';
 const arrivalCleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_arrival' AND o.kind='cleared')":'0';
 const fields=`(h.flight_id IS NOT NULL) AS historical_record,${has('operational')} AS operational_override,COALESCE(h.payload,live.snapshot) AS delay_snapshot,${has('departure_delay')} AS departure_override,${cleared} AS actual_cleared,${arrivalCleared} AS arrival_cleared,${retained?'de.minutes':'NULL'} AS retained_estimate,${retained?'de.estimated':'NULL'} AS retained_is_estimated`;
 return {join:liveJoin+' '+retainedJoin,fields};
}

export function isLocalDevelopmentRequest(request: Request, env: Env) {
  const url = new URL(request.url);
  return url.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(url.hostname)
    && !['flightaware', 'aerodatabox'].includes(env.FLIGHT_PROVIDER ?? 'mock')
    && env.FLIGHTAWARE_ENABLED !== 'true'
    && env.AERODATABOX_ENABLED !== 'true';
}

export function validAvatar(value:string){
 if(value.length<=16)return !/[<>\n\r]/.test(value);
 if(value.length>90000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(22));return bytes.length<=65536&&bytes.startsWith('\x89PNG\r\n\x1a\n')&&bytes.slice(12,16)==='IHDR'&&bytes.slice(16,24)==='\x00\x00\x00\x80\x00\x00\x00\x80'}catch{return false}
}

export async function social(request: Request, env: Env, user: User): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/profile' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT user_id,display_name,avatar,leaderboard,share_history FROM user_profiles WHERE user_id=?')
      .bind(user.id).first<Profile>();
    const pending = await env.DB.prepare('SELECT user_id FROM privacy_review_pending WHERE user_id=?').bind(user.id).first();
    return json({
      ...row ?? {display_name: user.name, avatar: '', leaderboard: 0, share_history: 0},
      requires_confirmation: !!pending,
    });
  }

  if (path === '/api/profile' && request.method === 'PATCH') {
    const body = await request.json() as Record<string, unknown>;
    const display = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() : '';
    if (!display || display.length > 40 || !validAvatar(avatar) || /[<>\n\r]/.test(display)
      || typeof body.leaderboard !== 'boolean' || typeof body.share_history !== 'boolean') {
      return json({error: 'Enter a display name and valid privacy settings.'}, 400);
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO user_profiles (user_id,display_name,avatar,leaderboard,share_history,share_map,share_achievements,share_wrapped) VALUES (?,?,?,?,?,0,0,0) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,avatar=excluded.avatar,leaderboard=excluded.leaderboard,share_history=excluded.share_history,share_map=0,share_achievements=0,share_wrapped=0')
        .bind(user.id, display, avatar, body.leaderboard ? 1 : 0, body.share_history ? 1 : 0),
      env.DB.prepare('DELETE FROM privacy_review_pending WHERE user_id=?').bind(user.id),
    ]);
    return json({ok: true});
  }

  if (path === '/api/leaderboard' && request.method === 'GET') {
    const category = url.searchParams.get('category') || 'waiting';
    const year = url.searchParams.get('year') || 'all';
    const month = url.searchParams.get('month');
    if (!['waiting', 'delayed', 'rate'].includes(category) || (year !== 'all' && !/^\d{4}$/.test(year)) || (month!==null&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||(year!=='all'&&month.slice(0,4)!==year)))) {
      return json({error: 'Invalid leaderboard filter.'}, 400);
    }
    const profiles = await env.DB.prepare("SELECT p.user_id,p.display_name,p.avatar,p.leaderboard,p.share_history FROM user_profiles p JOIN users u ON u.id=p.user_id WHERE p.leaderboard=1 AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .all<Profile>();
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const rows = await env.DB.prepare(`SELECT f.owner_id,f.id,f.date,${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields} FROM flights f JOIN user_profiles p ON p.user_id=f.owner_id LEFT JOIN flight_provenance fp ON fp.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE p.leaderboard=1 AND f.development_seed IS NULL AND f.date<=date('now') AND (${effective('operational')} IN ('landed','cancelled') OR h.flight_id IS NOT NULL) AND (fp.source IS NULL OR (fp.source='flightaware' AND ?=1))`)
      .bind(sharedAllowed(env) ? 1 : 0).all<LeaderboardFlight>();
    const definitions = new Map(
      achievementDefinitions
        .map(item=>[item.id,item])
    );

    type SharedAward = {
      id:string;
      icon:string;
      name:string;
      level:number;
    };

    const recentAwards = new Map<string,SharedAward[]>();

    const unlockTable = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='achievement_unlocks'"
    ).first();

    if (unlockTable) {
      const medals = await env.DB.prepare(`
        SELECT m.user_id,m.achievement_id,
               MAX(m.level) AS level,
               MAX(m.unlocked_at) AS recent_at
        FROM achievement_unlocks m
        JOIN user_profiles p ON p.user_id=m.user_id
        JOIN users u ON u.id=m.user_id
        WHERE p.leaderboard=1
          AND u.revoked=0
          AND u.role IN ('admin','owner','viewer')
        GROUP BY m.user_id,m.achievement_id
        ORDER BY recent_at DESC,level DESC,m.achievement_id ASC
      `).all<{
        user_id:string;
        achievement_id:string;
        level:number;
        recent_at:number;
      }>();

      for (const medal of medals.results) {
        const definition = definitions.get(medal.achievement_id);
        if (!definition || !Number.isInteger(medal.level) ||
            medal.level<1 || medal.level>5) continue;

        const list = recentAwards.get(medal.user_id) ?? [];
        if (list.length>=6) continue;

        list.push({
          id:definition.id,
          name:definition.name,
          icon:definition.icon,
          level:medal.level,
        });

        recentAwards.set(medal.user_id,list);
      }
    }

    const entries = profiles.results.map(profile => {
      const all:Flight[]=rows.results.filter(flight=>flight.owner_id===profile.user_id).map(resolveShared)
        .filter(flight=>['landed','cancelled'].includes(flight.operational))
        .map(flight=>({id:flight.id,date:flight.date,number:'',airline:flight.airline??'',origin:flight.origin??'',destination:'',operational:flight.operational,departure_delay:flight.departure_delay,arrival_delay:null,notes:''}));
      const period=all.filter(flight=>(year==='all'||flight.date.slice(0,4)===year)&&(!month||flight.date.slice(0,7)===month));
      const summary=stats(period);
      const awards=recentAwards.get(profile.user_id)??[];
      return {
        id:profile.user_id,name:profile.display_name||'Traveler',avatar:profile.avatar,
        completed:summary.done,waiting:summary.total,delayed:summary.delayed,
        onTime:summary.onTime,rate:summary.rate,average:summary.average,longest:summary.longest,cancelled:summary.cancelled,
        awards,value:category==='waiting'?summary.total:category==='rate'?summary.rate:summary.delayed,
      };
    }).sort((a, b) => (b.value??-1) - (a.value??-1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    let rank = 0;
    let previous: number | null | undefined;
    return json({
      category,
      year,
      month,
      entries: entries.map((entry, index) => {
        if(entry.value===null)return {...entry,rank:0};
        if (entry.value !== previous) rank = index + 1;
        previous = entry.value;
        return {...entry, rank};
      }),
    });
  }

  const adminMatch=path.match(/^\/api\/admin\/members\/([0-9a-f-]+)\/history$/);
  if(adminMatch&&user.role!=='admin')return json({error:'Administrator access required.'},403);
  const match = adminMatch??path.match(/^\/api\/friends\/([0-9a-f-]+)\/history$/);
  if (match && request.method === 'GET') {
    const id = match[1];
    const year = url.searchParams.get('year') || 'all';
    if (year !== 'all' && !/^\d{4}$/.test(year)) return json({error: 'Invalid history year.'}, 400);
    const row = await env.DB.prepare("SELECT u.id AS user_id,COALESCE(p.display_name,u.name) AS display_name,COALESCE(p.avatar,'') AS avatar,COALESCE(p.leaderboard,0) AS leaderboard,COALESCE(p.share_history,0) AS share_history FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .bind(id).first<Profile>();
    const ownHistory = id === user.id;
    if (!row || (!ownHistory && user.role!=='admin')) return json({error: 'This information is private.'}, 404);
    const canPreviewDevelopment = !adminMatch && ownHistory && isLocalDevelopmentRequest(request, env);
    const hasDevelopmentFlights = canPreviewDevelopment
      ? !!(await env.DB.prepare("SELECT 1 FROM flights WHERE owner_id=? AND development_seed IS NOT NULL AND operational='landed' AND date<=date('now') LIMIT 1").bind(id).first())
      : false;
    const developmentPreview = hasDevelopmentFlights && url.searchParams.get('preview') === 'development';
    const developmentColumn = developmentPreview ? ',f.development_seed' : '';
    const developmentFilter = developmentPreview ? '' : 'AND f.development_seed IS NULL';
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const flights = await env.DB.prepare(`SELECT f.id,f.number,f.date,
    CASE WHEN h.flight_id IS NOT NULL
      THEN 'aerodatabox' ELSE p.source END AS provenance,
    CASE WHEN h.flight_id IS NOT NULL
      AND json_extract(h.payload,'$.departure_delay') IS NOT NULL
      ${hasOverrides ? "AND NOT EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='departure_delay')" : ""}
      THEN 'approximate_historical' ELSE NULL END AS departure_source,
    ${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('destination')} AS destination,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields}${developmentColumn} FROM flights f LEFT JOIN flight_provenance p ON p.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE f.owner_id=? ${developmentFilter} AND f.date<=date('now') AND (${effective('operational')}='landed' OR h.flight_id IS NOT NULL) AND (p.source IS NULL OR (p.source='flightaware' AND ?=1)) AND (?='all' OR substr(f.date,1,4)=?) ORDER BY f.date DESC,f.id DESC`)
      .bind(id, sharedAllowed(env) ? 1 : 0, year, year).all<Omit<Entry, 'owner_id'> & DelayRow & {development_seed?: string | null}>();
    return json({
      name: row.display_name,
      year,
      development_preview: developmentPreview,
      can_preview_development: hasDevelopmentFlights,
      flights: flights.results.map(resolveShared).filter(flight=>flight.operational==='landed'),
    });
  }

  return null;
}
)='' ${field==='operational'?"OR json_extract(o.value_json,'(env:Env,hasOverrides:boolean){
 const liveJoin=sharedAllowed(env)?"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND live.owner_id=f.owner_id AND live.provider='flightaware' AND live.snapshot_expires_at>unixepoch()*1000":"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND 1=0";
 const retained=sharedAllowed(env)&&await estimateTableExists(env.DB);
 const retainedJoin=retained?'LEFT JOIN flightaware_departure_estimates de ON de.flight_id=f.id':'';
 const has=(field:string)=>hasOverrides?`EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverride(field)})`:'0';
 const cleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_departure' AND o.kind='cleared')":'0';
 const arrivalCleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_arrival' AND o.kind='cleared')":'0';
 const fields=`(h.flight_id IS NOT NULL) AS historical_record,${has('operational')} AS operational_override,COALESCE(h.payload,live.snapshot) AS delay_snapshot,${has('departure_delay')} AS departure_override,${cleared} AS actual_cleared,${arrivalCleared} AS arrival_cleared,${retained?'de.minutes':'NULL'} AS retained_estimate,${retained?'de.estimated':'NULL'} AS retained_is_estimated`;
 return {join:liveJoin+' '+retainedJoin,fields};
}

export function isLocalDevelopmentRequest(request: Request, env: Env) {
  const url = new URL(request.url);
  return url.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(url.hostname)
    && !['flightaware', 'aerodatabox'].includes(env.FLIGHT_PROVIDER ?? 'mock')
    && env.FLIGHTAWARE_ENABLED !== 'true'
    && env.AERODATABOX_ENABLED !== 'true';
}

export function validAvatar(value:string){
 if(value.length<=16)return !/[<>\n\r]/.test(value);
 if(value.length>90000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(22));return bytes.length<=65536&&bytes.startsWith('\x89PNG\r\n\x1a\n')&&bytes.slice(12,16)==='IHDR'&&bytes.slice(16,24)==='\x00\x00\x00\x80\x00\x00\x00\x80'}catch{return false}
}

export async function social(request: Request, env: Env, user: User): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/profile' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT user_id,display_name,avatar,leaderboard,share_history FROM user_profiles WHERE user_id=?')
      .bind(user.id).first<Profile>();
    const pending = await env.DB.prepare('SELECT user_id FROM privacy_review_pending WHERE user_id=?').bind(user.id).first();
    return json({
      ...row ?? {display_name: user.name, avatar: '', leaderboard: 0, share_history: 0},
      requires_confirmation: !!pending,
    });
  }

  if (path === '/api/profile' && request.method === 'PATCH') {
    const body = await request.json() as Record<string, unknown>;
    const display = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() : '';
    if (!display || display.length > 40 || !validAvatar(avatar) || /[<>\n\r]/.test(display)
      || typeof body.leaderboard !== 'boolean' || typeof body.share_history !== 'boolean') {
      return json({error: 'Enter a display name and valid privacy settings.'}, 400);
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO user_profiles (user_id,display_name,avatar,leaderboard,share_history,share_map,share_achievements,share_wrapped) VALUES (?,?,?,?,?,0,0,0) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,avatar=excluded.avatar,leaderboard=excluded.leaderboard,share_history=excluded.share_history,share_map=0,share_achievements=0,share_wrapped=0')
        .bind(user.id, display, avatar, body.leaderboard ? 1 : 0, body.share_history ? 1 : 0),
      env.DB.prepare('DELETE FROM privacy_review_pending WHERE user_id=?').bind(user.id),
    ]);
    return json({ok: true});
  }

  if (path === '/api/leaderboard' && request.method === 'GET') {
    const category = url.searchParams.get('category') || 'waiting';
    const year = url.searchParams.get('year') || 'all';
    const month = url.searchParams.get('month');
    if (!['waiting', 'delayed', 'rate'].includes(category) || (year !== 'all' && !/^\d{4}$/.test(year)) || (month!==null&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||(year!=='all'&&month.slice(0,4)!==year)))) {
      return json({error: 'Invalid leaderboard filter.'}, 400);
    }
    const profiles = await env.DB.prepare("SELECT p.user_id,p.display_name,p.avatar,p.leaderboard,p.share_history FROM user_profiles p JOIN users u ON u.id=p.user_id WHERE p.leaderboard=1 AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .all<Profile>();
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const rows = await env.DB.prepare(`SELECT f.owner_id,f.id,f.date,${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields} FROM flights f JOIN user_profiles p ON p.user_id=f.owner_id LEFT JOIN flight_provenance fp ON fp.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE p.leaderboard=1 AND f.development_seed IS NULL AND f.date<=date('now') AND (${effective('operational')} IN ('landed','cancelled') OR h.flight_id IS NOT NULL) AND (fp.source IS NULL OR (fp.source='flightaware' AND ?=1))`)
      .bind(sharedAllowed(env) ? 1 : 0).all<LeaderboardFlight>();
    const definitions = new Map(
      achievementDefinitions
        .map(item=>[item.id,item])
    );

    type SharedAward = {
      id:string;
      icon:string;
      name:string;
      level:number;
    };

    const recentAwards = new Map<string,SharedAward[]>();

    const unlockTable = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='achievement_unlocks'"
    ).first();

    if (unlockTable) {
      const medals = await env.DB.prepare(`
        SELECT m.user_id,m.achievement_id,
               MAX(m.level) AS level,
               MAX(m.unlocked_at) AS recent_at
        FROM achievement_unlocks m
        JOIN user_profiles p ON p.user_id=m.user_id
        JOIN users u ON u.id=m.user_id
        WHERE p.leaderboard=1
          AND u.revoked=0
          AND u.role IN ('admin','owner','viewer')
        GROUP BY m.user_id,m.achievement_id
        ORDER BY recent_at DESC,level DESC,m.achievement_id ASC
      `).all<{
        user_id:string;
        achievement_id:string;
        level:number;
        recent_at:number;
      }>();

      for (const medal of medals.results) {
        const definition = definitions.get(medal.achievement_id);
        if (!definition || !Number.isInteger(medal.level) ||
            medal.level<1 || medal.level>5) continue;

        const list = recentAwards.get(medal.user_id) ?? [];
        if (list.length>=6) continue;

        list.push({
          id:definition.id,
          name:definition.name,
          icon:definition.icon,
          level:medal.level,
        });

        recentAwards.set(medal.user_id,list);
      }
    }

    const entries = profiles.results.map(profile => {
      const all:Flight[]=rows.results.filter(flight=>flight.owner_id===profile.user_id).map(resolveShared)
        .filter(flight=>['landed','cancelled'].includes(flight.operational))
        .map(flight=>({id:flight.id,date:flight.date,number:'',airline:flight.airline??'',origin:flight.origin??'',destination:'',operational:flight.operational,departure_delay:flight.departure_delay,arrival_delay:null,notes:''}));
      const period=all.filter(flight=>(year==='all'||flight.date.slice(0,4)===year)&&(!month||flight.date.slice(0,7)===month));
      const summary=stats(period);
      const awards=recentAwards.get(profile.user_id)??[];
      return {
        id:profile.user_id,name:profile.display_name||'Traveler',avatar:profile.avatar,
        completed:summary.done,waiting:summary.total,delayed:summary.delayed,
        onTime:summary.onTime,rate:summary.rate,average:summary.average,longest:summary.longest,cancelled:summary.cancelled,
        awards,value:category==='waiting'?summary.total:category==='rate'?summary.rate:summary.delayed,
      };
    }).sort((a, b) => (b.value??-1) - (a.value??-1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    let rank = 0;
    let previous: number | null | undefined;
    return json({
      category,
      year,
      month,
      entries: entries.map((entry, index) => {
        if(entry.value===null)return {...entry,rank:0};
        if (entry.value !== previous) rank = index + 1;
        previous = entry.value;
        return {...entry, rank};
      }),
    });
  }

  const adminMatch=path.match(/^\/api\/admin\/members\/([0-9a-f-]+)\/history$/);
  if(adminMatch&&user.role!=='admin')return json({error:'Administrator access required.'},403);
  const match = adminMatch??path.match(/^\/api\/friends\/([0-9a-f-]+)\/history$/);
  if (match && request.method === 'GET') {
    const id = match[1];
    const year = url.searchParams.get('year') || 'all';
    if (year !== 'all' && !/^\d{4}$/.test(year)) return json({error: 'Invalid history year.'}, 400);
    const row = await env.DB.prepare("SELECT u.id AS user_id,COALESCE(p.display_name,u.name) AS display_name,COALESCE(p.avatar,'') AS avatar,COALESCE(p.leaderboard,0) AS leaderboard,COALESCE(p.share_history,0) AS share_history FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .bind(id).first<Profile>();
    const ownHistory = id === user.id;
    if (!row || (!ownHistory && user.role!=='admin')) return json({error: 'This information is private.'}, 404);
    const canPreviewDevelopment = !adminMatch && ownHistory && isLocalDevelopmentRequest(request, env);
    const hasDevelopmentFlights = canPreviewDevelopment
      ? !!(await env.DB.prepare("SELECT 1 FROM flights WHERE owner_id=? AND development_seed IS NOT NULL AND operational='landed' AND date<=date('now') LIMIT 1").bind(id).first())
      : false;
    const developmentPreview = hasDevelopmentFlights && url.searchParams.get('preview') === 'development';
    const developmentColumn = developmentPreview ? ',f.development_seed' : '';
    const developmentFilter = developmentPreview ? '' : 'AND f.development_seed IS NULL';
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const flights = await env.DB.prepare(`SELECT f.id,f.number,f.date,
    CASE WHEN h.flight_id IS NOT NULL
      THEN 'aerodatabox' ELSE p.source END AS provenance,
    CASE WHEN h.flight_id IS NOT NULL
      AND json_extract(h.payload,'$.departure_delay') IS NOT NULL
      ${hasOverrides ? "AND NOT EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='departure_delay')" : ""}
      THEN 'approximate_historical' ELSE NULL END AS departure_source,
    ${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('destination')} AS destination,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields}${developmentColumn} FROM flights f LEFT JOIN flight_provenance p ON p.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE f.owner_id=? ${developmentFilter} AND f.date<=date('now') AND (${effective('operational')}='landed' OR h.flight_id IS NOT NULL) AND (p.source IS NULL OR (p.source='flightaware' AND ?=1)) AND (?='all' OR substr(f.date,1,4)=?) ORDER BY f.date DESC,f.id DESC`)
      .bind(id, sharedAllowed(env) ? 1 : 0, year, year).all<Omit<Entry, 'owner_id'> & DelayRow & {development_seed?: string | null}>();
    return json({
      name: row.display_name,
      year,
      development_preview: developmentPreview,
      can_preview_development: hasDevelopmentFlights,
      flights: flights.results.map(resolveShared).filter(flight=>flight.operational==='landed'),
    });
  }

  return null;
}
)='unknown'":""}))`;}
async function sharedDelaySql(env:Env,hasOverrides:boolean){
 const liveJoin=sharedAllowed(env)?"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND live.owner_id=f.owner_id AND live.provider='flightaware' AND live.snapshot_expires_at>unixepoch()*1000":"LEFT JOIN tracking_jobs live ON live.flight_id=f.id AND 1=0";
 const retained=sharedAllowed(env)&&await estimateTableExists(env.DB);
 const retainedJoin=retained?'LEFT JOIN flightaware_departure_estimates de ON de.flight_id=f.id':'';
 const has=(field:string)=>hasOverrides?`EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND ${effectiveOverride(field)})`:'0';
 const cleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_departure' AND o.kind='cleared')":'0';
 const arrivalCleared=hasOverrides?"EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='actual_arrival' AND o.kind='cleared')":'0';
 const fields=`(h.flight_id IS NOT NULL) AS historical_record,${has('operational')} AS operational_override,COALESCE(h.payload,live.snapshot) AS delay_snapshot,${has('departure_delay')} AS departure_override,${cleared} AS actual_cleared,${arrivalCleared} AS arrival_cleared,${retained?'de.minutes':'NULL'} AS retained_estimate,${retained?'de.estimated':'NULL'} AS retained_is_estimated`;
 return {join:liveJoin+' '+retainedJoin,fields};
}

export function isLocalDevelopmentRequest(request: Request, env: Env) {
  const url = new URL(request.url);
  return url.protocol === 'http:'
    && ['localhost', '127.0.0.1'].includes(url.hostname)
    && !['flightaware', 'aerodatabox'].includes(env.FLIGHT_PROVIDER ?? 'mock')
    && env.FLIGHTAWARE_ENABLED !== 'true'
    && env.AERODATABOX_ENABLED !== 'true';
}

export function validAvatar(value:string){
 if(value.length<=16)return !/[<>\n\r]/.test(value);
 if(value.length>90000||!/^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/.test(value))return false;
 try{const bytes=atob(value.slice(22));return bytes.length<=65536&&bytes.startsWith('\x89PNG\r\n\x1a\n')&&bytes.slice(12,16)==='IHDR'&&bytes.slice(16,24)==='\x00\x00\x00\x80\x00\x00\x00\x80'}catch{return false}
}

export async function social(request: Request, env: Env, user: User): Promise<Response | null> {
  const url = new URL(request.url);
  const path = url.pathname;

  if (path === '/api/profile' && request.method === 'GET') {
    const row = await env.DB.prepare('SELECT user_id,display_name,avatar,leaderboard,share_history FROM user_profiles WHERE user_id=?')
      .bind(user.id).first<Profile>();
    const pending = await env.DB.prepare('SELECT user_id FROM privacy_review_pending WHERE user_id=?').bind(user.id).first();
    return json({
      ...row ?? {display_name: user.name, avatar: '', leaderboard: 0, share_history: 0},
      requires_confirmation: !!pending,
    });
  }

  if (path === '/api/profile' && request.method === 'PATCH') {
    const body = await request.json() as Record<string, unknown>;
    const display = typeof body.display_name === 'string' ? body.display_name.trim() : '';
    const avatar = typeof body.avatar === 'string' ? body.avatar.trim() : '';
    if (!display || display.length > 40 || !validAvatar(avatar) || /[<>\n\r]/.test(display)
      || typeof body.leaderboard !== 'boolean' || typeof body.share_history !== 'boolean') {
      return json({error: 'Enter a display name and valid privacy settings.'}, 400);
    }
    await env.DB.batch([
      env.DB.prepare('INSERT INTO user_profiles (user_id,display_name,avatar,leaderboard,share_history,share_map,share_achievements,share_wrapped) VALUES (?,?,?,?,?,0,0,0) ON CONFLICT(user_id) DO UPDATE SET display_name=excluded.display_name,avatar=excluded.avatar,leaderboard=excluded.leaderboard,share_history=excluded.share_history,share_map=0,share_achievements=0,share_wrapped=0')
        .bind(user.id, display, avatar, body.leaderboard ? 1 : 0, body.share_history ? 1 : 0),
      env.DB.prepare('DELETE FROM privacy_review_pending WHERE user_id=?').bind(user.id),
    ]);
    return json({ok: true});
  }

  if (path === '/api/leaderboard' && request.method === 'GET') {
    const category = url.searchParams.get('category') || 'waiting';
    const year = url.searchParams.get('year') || 'all';
    const month = url.searchParams.get('month');
    if (!['waiting', 'delayed', 'rate'].includes(category) || (year !== 'all' && !/^\d{4}$/.test(year)) || (month!==null&&(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)||(year!=='all'&&month.slice(0,4)!==year)))) {
      return json({error: 'Invalid leaderboard filter.'}, 400);
    }
    const profiles = await env.DB.prepare("SELECT p.user_id,p.display_name,p.avatar,p.leaderboard,p.share_history FROM user_profiles p JOIN users u ON u.id=p.user_id WHERE p.leaderboard=1 AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .all<Profile>();
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const rows = await env.DB.prepare(`SELECT f.owner_id,f.id,f.date,${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields} FROM flights f JOIN user_profiles p ON p.user_id=f.owner_id LEFT JOIN flight_provenance fp ON fp.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE p.leaderboard=1 AND f.development_seed IS NULL AND f.date<=date('now') AND (${effective('operational')} IN ('landed','cancelled') OR h.flight_id IS NOT NULL) AND (fp.source IS NULL OR (fp.source='flightaware' AND ?=1))`)
      .bind(sharedAllowed(env) ? 1 : 0).all<LeaderboardFlight>();
    const definitions = new Map(
      achievementDefinitions
        .map(item=>[item.id,item])
    );

    type SharedAward = {
      id:string;
      icon:string;
      name:string;
      level:number;
    };

    const recentAwards = new Map<string,SharedAward[]>();

    const unlockTable = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='achievement_unlocks'"
    ).first();

    if (unlockTable) {
      const medals = await env.DB.prepare(`
        SELECT m.user_id,m.achievement_id,
               MAX(m.level) AS level,
               MAX(m.unlocked_at) AS recent_at
        FROM achievement_unlocks m
        JOIN user_profiles p ON p.user_id=m.user_id
        JOIN users u ON u.id=m.user_id
        WHERE p.leaderboard=1
          AND u.revoked=0
          AND u.role IN ('admin','owner','viewer')
        GROUP BY m.user_id,m.achievement_id
        ORDER BY recent_at DESC,level DESC,m.achievement_id ASC
      `).all<{
        user_id:string;
        achievement_id:string;
        level:number;
        recent_at:number;
      }>();

      for (const medal of medals.results) {
        const definition = definitions.get(medal.achievement_id);
        if (!definition || !Number.isInteger(medal.level) ||
            medal.level<1 || medal.level>5) continue;

        const list = recentAwards.get(medal.user_id) ?? [];
        if (list.length>=6) continue;

        list.push({
          id:definition.id,
          name:definition.name,
          icon:definition.icon,
          level:medal.level,
        });

        recentAwards.set(medal.user_id,list);
      }
    }

    const entries = profiles.results.map(profile => {
      const all:Flight[]=rows.results.filter(flight=>flight.owner_id===profile.user_id).map(resolveShared)
        .filter(flight=>['landed','cancelled'].includes(flight.operational))
        .map(flight=>({id:flight.id,date:flight.date,number:'',airline:flight.airline??'',origin:flight.origin??'',destination:'',operational:flight.operational,departure_delay:flight.departure_delay,arrival_delay:null,notes:''}));
      const period=all.filter(flight=>(year==='all'||flight.date.slice(0,4)===year)&&(!month||flight.date.slice(0,7)===month));
      const summary=stats(period);
      const awards=recentAwards.get(profile.user_id)??[];
      return {
        id:profile.user_id,name:profile.display_name||'Traveler',avatar:profile.avatar,
        completed:summary.done,waiting:summary.total,delayed:summary.delayed,
        onTime:summary.onTime,rate:summary.rate,average:summary.average,longest:summary.longest,cancelled:summary.cancelled,
        awards,value:category==='waiting'?summary.total:category==='rate'?summary.rate:summary.delayed,
      };
    }).sort((a, b) => (b.value??-1) - (a.value??-1) || a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    let rank = 0;
    let previous: number | null | undefined;
    return json({
      category,
      year,
      month,
      entries: entries.map((entry, index) => {
        if(entry.value===null)return {...entry,rank:0};
        if (entry.value !== previous) rank = index + 1;
        previous = entry.value;
        return {...entry, rank};
      }),
    });
  }

  const adminMatch=path.match(/^\/api\/admin\/members\/([0-9a-f-]+)\/history$/);
  if(adminMatch&&user.role!=='admin')return json({error:'Administrator access required.'},403);
  const match = adminMatch??path.match(/^\/api\/friends\/([0-9a-f-]+)\/history$/);
  if (match && request.method === 'GET') {
    const id = match[1];
    const year = url.searchParams.get('year') || 'all';
    if (year !== 'all' && !/^\d{4}$/.test(year)) return json({error: 'Invalid history year.'}, 400);
    const row = await env.DB.prepare("SELECT u.id AS user_id,COALESCE(p.display_name,u.name) AS display_name,COALESCE(p.avatar,'') AS avatar,COALESCE(p.leaderboard,0) AS leaderboard,COALESCE(p.share_history,0) AS share_history FROM users u LEFT JOIN user_profiles p ON p.user_id=u.id WHERE u.id=? AND u.revoked=0 AND u.role IN ('admin','owner','viewer')")
      .bind(id).first<Profile>();
    const ownHistory = id === user.id;
    if (!row || (!ownHistory && user.role!=='admin')) return json({error: 'This information is private.'}, 404);
    const canPreviewDevelopment = !adminMatch && ownHistory && isLocalDevelopmentRequest(request, env);
    const hasDevelopmentFlights = canPreviewDevelopment
      ? !!(await env.DB.prepare("SELECT 1 FROM flights WHERE owner_id=? AND development_seed IS NOT NULL AND operational='landed' AND date<=date('now') LIMIT 1").bind(id).first())
      : false;
    const developmentPreview = hasDevelopmentFlights && url.searchParams.get('preview') === 'development';
    const developmentColumn = developmentPreview ? ',f.development_seed' : '';
    const developmentFilter = developmentPreview ? '' : 'AND f.development_seed IS NULL';
    const hasOverrides = await overrideTableExists(env.DB);
    const historicalJoin = env.AERODATABOX_SHARED_APPROVED === 'true'
      ? 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id'
      : 'LEFT JOIN historical_provider_snapshots h ON h.flight_id=f.id AND 1=0';

    const delaySql=await sharedDelaySql(env,hasOverrides);
    const effective = (field: string) => {
      const fallback = `COALESCE(json_extract(h.payload,'$.${field}'),json_extract(live.snapshot,'$.${field}'),f.${field})`;
      return hasOverrides
        ? `CASE WHEN EXISTS (
            SELECT 1 FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) THEN (
            SELECT json_extract(o.value_json,'$')
            FROM flight_field_overrides o
            WHERE o.flight_id=f.id AND ${effectiveOverride(field)}
          ) ELSE ${fallback} END`
        : fallback;
    };
    const flights = await env.DB.prepare(`SELECT f.id,f.number,f.date,
    CASE WHEN h.flight_id IS NOT NULL
      THEN 'aerodatabox' ELSE p.source END AS provenance,
    CASE WHEN h.flight_id IS NOT NULL
      AND json_extract(h.payload,'$.departure_delay') IS NOT NULL
      ${hasOverrides ? "AND NOT EXISTS (SELECT 1 FROM flight_field_overrides o WHERE o.flight_id=f.id AND o.field='departure_delay')" : ""}
      THEN 'approximate_historical' ELSE NULL END AS departure_source,
    ${effective('airline')} AS airline,${effective('origin')} AS origin,${effective('destination')} AS destination,${effective('operational')} AS operational,${effective('departure_delay')} AS departure_delay,${delaySql.fields}${developmentColumn} FROM flights f LEFT JOIN flight_provenance p ON p.flight_id=f.id ${historicalJoin} ${delaySql.join} WHERE f.owner_id=? ${developmentFilter} AND f.date<=date('now') AND (${effective('operational')}='landed' OR h.flight_id IS NOT NULL) AND (p.source IS NULL OR (p.source='flightaware' AND ?=1)) AND (?='all' OR substr(f.date,1,4)=?) ORDER BY f.date DESC,f.id DESC`)
      .bind(id, sharedAllowed(env) ? 1 : 0, year, year).all<Omit<Entry, 'owner_id'> & DelayRow & {development_seed?: string | null}>();
    return json({
      name: row.display_name,
      year,
      development_preview: developmentPreview,
      can_preview_development: hasDevelopmentFlights,
      flights: flights.results.map(resolveShared).filter(flight=>flight.operational==='landed'),
    });
  }

  return null;
}
