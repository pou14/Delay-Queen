import {useEffect, useState} from 'react';
import {localizeServiceMessage} from './localization';

type Breakdown = {owner_id:string;label:string;requests:number;manual_requests?:number;automatic_requests?:number;units?:number}[];
type Historic = {
  config_enabled?:boolean; verification_state?:'verified'|'expired'|'unverified'; consumption_ratio?:number|null; external_requests?:number|null; external_units?:number|null; recorded_requests?:number;recorded_units?:number;unit_buffer?:number|null;
  warning_level?: number;
  reconciliation_status: string;
  reconciliation_at: number | null;
  quota?: {request_limit: number | null; request_remaining: number | null; unit_limit: number | null; unit_remaining: number | null; hard_limit: number | null; hard_remaining: number | null; reset_at: number | null; details: string} | null;
  requests: number;
  remaining: number;
  request_limit: number;
  units: number;
  unit_limit: number;
  units_remaining: number;
  cache_hits: number;
  status: string;
  kill_switch: boolean;
  period_configured: boolean;
  bootstrap_allowed: boolean;
  reserved_requests: number;
  reserved_units: number;
  period_end: number | null;
  users: Breakdown;
};
type Usage = {
  config_enabled?:boolean;provider_selected?:boolean;manual_authorized?:boolean;automatic_enabled?:boolean;consumption_ratio?:number|null;recorded_requests?:number;recorded_dollars?:number;local_requests?:number;external_requests?:number|null;external_dollars?:number|null;reported_requests?:number|null;reported_dollars?:number|null;period_start?:number|null;
  warning_level?: number;
  reconciliation_status: string;
  reconciliation_at: number | null;
  usage_checks: number;
  requests: number;
  remaining: number;
  request_limit: number;
  flight_request_limit?: number;
  reserved_dollars: number;
  reserved_result_sets: number;
  cache_hits: number;
  last_request: number | null;
  monitoring: string;
  monitoring_reason?: string;
  cost_ceiling_dollars: number;
  active_jobs: number;
  automatic: number;
  kill_switch: boolean;
  period_configured: boolean;
  period_end: number | null;
  users: Breakdown;
  aerodatabox: Historic;
};


function reset(end: number | null) {
  return end ? new Date(end).toLocaleString('zh-TW') : '尚未設定';
}

function status(value: string) {
  const labels: Record<string, string> = {
    active: '監控中',
    disabled: '已停用',
    enabled: '已啟用',
    'not configured': '尚未設定',
    paused: '已暫停',
    'quota headers required': '需要已驗證的額度標頭',
    'verified headers': '標頭已驗證',
    'verified quota headers required': '需要已驗證的額度標頭',
    configured: '已設定',
    verified: '已驗證',
    'usage check required': '需要檢查使用量',
    automatic_disabled: '自動監控已關閉',
    provider_not_live: '自動監控僅支援 FlightAware',
    kill_switch: '緊急開關已停用服務',
    provider_unavailable: '服務或授權設定未就緒',
    budget_unverified: '額度設定或近期用量尚未驗證',
    budget_exhausted: '可用額度已用完',
    ready: '監控已就緒',
  };
  return labels[value] ?? value;
}

