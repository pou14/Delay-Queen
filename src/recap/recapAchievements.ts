import {achievementDefinitions,achievementTiers} from '../achievement-levels';
import {uiText} from '../ui-text';
export type RecapUnlock={achievement_id:string;level:number;unlocked_at:number;source:'earned'|'legacy'};
export function annualAchievements(unlocks:readonly RecapUnlock[]|null,year:string){
 if(unlocks===null)return null;
 const definitions=new Map(achievementDefinitions.map(d=>[d.id,d]));
 const groups=new Map<string,{id:string;name:string;englishName:string;icon:string;level:number;levels:number[]}>();
 for(const row of unlocks){
  if(row.source!=='earned'||!Number.isInteger(row.level)||row.level<1||row.level>5||!Number.isFinite(row.unlocked_at))continue;
  const date=new Date(row.unlocked_at+8*3600000);
  if(!Number.isFinite(date.getTime())||String(date.getUTCFullYear())!==year)continue;
  const d=definitions.get(row.achievement_id);if(!d)continue;
  let g=groups.get(d.id);
  if(!g){g={id:d.id,name:d.name,englishName:String(uiText(d.name)),icon:d.icon,level:0,levels:[]};groups.set(d.id,g)}
  if(!g.levels.includes(row.level))g.levels.push(row.level);
  g.level=Math.max(g.level,row.level);
 }
 const items=[...groups.values()].map(g=>({...g,levels:g.levels.sort((a,b)=>a-b),tier:achievementTiers[g.level-1]})).sort((a,b)=>b.level-a.level||b.levels.length-a.levels.length||a.id.localeCompare(b.id));
 return {items,levels:items.reduce((s,item)=>s+item.levels.length,0)};
}
