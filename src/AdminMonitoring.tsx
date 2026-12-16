import {useState} from 'react';
type Job={flight_id:string;number:string;date:string;monitoring_state:string;next_check_at:number|null;failures:number};
type Event={id:string;attempted_at:number;mode:string;outcome:string;next_check_at:number|null;state:string;failures:number};
const labels:Record<string,string>={updated:'更新成功',cached:'使用快取',unchanged:'資料未變更',failed:'查詢失敗',window_ended:'監控期限結束',needs_confirmation:'等待確認航班',no_unique_match:'沒有唯一符合的航班',active:'監控中',complete:'已完成',unavailable:'暫不可用',awaiting:'等待監控'};
const time=(n:number|null)=>n===null?'無排程':new Date(n).toLocaleString('zh-TW');
async function read<T>(id?:string):Promise<T>{const r=await fetch('/api/admin/monitoring'+(id?'?flight_id='+encodeURIComponent(id):''),{cache:'no-store'});if(!r.ok)throw Error();return r.json();}
function Timeline({id}:{id:string}){
 const [events,setEvents]=useState<Event[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(){setBusy(true);setError(false);try{setEvents(await read<Event[]>(id));}catch{setError(true);}finally{setBusy(false);}}
 return <div><button disabled={busy} onClick={()=>void load()}>{busy?'載入中…':'載入／更新時間軸'}</button>{error&&<p role="alert">無法載入紀錄。</p>}{events&&<><p>最近 {events.length} 筆 · 失敗 {events.filter(e=>e.outcome==='failed').length} 次</p>{!events.length&&<p>尚無監控紀錄。</p>}<ol className="monitor-events">{events.map(e=><li key={e.id}><strong>{labels[e.outcome]??e.outcome}</strong> · {e.mode==='manual'?'手動':'自動'}<div>{time(e.attempted_at)}</div><small>{labels[e.state]??e.state} · 連續失敗 {e.failures} 次 · 下次查詢：{time(e.next_check_at)}</small></li>)}</ol></>}</div>;
}
export function AdminMonitoring(){
 const [jobs,setJobs]=useState<Job[]|null>(null),[busy,setBusy]=useState(false),[error,setError]=useState(false);
 async function load(){setBusy(true);setError(false);try{setJobs(await read<Job[]>());}catch{setError(true);}finally{setBusy(false);}}
 return <section className="card admin-card"><h2>航班監控紀錄</h2><p>最近 30 天的監控結果，每次最多顯示 100 筆。不會聯絡航班服務商。</p><button disabled={busy} onClick={()=>void load()}>{busy?'載入中…':'載入／更新航班'}</button>{error&&<p role="alert">無法載入航班。</p>}{jobs?.length===0&&<p>尚無監控紀錄。</p>}{jobs?.map(j=><details className="monitor-flight" key={j.flight_id}><summary>{j.number} · {j.date} · {labels[j.monitoring_state]??j.monitoring_state}</summary><p>下次查詢：{time(j.next_check_at)} · 連續失敗 {j.failures} 次</p><Timeline id={j.flight_id}/></details>)}</section>;
}