type ProviderSummary={configured:boolean;enabled:boolean;killed:boolean;authorized:boolean;remaining:number;ratio:number|null};
export function providerPresentation(v:ProviderSummary){
 const usable=v.configured&&v.enabled&&!v.killed&&v.authorized;
 const exhausted=usable&&v.remaining<=0;
 const tone=!usable||v.ratio===null?'neutral':exhausted?'exhausted':v.ratio>=.9?'high':v.ratio>=.8?'warning':'normal';
 return {usable,exhausted,tone,percent:v.ratio===null?null:Math.max(0,Math.min(100,v.ratio*100))};
}
function Progress({value}:{value:ReturnType<typeof providerPresentation>}) {
 return <div className={`usage-progress usage-progress-${value.tone}`} role="progressbar" aria-label="最嚴格的額度使用比例" aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.tone==='neutral'||value.percent===null?undefined:Math.round(value.percent)} aria-valuetext={value.tone==='neutral'?'尚未確認或暫不可用':`${Math.round(value.percent??0)}%`}><span style={{width:`${value.tone==='neutral'?0:value.percent??0}%`}}/></div>;
}
export function aggregateMembers(flight:Breakdown,historical:Breakdown) {
 const rows=new Map<string,{name:string;manual:number;automatic:number;other:number;historical:number;units:number}>();
 for(const x of flight){const manual=x.manual_requests??0,automatic=x.automatic_requests??0;rows.set(x.owner_id,{name:x.label,manual,automatic,other:Math.max(0,x.requests-manual-automatic),historical:0,units:0})}
 for(const x of historical){const row=rows.get(x.owner_id)??{name:x.label,manual:0,automatic:0,other:0,historical:0,units:0};row.historical+=x.requests;row.units+=x.units??0;rows.set(x.owner_id,row)}
 return rows;
}
function MemberUsage({flight,historical}:{flight:Breakdown;historical:Breakdown}) {
 const rows=aggregateMembers(flight,historical);
 return <details className="usage-members"><summary>依成員檢視用量</summary><p>每分鐘 3 次 · 每 10 分鐘 10 次；只計新的手動外部要求。快取命中不另計。FlightAware 按可用週期顯示；週期未設定時顯示所有本地紀錄。AeroDataBox 顯示保守查詢期間。</p>{rows.size?<div className="usage-table-wrap"><table><thead><tr><th>成員</th><th>手動</th><th>自動監控</th><th>其他</th><th>歷史查詢</th><th>單位</th></tr></thead><tbody>{[...rows.entries()].map(([id,row])=><tr key={id}><th scope="row">{row.name}</th><td>{row.manual}</td><td>{row.automatic}</td><td>{row.other}</td><td>{row.historical}</td><td>{row.units}</td></tr>)}</tbody></table></div>:<p>尚無可歸屬的要求紀錄。</p>}<small>AeroDataBox 的歷史保留紀錄包含初始化，無法區分種類；不將帳戶外部用量、對帳或快取命中歸屬給成員。</small></details>;
}

