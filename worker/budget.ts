import type {Env} from './auth';
export type Period={start:number;end:number};
// The administrator must supply the provider's verified current period, including timezone.
export function period(env:Env,provider:'FLIGHTAWARE'|'AERODATABOX',now=Date.now()):Period|null{
 const startText=env[`${provider}_PERIOD_START`],endText=env[`${provider}_PERIOD_END`];
 if(!startText||!endText||!/(Z|[+-]\d\d:\d\d)$/.test(startText)||!/(Z|[+-]\d\d:\d\d)$/.test(endText))return null;
 const start=Date.parse(startText),end=Date.parse(endText);
 return Number.isFinite(start)&&Number.isFinite(end)&&start<=now&&now<end&&end>start&&end-start<=32*86400000?{start,end}:null;
}
export function external(value:string|undefined):number|null{if(value===undefined||value==='')return 0;return /^\d+$/.test(value)&&Number.isSafeInteger(Number(value))?Number(value):null}
export function legacyPeriod(now:number):Period{const d=new Date(now);return {start:Date.UTC(d.getUTCFullYear(),d.getUTCMonth(),1),end:Date.UTC(d.getUTCFullYear(),d.getUTCMonth()+1,1)}}
