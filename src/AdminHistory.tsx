import {auditText} from './ui-text';
import {uiText} from './ui-text';
import {useEffect,useState} from 'react';
import {FlightCard} from './FlightCard';
import {paginateItems,PaginationControls} from './Pagination';
import type {Flight,AirportInfo} from './model';

type Member={id:string;name:string;role:string;revoked:number};
export function AdminHistory({members,airports}:{members:Member[];airports:Record<string,AirportInfo>}){
 const [member,setMember]=useState(''),[flights,setFlights]=useState<Flight[]|null>(null),[error,setError]=useState(''),[year,setYear]=useState('all'),[month,setMonth]=useState('all'),[page,setPage]=useState(1),[revision,setRevision]=useState(0);
 const active=members.filter(m=>!m.revoked&&m.role);
 const selected=active.find(m=>m.id===member);
 useEffect(()=>{if(!selected)return;let alive=true;const controller=new AbortController();setFlights(null);setError('');
  fetch(`/api/admin/members/${encodeURIComponent(member)}/history`,{cache:'no-store',signal:controller.signal}).then(async r=>{if(!r.ok)throw Error();const data=await r.json();if(!Array.isArray(data.flights))throw Error();if(alive)setFlights(data.flights)}).catch(()=>{if(alive)setError(uiText("無法載入成員航班紀錄。"))});return()=>{alive=false;controller.abort()};
 },[selected?.id,revision]);
 const years=[...new Set((flights??[]).map(f=>f.date.slice(0,4)))].sort().reverse();
 const matches=(flights??[]).filter(f=>(year==='all'||f.date.slice(0,4)===year)&&(month==='all'||f.date.slice(5,7)===month));
 const slice=paginateItems(matches,page);
 return <section className="card admin-card admin-history"><h2>{uiText("成員航班紀錄")}</h2><small>{uiText("僅管理員可見 · 唯讀")}</small>
 <label>{uiText("成員")}<select aria-label={uiText("選擇成員航班紀錄")} value={selected?member:''} onChange={e=>{setMember(e.target.value);setFlights(null);setError('');setYear('all');setMonth('all');setPage(1)}}><option value="">{uiText("選擇成員")}</option>{active.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}</select></label>
 {selected&&<><div className="admin-history-controls"><label>{uiText("年度")}<select value={year} onChange={e=>{setYear(e.target.value);setPage(1)}}><option value="all">{uiText("歷年")}</option>{years.map(y=><option key={y}>{y}</option>)}</select></label><label>{uiText("月份")}<select value={month} onChange={e=>{setMonth(e.target.value);setPage(1)}}><option value="all">{uiText("全部月份")}</option>{Array.from({length:12},(_,i)=>String(i+1).padStart(2,'0')).map(m=><option key={m} value={m}>{Number(m)} {auditText("月"," month")}</option>)}</select></label><button type="button" onClick={()=>setRevision(n=>n+1)}>{uiText("重新載入紀錄")}</button></div>
 {error?<p role="alert">{uiText(error)}</p>:!flights?<p role="status">{uiText("正在載入航班紀錄…")}</p>:<><p>{auditText("共 ","Total: ")}{matches.length} {auditText("班已完成航班"," completed flights")}</p>{slice.items.map(f=><FlightCard key={f.id} flight={f} airports={airports}/>)}{!matches.length&&<p className="empty">{uiText("沒有符合條件的航班。")}</p>}<PaginationControls slice={slice} onPageChange={setPage} label={uiText("成員航班紀錄分頁")}/></>}
 </>}
 </section>;
}
