import {auditText} from './ui-text';
import {uiText,uiLocale} from './ui-text';
import {useState} from 'react';
type Job={flight_id:string;owner_id?:string;group_id?:string;number:string;date:string;monitoring_state:string;next_check_at:number|null;failures:number};
type Event={id:string;attempted_at:number;mode:string;outcome:string;next_check_at:number|null;state:string;failures:number};
const labels:Record<string,string>={updated:"更新成功",cached:"使用快取",unchanged:"資料未變更",failed:"查詢失敗",window_ended:"監控期限結束",needs_confirmation:"等待確認航班",no_unique_match:"沒有唯一符合的航班",active:"監控中",complete:'已完成',unavailable:"暫不可用",awaiting:"等待監控"};
const time=(n:number|null)=>n===null?uiText("無排程"):new Date(n).toLocaleString(uiLocale());
async function read<T>(id?:string):Promise<T>{const r=await fetch('/api/admin/monitoring'+(id?'?flight_id='+encodeURIComponent(id):''),{cache:'no-store'});if(!r.ok)throw Error();return r.json();}
function Timeline({id}:{id:string}){
 const [events,setEvents]=useState<Event[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(){setBusy(true);setError(false);try{setEvents(await read<Event[]>(id));}catch{setError(true);}finally{setBusy(false);}}
 return <div><button disabled={busy} onClick={()=>void load()}>{busy?uiText("載入中…"):uiText("載入／更新時間軸")}</button>{error&&<p role="alert">{uiText("無法載入紀錄。")}</p>}{events&&<><p>{auditText("最近 ","Recent: ")}{events.length} {auditText("筆 · 失敗 "," events · Failed: ")}{events.filter(e=>e.outcome==='failed').length} {auditText("次"," times")}</p>{!events.length&&<p>{uiText("尚無監控紀錄。")}</p>}<ol className="monitor-events">{events.map(e=><li key={e.id}><strong>{uiText(labels[e.outcome]??e.outcome)}</strong> · {e.mode==='manual'?uiText("手動"):uiText("自動")}<div>{time(e.attempted_at)}</div><small>{uiText(labels[e.state]??e.state)} {auditText("· 連續失敗 "," · Consecutive failures: ")}{e.failures} {auditText("次 · 下次查詢："," · Next check: ")}{time(e.next_check_at)}</small></li>)}</ol></>}</div>;
}
function groupJobs(jobs:Job[]){
 const groups=new Map<string,Job[]>();
 for(const job of jobs){const key=job.group_id??job.flight_id;const items=groups.get(key)??[];items.push(job);groups.set(key,items)}
 return [...groups.entries()];
}
function Group({items}:{items:Job[]}){
 const j=items[0]!;
 const states=[...new Set(items.map(x=>x.monitoring_state))];
 const state=states.length===1?uiText(labels[j.monitoring_state]??j.monitoring_state):auditText("個別狀態不同","Individual states differ");
 const scheduled=items.flatMap(x=>x.next_check_at===null?[]:[x.next_check_at]);
 const next=scheduled.length?Math.min(...scheduled):null;
 const count=new Set(items.map(x=>x.owner_id??x.flight_id)).size;
 return <details className="monitor-flight"><summary>{j.number} · {j.date} · {state}{items.length>1&&<small className="monitor-shared-label"> · {auditText(`${count} 位會員共用監控`,`${count} members sharing monitoring`)}</small>}</summary>
 {items.length===1?<><p>{auditText("下次查詢：","Next check: ")}{time(j.next_check_at)} {auditText("· 連續失敗 "," · Consecutive failures: ")}{j.failures} {auditText("次"," times")}</p><Timeline id={j.flight_id}/></>:<>
 <p>{auditText("最早下次查詢：","Earliest next check: ")}{time(next)}</p>
 <p>{auditText("同一已確認航班共用服務商結果；各成員的排程與紀錄仍獨立保存。","Confirmed copies reuse provider results; individual schedules and histories remain separate.")}</p>
 {items.map((item,i)=><details className="monitor-member" key={item.flight_id}><summary>{auditText(`成員紀錄 ${i+1}`,`Member record ${i+1}`)} · {uiText(labels[item.monitoring_state]??item.monitoring_state)}</summary><p>{auditText("下次查詢：","Next check: ")}{time(item.next_check_at)} {auditText("· 連續失敗 "," · Consecutive failures: ")}{item.failures} {auditText("次"," times")}</p><Timeline id={item.flight_id}/></details>)}
 </>}
 </details>
}
export function AdminMonitoring(){
 const [jobs,setJobs]=useState<Job[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(){setBusy(true);setError(false);try{setJobs(await read<Job[]>());}catch{setError(true);}finally{setBusy(false);}}
 const groups=groupJobs(jobs??[]);
 return <section className="card admin-card"><h2>{uiText("航班監控紀錄")}</h2><p>{auditText("最近 30 天的監控結果，每次最多載入 100 筆成員紀錄。同一已確認航班合併顯示，不會聯絡航班服務商。","Monitoring results from the last 30 days, up to 100 member records per load. Confirmed matching flights are grouped; no provider requests are made.")}</p><button disabled={busy} onClick={()=>void load()}>{busy?uiText("載入中…"):uiText("載入／更新航班")}</button>{error&&<p role="alert">{uiText("無法載入航班。")}</p>}{jobs?.length===0&&<p>{uiText("尚無監控紀錄。")}</p>}{!!jobs?.length&&<p>{auditText(`共 ${groups.length} 組航班 · ${jobs.length} 筆成員紀錄`,`${groups.length} flight groups · ${jobs.length} member records`)}</p>}{groups.map(([key,items])=><Group key={key} items={items}/>)}</section>;
}
