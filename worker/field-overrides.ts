import {resolveFlightField,type FieldOverride} from '../src/flight-field-overrides';
export const editableFields=['airline','origin','destination','operational','departure_delay','arrival_delay'] as const;
export type EditableField=typeof editableFields[number];
type Value=string|number|null;
const readableFields=[...editableFields,'actual_departure','actual_arrival'] as const;
type OverrideField=typeof readableFields[number];
export type Overrides=Partial<Record<OverrideField,FieldOverride<string|number>>>;
export async function overrideTableExists(db:D1Database){return !!await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='flight_field_overrides'").first()}
export async function readOverrides(db:D1Database,id:string,owner:string):Promise<Overrides>{
 const rows=await db.prepare('SELECT o.field,o.kind,o.value_json FROM flight_field_overrides o JOIN flights f ON f.id=o.flight_id WHERE f.id=? AND f.owner_id=?').bind(id,owner).all<{field:OverrideField;kind:'legacy'|'manual'|'cleared';value_json:string}>();const result:Overrides={};
 for(const row of rows.results){if(!readableFields.includes(row.field))continue;const value=JSON.parse(row.value_json) as Value;result[row.field]=row.kind==='cleared'?{kind:'cleared',value:null}:row.kind==='manual'&&value!==null?{kind:'manual',value}:{kind:'legacy',value}}
 return result;
}
export async function readOwnerOverrides(db:D1Database,owner:string){
 const rows=await db.prepare('SELECT o.flight_id,o.field,o.kind,o.value_json FROM flight_field_overrides o JOIN flights f ON f.id=o.flight_id WHERE f.owner_id=?').bind(owner).all<{flight_id:string;field:OverrideField;kind:'legacy'|'manual'|'cleared';value_json:string}>();const groups=new Map<string,Overrides>();
 for(const row of rows.results){if(!readableFields.includes(row.field))continue;const value=JSON.parse(row.value_json) as Value,group=groups.get(row.flight_id)??{};group[row.field]=row.kind==='cleared'?{kind:'cleared',value:null}:row.kind==='manual'&&value!==null?{kind:'manual',value}:{kind:'legacy',value};groups.set(row.flight_id,group)}return groups;
}
export function effectiveFields(base:Record<string,unknown>,snapshot:Record<string,unknown>|null,overrides:Overrides){
 const result:Record<string,unknown>={...base};for(const field of editableFields){const provider=snapshot?.[field]??base[field]??null;const value=resolveFlightField(provider as Value,field==='operational'&&overrides[field]?.kind==='legacy'&&overrides[field]?.value==='unknown'?undefined:overrides[field]).value;result[field]=value??(field==='operational'?'unknown':['airline','origin','destination'].includes(field)?'':null)}return result;
}
export function changeStatements(db:D1Database,id:string,owner:string,changes:Partial<Record<EditableField,Value>>,guard?:{updatedAt:unknown;number:string;date:string;origin:string;destination:string}){return editableFields.filter(field=>Object.hasOwn(changes,field)).map(field=>{const value=changes[field]??null;const cleared=value===null||value===''||(field==='operational'&&value==='unknown');const gate=guard?" AND updated_at=? AND NOT EXISTS (SELECT 1 FROM flights d WHERE d.owner_id=? AND d.id<>? AND d.number=? AND d.date=? AND d.origin=? AND d.destination=? AND d.origin<>'' AND d.destination<>'')":'';const params=guard?[guard.updatedAt,owner,id,guard.number,guard.date,guard.origin,guard.destination]:[];return db.prepare(`INSERT INTO flight_field_overrides (flight_id,field,kind,value_json) SELECT ?,?,?,? WHERE EXISTS (SELECT 1 FROM flights WHERE id=? AND owner_id=?${gate}) ON CONFLICT(flight_id,field) DO UPDATE SET kind=excluded.kind,value_json=excluded.value_json`).bind(id,field,cleared?'cleared':'manual',JSON.stringify(cleared?null:value),id,owner,...params)})}

/** SQL equivalent of the legacy-placeholder resolution rule. */
export function effectiveOverrideSql(field:string,alias='o'){return `${alias}.field='${field}' AND NOT (${alias}.kind='legacy' AND (json_extract(${alias}.value_json,'$') IS NULL OR json_extract(${alias}.value_json,'$')='' ${field==='operational'?`OR json_extract(${alias}.value_json,'$')='unknown'`:''}))`;}
