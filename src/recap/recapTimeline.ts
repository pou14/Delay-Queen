import type {RecapData} from './recapData';
import {montagePlan} from './recapMontage';
export type SceneId='intro'|'flights'|'map'|'outcomes'|'monthly'|'delay'|'rate'|'worst'|'award'|'achievements'|'final';
export type Scene={id:SceneId;start:number;duration:number;page?:number};
export function makeTimeline(data:RecapData):Scene[] {
 const items:[SceneId,number,number?][]=[['intro',4],['flights',4]];
 if(data.routes.length)items.push(['map',Math.ceil(montagePlan(data).timeline.duration)]);
 if(data.stats.done||data.stats.cancelled)items.push(['outcomes',5]);
 if(data.known.length){items.push(['monthly',5],['rate',5]);if(data.worst)items.push(['worst',5]);if(data.airline)items.push(['award',5]);}
 if(data.achievements!==null){const pages=Math.max(1,Math.ceil(data.achievements.items.length/6));for(let page=0;page<pages;page++)items.push(['achievements',6,page])}
 items.push(['final',7]);let start=0;return items.map(([id,duration,page])=>{const s={id,duration,start,page};start+=duration;return s});
}
export const durationOf=(scenes:Scene[])=>scenes.reduce((sum,s)=>sum+s.duration,0);
export function sceneAt(scenes:Scene[],time:number){return scenes.find(s=>time<s.start+s.duration)??scenes[scenes.length-1]}

/** Manual cards never advance into the next scene on their own. */
export function advanceCard(scene:Scene,position:number,seconds:number){
 const next=Math.max(0,Math.min(scene.duration,position+Math.max(0,seconds)));
 return {position:next,finished:next>=scene.duration};
}