export function ApiUsage() {
  const [usage, setUsage] = useState<Usage | null>(null);
  const [error, setError] = useState(false);
  const [notice, setNotice] = useState('');
  const [number, setNumber] = useState('');
  const [date, setDate] = useState('');
  const [externalRequests, setExternalRequests] = useState('0');
  const [externalUnits, setExternalUnits] = useState('0');
  const [revalidating, setRevalidating] = useState(false);
  const [approvableQuota, setApprovableQuota] = useState<string | null>(null);

  function load() {
    fetch('/api/admin/usage')
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(setUsage)
      .catch(() => setError(true));
  }
  useEffect(load, []);

  const [changingProvider,setChangingProvider]=useState(false);
  async function changeProvider(provider:string,killed:boolean){
    if(changingProvider||!confirm(killed?`確定解除 ${provider} 緊急停用？原有額度與授權限制仍然有效。`:`確定停止 ${provider} 的新外部要求？`))return;
    setChangingProvider(true);
    try{
      const response=await fetch(`/api/admin/providers/${provider}/${killed?'enable':'disable'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:'RESUME PROVIDER'})});
      if(!response.ok)throw Error();
      const updated=await fetch('/api/admin/usage',{cache:'no-store'});
      if(!updated.ok)throw Error();
      setUsage(await updated.json());
      setNotice('服務控制已更新。');
    }catch{setNotice('無法確認服務控制狀態，請重新整理頁面。');}
    finally{setChangingProvider(false);}
  }

  async function reconcile() {
    try {
      const response = await fetch('/api/admin/providers/flightaware/reconcile', {method: 'POST'});
      const value = await response.json();
      if (!response.ok)       throw Error(localizeServiceMessage(value.error || 'FlightAware 用量對帳失敗。'));
      setNotice('FlightAware 用量已完成對帳。');
      load();
    } catch (value) {
      setNotice(value instanceof Error ? localizeServiceMessage(value.message) : 'FlightAware 用量對帳失敗。');
    }
  }

  async function revalidateQuota() {
    if (revalidating) return;
    setRevalidating(true);
    try {
      const response = await fetch('/api/admin/providers/aerodatabox/revalidate', {method: 'POST'});
      const value = await response.json() as {observation?: {observation_id: string; original_valid: boolean; revalidation_valid: boolean; reasons: string[]}};
      if (!response.ok || !value.observation) throw Error();
      setApprovableQuota(value.observation.revalidation_valid && !value.observation.original_valid ? value.observation.observation_id : null);
      const reasons = value.observation.reasons.join(', ');
      setNotice(value.observation.revalidation_valid
        ? '儲存的 AeroDataBox 標頭格式通過重新檢查；此操作未變更額度授權。'
        : `儲存的 AeroDataBox 額度回應仍無法驗證，要求維持封鎖。原因：${reasons || 'quota headers unavailable'}`);
    } catch {
      setNotice('無法重新驗證儲存的 AeroDataBox 額度回應。');
    } finally {
      setRevalidating(false);
    }
  }

  async function approveStoredQuota() {
    if (!approvableQuota || !window.confirm('確認採用這筆已儲存的額度資料？原始時間與用量紀錄將保留，提供者仍須另行啟用。')) return;
    setRevalidating(true);
    try {
      const response = await fetch('/api/admin/providers/aerodatabox/approve-revalidation', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({observation_id: approvableQuota, confirm: 'APPROVE STORED QUOTA'})});
      if (!response.ok) throw Error();
      setApprovableQuota(null);
      setNotice('已記錄管理員核准；原始觀察與額度到期時間維持不變。');
      load();
    } catch { setNotice('無法核准額度資料；請重新驗證。'); }
    finally { setRevalidating(false); }
  }

  async function bootstrap(event: React.FormEvent) {
    event.preventDefault();
    if (!confirm('確定要核准一次 AeroDataBox 歷史航班要求嗎？這會使用額度，且無法復原。')) return;
    try {
      const response = await fetch('/api/admin/providers/aerodatabox/bootstrap', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          number,
          date,
          external_requests: Number(externalRequests),
          external_units: Number(externalUnits),
          confirm: 'APPROVE ONE AERODATABOX REQUEST',
        }),
      });
      const value = await response.json();
      if (!response.ok) throw Error(localizeServiceMessage(value.error || '歷史航班查詢失敗。'));
      setNotice(`${value.message} 上游 HTTP ${value.provider_http_status ?? '—'} · ${value.request_duration_ms ?? '—'} ms · Date ${value.response_date ?? '未提供'}。請在新增航班介面搜尋相同航班編號與日期，以使用快取結果。`);
      load();
    } catch (value) {
      setNotice(value instanceof Error ? localizeServiceMessage(value.message) : '歷史航班查詢失敗。');
      load();
    }
  }

  if (error) return <section className="card admin-card"><h2>航班 API 用量</h2><p role="alert">無法載入 API 用量資料。</p></section>;
  if (!usage) return <section className="card admin-card"><h2>航班 API 用量</h2><p role="status">正在載入…</p></section>;

  const historical=usage.aerodatabox;
  const fa=providerPresentation({configured:usage.period_configured,enabled:!!usage.config_enabled&&!!usage.provider_selected,killed:usage.kill_switch,authorized:!!usage.manual_authorized,remaining:usage.remaining,ratio:usage.consumption_ratio??null});
  const adb=providerPresentation({configured:historical.period_configured,enabled:!!historical.config_enabled,killed:historical.kill_switch,authorized:historical.status==='configured',remaining:historical.remaining,ratio:historical.consumption_ratio??null});
  return <section className="card admin-card admin-usage"><h2>航班 API 用量</h2><p>查看保守計入的用量與可使用的額度；即時頻率限制仍適用。</p>
   <div className="admin-usage-grid">
    <section className="admin-provider"><div className="usage-card-heading"><div><h3>FlightAware</h3><p>即將出發 · 自動航班監控</p></div><span className="usage-state">{fa.usable?(fa.exhausted?'額度已用完':'可查詢'):'暫不可用'}</span></div>
     <div className="usage-allowance"><small>目前可用查詢</small><strong>{fa.usable?`${usage.remaining} 次`:'暫不可用'}</strong></div><Progress value={fa}/>
     {usage.period_configured?<p>保守計入 {usage.requests} 次 · 已設定上限 {usage.request_limit} 次</p>:<p>本地累積保留 {usage.recorded_requests??0} 次；尚未驗證可用週期。</p>}
     <p>保守估計 ${usage.period_configured?usage.reserved_dollars.toFixed(3):(usage.recorded_dollars??0).toFixed(3)} · 設定上限 {usage.cost_ceiling_dollars>0?`$${usage.cost_ceiling_dollars.toFixed(2)}`:'尚未設定'}</p><p>航班要求設定上限：{usage.flight_request_limit?`${usage.flight_request_limit} 次`:'尚未設定'}；應用安全上限最多 800 次 · $4。</p>
     <button disabled={changingProvider} onClick={()=>void changeProvider('flightaware',usage.kill_switch)}>{usage.kill_switch?'解除緊急停用':'緊急停用'}</button><dl className="usage-facts"><div><dt>伺服器設定</dt><dd>{usage.config_enabled?'已啟用':'已停用'}</dd></div><div><dt>查詢來源</dt><dd>{usage.provider_selected?'FlightAware':'其他或測試模式'}</dd></div><div><dt>緊急停用</dt><dd>{usage.kill_switch?'已啟用':'未啟用'}</dd></div><div><dt>額度驗證</dt><dd>{usage.period_configured?'已確認':'尚未確認'}</dd></div><div><dt>帳單週期結束</dt><dd>{usage.period_configured?reset(usage.period_end):'尚未確認'}</dd></div><div><dt>連線狀態</dt><dd>查詢時確認</dd></div><div><dt>自動監控</dt><dd>{usage.automatic_enabled?status(usage.monitoring):'已關閉'}</dd></div></dl>
     {!usage.period_configured?<p role="alert">執行要求前，必須先驗證帳單週期、價格與近期的全帳戶用量。</p>:usage.kill_switch?<p>緊急停用已啟用，新的要求已暫停。</p>:!usage.config_enabled||!usage.provider_selected?<p>伺服器目前未啟用 FlightAware；已保留的用量仍會計入。</p>:!usage.manual_authorized?<p>授權設定尚未就緒，請檢查管理員設定。</p>:fa.exhausted?<p role="alert">可用額度已用完；仍可手動新增航班。</p>:usage.warning_level?<p role="status">有效額度已使用達 {usage.warning_level}%。</p>:null}
    </section>
    <section className="admin-provider"><div className="usage-card-heading"><div><h3>AeroDataBox</h3><p>歷史航班查詢</p></div><span className="usage-state">{adb.usable?(adb.exhausted?'額度已用完':'可查詢'):'暫不可用'}</span></div>
     <div className="usage-allowance"><small>目前可用查詢</small><strong>{adb.usable?`${historical.remaining} 次`:'暫不可用'}</strong></div><Progress value={adb}/>
     <p>保守查詢期間計入 {historical.requests} 次 · 已設定上限 {historical.request_limit?`${historical.request_limit} 次`:'尚未設定'}</p><p>所有週期本地保留 {historical.recorded_requests??0} 次 · {historical.recorded_units??0} 單位</p><p>保守計入 {historical.units} 單位 · 已設定上限 {historical.unit_limit?`${historical.unit_limit} 單位`:'尚未設定'}</p><p>安全緩衝：{historical.unit_buffer===null||historical.unit_buffer===undefined?'尚未確認':`${historical.unit_buffer} 單位`}；設定上限最多 380 單位。</p>
     <button disabled={changingProvider} onClick={()=>void changeProvider('aerodatabox',historical.kill_switch)}>{historical.kill_switch?'解除緊急停用':'緊急停用'}</button><dl className="usage-facts"><div><dt>伺服器設定</dt><dd>{historical.config_enabled?'已啟用':'已停用'}</dd></div><div><dt>緊急停用</dt><dd>{historical.kill_switch?'已啟用':'未啟用'}</dd></div><div><dt>額度驗證</dt><dd>{historical.period_configured?'已確認':historical.verification_state==='expired'?'已過期':'尚未確認'}</dd></div><div><dt>連線狀態</dt><dd>查詢時確認</dd></div><div><dt>驗證到期</dt><dd>{historical.period_configured?reset(historical.period_end):'尚未確認'}</dd></div></dl>
     {!historical.period_configured?<p role="alert">{historical.verification_state==='expired'?'已儲存的額度驗證已過期。':'執行要求前，必須先取得已驗證的目前額度標頭。'}請先重新驗證已儲存的額度，或在允許時進行初始化。</p>:historical.kill_switch?<p>緊急停用已啟用，新的要求已暫停。</p>:!historical.config_enabled?<p>伺服器目前未啟用 AeroDataBox；已保留的用量仍會計入。</p>:historical.status!=='configured'?<p>服務或授權設定尚未就緒。</p>:adb.exhausted?<p role="alert">可用額度已用完；仍可手動新增航班。</p>:historical.warning_level?<p role="status">有效額度已使用達 {historical.warning_level}%。</p>:null}
    </section>
   </div>
   <section className="usage-controls"><h3>管理操作</h3><p>對帳 FlightAware 會聯絡服務商；額度重新驗證只讀取本機已儲存資料。緊急停用不會取消已開始的要求。</p><div className="usage-control-buttons"><button onClick={reconcile}>對帳 FlightAware 用量</button><button disabled={revalidating||!historical.quota} onClick={()=>void revalidateQuota()}>{revalidating?'重新驗證中…':'重新驗證 AeroDataBox 額度'}</button>{approvableQuota&&<button disabled={revalidating} onClick={()=>void approveStoredQuota()}>核准已驗證的額度資料</button>}</div><small>解除緊急停用不會略過伺服器設定、授權或額度限制。</small></section>
   <MemberUsage flight={usage.users} historical={historical.users}/>
   <details className="usage-technical"><summary>進階設定與技術資訊</summary><h3>FlightAware</h3><p>本週期本地保留 {usage.local_requests??0} 次 · 所有週期本地保留 {usage.recorded_requests??0} 次 · 外部要求 {usage.external_requests??'尚未設定'} 次 · 外部費用 {usage.external_dollars===null||usage.external_dollars===undefined?'尚未設定':`$${usage.external_dollars.toFixed(3)}`}</p><p>服務商已報告 {usage.reported_requests??'尚未確認'} 次 · 已報告費用 {usage.reported_dollars===null||usage.reported_dollars===undefined?'尚未確認':`$${usage.reported_dollars.toFixed(3)}`} · 週期開始 {reset(usage.period_start??null)} · 結束 {reset(usage.period_end)}</p><p>結果集 {usage.reserved_result_sets} · 快取命中 {usage.cache_hits} · 對帳次數 {usage.usage_checks} · 最後對帳 {reset(usage.reconciliation_at)} · 自動要求 {usage.automatic} · 監控中 {usage.active_jobs} 班 · {status(usage.monitoring_reason??'paused')}</p>
    <h3>AeroDataBox</h3><p>本期本地保留 {historical.reserved_requests} 次、{historical.reserved_units} 單位 · 所有週期本地保留 {historical.recorded_requests??0} 次、{historical.recorded_units??0} 單位 · 外部 {historical.external_requests??'尚未設定'} 次、{historical.external_units??'尚未設定'} 單位 · 快取命中 {historical.cache_hits} · 最後觀察 {reset(historical.reconciliation_at)}</p>{historical.quota&&<><p>要求餘額 {historical.quota.request_remaining??'—'}/{historical.quota.request_limit??'—'} · 單位餘額 {historical.quota.unit_remaining??'—'}/{historical.quota.unit_limit??'—'} · 免費方案要求 {historical.quota.hard_remaining??'—'}/{historical.quota.hard_limit??'—'} · 最早重設 {reset(historical.quota.reset_at)}</p>{historical.quota.details&&<details><summary>檢視上游額度回應標頭與時間</summary><pre>{historical.quota.details}</pre></details>}</>}
    <p>一般歷史航班查詢請使用「新增航班 → 歷史航班」。重新驗證只檢查既有資料；核准保留原始到期時間。</p>{!historical.period_configured&&historical.bootstrap_allowed?<details><summary>核准一次歷史航班額度初始化</summary><p>只用於實際需要的歷史航班；核准後會送出一次真實要求並使用額度。</p><form onSubmit={bootstrap}><label>航班編號<input required value={number} onChange={event=>setNumber(event.target.value.toUpperCase())}/></label><label>當地出發日期<input required type="date" value={date} onChange={event=>setDate(event.target.value)}/></label><label>已使用的外部要求數<input required type="number" min="0" value={externalRequests} onChange={event=>setExternalRequests(event.target.value)}/></label><label>已使用的外部 units<input required type="number" min="0" value={externalUnits} onChange={event=>setExternalUnits(event.target.value)}/></label><button>核准一次要求</button></form></details>:<p>{historical.period_configured?'額度已設定，無需初始化。':'初始化目前未開放；不會送出要求。'}</p>}
   </details>{notice&&<p className="admin-usage-notice" role="status">{notice}</p>}
  </section>;
}
