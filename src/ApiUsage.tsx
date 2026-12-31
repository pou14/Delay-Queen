import {auditText} from './ui-text';
import {uiText,uiLocale} from './ui-text';
import {useEffect, useState} from 'react';
import {displayServiceMessage as localizeServiceMessage} from './ui-text';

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
  reported_free_calls?:number|null;reported_total_calls?:number|null;reported_discounted_dollars?:number|null;breakdown_verified?:boolean;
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
  return end ? new Date(end).toLocaleString(uiLocale()) : uiText("尚未設定");
}

function status(value: string) {
  const labels: Record<string, string> = {
    active: uiText("監控中"),
    disabled: uiText("已停用"),
    enabled: uiText("已啟用"),
    'not configured': uiText("尚未設定"),
    paused: uiText("已暫停"),
    'quota headers required': uiText("需要已驗證的額度標頭"),
    'verified headers': uiText("標頭已驗證"),
    'verified quota headers required': uiText("需要已驗證的額度標頭"),
    configured: uiText("已設定"),
    verified: uiText("已驗證"),
    'usage check required': uiText("需要檢查使用量"),
    automatic_disabled: uiText("自動監控已關閉"),
    provider_not_live: uiText("自動監控僅支援 FlightAware"),
    kill_switch: uiText("緊急開關已停用服務"),
    provider_unavailable: uiText("服務或授權設定未就緒"),
    budget_unverified: uiText("額度設定或近期用量尚未驗證"),
    budget_exhausted: uiText("可用額度已用完"),
    ready: uiText("監控已就緒"),
  };
  return uiText(labels[value] ?? value);
}

type ProviderSummary={configured:boolean;enabled:boolean;killed:boolean;authorized:boolean;remaining:number;ratio:number|null};
export function providerPresentation(v:ProviderSummary){
 const usable=v.configured&&v.enabled&&!v.killed&&v.authorized;
 const exhausted=usable&&v.remaining<=0;
 const tone=!usable||v.ratio===null?'neutral':exhausted?'exhausted':v.ratio>=.9?'high':v.ratio>=.8?'warning':'normal';
 return {usable,exhausted,tone,percent:v.ratio===null?null:Math.max(0,Math.min(100,v.ratio*100))};
}
function Progress({value}:{value:ReturnType<typeof providerPresentation>}) {
 return <div className={`usage-progress usage-progress-${value.tone}`} role="progressbar" aria-label={uiText("最嚴格的額度使用比例")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={value.tone==='neutral'||value.percent===null?undefined:Math.round(value.percent)} aria-valuetext={value.tone==='neutral'?uiText("尚未確認或暫不可用"):`${Math.round(value.percent??0)}%`}><span style={{width:`${value.tone==='neutral'?0:value.percent??0}%`}}/></div>;
}
export function aggregateMembers(flight:Breakdown,historical:Breakdown) {
 const rows=new Map<string,{name:string;manual:number;automatic:number;other:number;historical:number;units:number}>();
 for(const x of flight){const manual=x.manual_requests??0,automatic=x.automatic_requests??0;rows.set(x.owner_id,{name:x.label,manual,automatic,other:Math.max(0,x.requests-manual-automatic),historical:0,units:0})}
 for(const x of historical){const row=rows.get(x.owner_id)??{name:x.label,manual:0,automatic:0,other:0,historical:0,units:0};row.historical+=x.requests;row.units+=x.units??0;rows.set(x.owner_id,row)}
 return rows;
}
function MemberUsage({flight,historical}:{flight:Breakdown;historical:Breakdown}) {
 const rows=aggregateMembers(flight,historical);
 return <details className="usage-members"><summary>{uiText("依成員檢視用量")}</summary><p>{auditText("每分鐘 3 次 · 每 10 分鐘 10 次；只計新的手動外部要求。快取命中不另計。FlightAware 按可用週期顯示；週期未設定時顯示所有本地紀錄。AeroDataBox 顯示保守查詢期間。","3 per minute · 10 per 10 minutes. Only new manual external requests count. Cache hits do not count. FlightAware uses the available billing period, or all local records if unset. AeroDataBox uses a conservative lookup period.")}</p>{rows.size?<div className="usage-table-wrap"><table><thead><tr><th>{uiText("成員")}</th><th>{uiText("手動")}</th><th>{uiText("自動監控")}</th><th>{uiText("其他")}</th><th>{auditText("歷史查詢","Historical lookup")}</th><th>{uiText("單位")}</th></tr></thead><tbody>{[...rows.entries()].map(([id,row])=><tr key={id}><th scope="row">{row.name}</th><td>{row.manual}</td><td>{row.automatic}</td><td>{row.other}</td><td>{row.historical}</td><td>{row.units}</td></tr>)}</tbody></table></div>:<p>{auditText("尚無可歸屬的要求紀錄。","No attributable requests.")}</p>}<small>{auditText("AeroDataBox 的歷史保留紀錄包含初始化，無法區分種類；不將帳戶外部用量、對帳或快取命中歸屬給成員。","Historical AeroDataBox reservations include initialization and cannot be separated by type. External account usage, reconciliation and cache hits are not attributed to members.")}</small></details>;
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
    fetch('/api/admin/usage',{cache:'no-store'})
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
    if(changingProvider||!confirm(killed?auditText(`確定解除 ${provider} 緊急停用？原有額度與授權限制仍然有效。`,`Resume ${provider}? Existing quota and authorization limits still apply.`):auditText(`確定停止 ${provider} 的新外部要求？`,`Stop new external requests to ${provider}?`)))return;
    setChangingProvider(true);
    try{
      const response=await fetch(`/api/admin/providers/${provider}/${killed?'enable':'disable'}`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({confirm:'RESUME PROVIDER'})});
      if(!response.ok)throw Error();
      const updated=await fetch('/api/admin/usage',{cache:'no-store'});
      if(!updated.ok)throw Error();
      setUsage(await updated.json());
      setNotice(uiText("服務控制已更新。"));
    }catch{setNotice(uiText("無法確認服務控制狀態，請重新整理頁面。"));}
    finally{setChangingProvider(false);}
  }

  const [reconciling,setReconciling]=useState(false);
  async function reconcile() {
    if(reconciling)return;setReconciling(true);
    try {
      const response = await fetch('/api/admin/providers/flightaware/reconcile', {method: 'POST'});
      const value = await response.json();
      if (!response.ok)       throw Error(localizeServiceMessage(value.error || uiText("FlightAware 用量對帳失敗。")));
      setNotice(uiText("FlightAware 用量已完成對帳。"));
      load();
    } catch (value) {
      setNotice(value instanceof Error ? localizeServiceMessage(value.message) : uiText("FlightAware 用量對帳失敗。"));
    }finally{setReconciling(false)}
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
        ? auditText("儲存的 AeroDataBox 標頭格式通過重新檢查；此操作未變更額度授權。","Stored AeroDataBox headers passed revalidation; quota authorization was not changed.")
        : `儲存的 AeroDataBox 額度回應仍無法驗證，要求維持封鎖。原因：${reasons || 'quota headers unavailable'}`);
    } catch {
      setNotice(auditText("無法重新驗證儲存的 AeroDataBox 額度回應。","Unable to revalidate stored AeroDataBox quota response."));
    } finally {
      setRevalidating(false);
    }
  }

  async function approveStoredQuota() {
    if (!approvableQuota || !window.confirm(auditText("確認採用這筆已儲存的額度資料？原始時間與用量紀錄將保留，提供者仍須另行啟用。","Approve this stored quota data? Original timestamps and usage records will be preserved. The provider must still be enabled separately."))) return;
    setRevalidating(true);
    try {
      const response = await fetch('/api/admin/providers/aerodatabox/approve-revalidation', {method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({observation_id: approvableQuota, confirm: 'APPROVE STORED QUOTA'})});
      if (!response.ok) throw Error();
      setApprovableQuota(null);
      setNotice(auditText("已記錄管理員核准；原始觀察與額度到期時間維持不變。","Admin approval recorded; original observation and quota expiration are unchanged."));
      load();
    } catch { setNotice(auditText("無法核准額度資料；請重新驗證。","Unable to approve quota data. Revalidate first.")); }
    finally { setRevalidating(false); }
  }

  async function bootstrap(event: React.FormEvent) {
    event.preventDefault();
    if (!confirm(auditText("確定要核准一次 AeroDataBox 歷史航班要求嗎？這會使用額度，且無法復原。","Approve one AeroDataBox historical request? This consumes quota and cannot be undone."))) return;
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
      if (!response.ok) throw Error(localizeServiceMessage(value.error || uiText("歷史航班查詢失敗。")));
      setNotice(`${value.message} 上游 HTTP ${value.provider_http_status ?? '—'} · ${value.request_duration_ms ?? '—'} ms · Date ${value.response_date ?? auditText("未提供","Not provided")}。請在新增航班介面搜尋相同航班編號與日期，以使用快取結果。`);
      load();
    } catch (value) {
      setNotice(value instanceof Error ? localizeServiceMessage(value.message) : uiText("歷史航班查詢失敗。"));
      load();
    }
  }

  if (error) return <section className="card admin-card"><h2>{uiText("航班 API 用量")}</h2><p role="alert">{uiText("無法載入 API 用量資料。")}</p></section>;
  if (!usage) return <section className="card admin-card"><h2>{uiText("航班 API 用量")}</h2><p role="status">{uiText("正在載入…")}</p></section>;

  const historical=usage.aerodatabox;
  const fa=providerPresentation({configured:usage.period_configured,enabled:!!usage.config_enabled&&!!usage.provider_selected,killed:usage.kill_switch,authorized:!!usage.manual_authorized,remaining:usage.remaining,ratio:usage.consumption_ratio??null});
  const adb=providerPresentation({configured:historical.period_configured,enabled:!!historical.config_enabled,killed:historical.kill_switch,authorized:historical.status==='configured',remaining:historical.remaining,ratio:historical.consumption_ratio??null});
  return <section className="card admin-card admin-usage"><h2>{uiText("航班 API 用量")}</h2><p>{auditText("查看保守計入的用量與可使用的額度；即時頻率限制仍適用。","View conservative usage and available quota. Rate limits still apply.")}</p>
   <div className="admin-usage-grid">
    <section className="admin-provider"><div className="usage-card-heading"><div><h3>FlightAware</h3><p>{usage.automatic_enabled?auditText("即將出發 · 自動航班監控","Upcoming flights · Automatic monitoring"):auditText("即將出發 · 手動查詢","Upcoming flights · Manual search")}</p></div><span className="usage-state">{fa.usable?(fa.exhausted?uiText("額度已用完"):uiText("可查詢")):uiText("暫不可用")}</span></div>
     <div className="usage-allowance"><small>{auditText("目前可用航班查詢","Available flight lookups")}</small><strong>{fa.usable?auditText(`${usage.remaining} 次`,`${usage.remaining} requests`):uiText("暫不可用")}</strong></div><Progress value={fa}/>
     {usage.period_configured?<p>{auditText("預算計入航班要求 ","Budgeted flight requests: ")}{usage.requests} {auditText("次 · 已設定上限 "," requests · Configured limit: ")}{usage.request_limit} {auditText("次"," requests")}</p>:<p>{auditText("本地累積保留 ","Local reservations: ")}{usage.recorded_requests??0} {auditText("次；尚未驗證可用週期。"," requests; billing period unverified.")}</p>}
     <p>{auditText("服務商付費要求：","Provider paid requests: ")}{usage.reported_requests??uiText("尚未確認")}{auditText(" · 免費用量查詢："," · Free usage checks: ")}{usage.reported_free_calls??uiText("尚未確認")}</p><p>{auditText("本機用量查詢次數：","Local usage checks: ")}{usage.usage_checks}{auditText("（不計入付費額度）"," (excluded from paid allowance)")}</p>{usage.reported_total_calls!=null&&<p>{auditText("服務商全部 API 要求：","Provider total API calls: ")}{usage.reported_total_calls}</p>}{usage.reported_discounted_dollars!=null&&<p>{auditText("折扣後費用：","Discounted cost: ")}${usage.reported_discounted_dollars.toFixed(3)}</p>}{!usage.breakdown_verified&&<p>{auditText("尚無完整服務商用量明細，暫採保守計數；下次用量同步會自動更新。","Provider breakdown unavailable; conservative counting remains until the next successful sync.")}</p>}
     <p>{auditText("保守估計 $","Conservative estimate: $")}{usage.period_configured?usage.reserved_dollars.toFixed(3):(usage.recorded_dollars??0).toFixed(3)} {auditText("· 設定上限 "," · Configured limit: ")}{usage.cost_ceiling_dollars>0?`$${usage.cost_ceiling_dollars.toFixed(2)}`:uiText("尚未設定")}</p><p>{auditText("航班要求設定上限：","Flight request limit: ")}{usage.flight_request_limit?auditText(`${usage.flight_request_limit} 次`,`${usage.flight_request_limit} requests`):uiText("尚未設定")}{auditText("；應用安全上限最多 800 次 · $4。","; application safety limit: 800 requests · $4.")}</p>
     <button disabled={changingProvider} onClick={()=>void changeProvider('flightaware',usage.kill_switch)}>{usage.kill_switch?uiText("解除緊急停用"):uiText("緊急停用")}</button><dl className="usage-facts"><div><dt>{uiText("伺服器設定")}</dt><dd>{usage.config_enabled?uiText("已啟用"):uiText("已停用")}</dd></div><div><dt>{uiText("查詢來源")}</dt><dd>{usage.provider_selected?'FlightAware':uiText("其他或測試模式")}</dd></div><div><dt>{uiText("緊急停用")}</dt><dd>{usage.kill_switch?uiText("已啟用"):uiText("未啟用")}</dd></div><div><dt>{uiText("額度驗證")}</dt><dd>{usage.period_configured?uiText("已確認"):uiText("尚未確認")}</dd></div><div><dt>{uiText("帳單週期結束")}</dt><dd>{usage.period_configured?reset(usage.period_end):uiText("尚未確認")}</dd></div><div><dt>{uiText("連線狀態")}</dt><dd>{uiText("查詢時確認")}</dd></div><div><dt>{uiText("自動監控")}</dt><dd>{usage.automatic_enabled?status(usage.monitoring):uiText("已關閉")}</dd></div></dl>
     {!usage.period_configured?<p role="alert">{auditText("執行要求前，必須先驗證帳單週期、價格與近期的全帳戶用量。","Verify billing period, pricing and recent account-wide usage before making requests.")}</p>:usage.kill_switch?<p>{uiText("緊急停用已啟用，新的要求已暫停。")}</p>:!usage.config_enabled||!usage.provider_selected?<p>{auditText("伺服器目前未啟用 FlightAware；已保留的用量仍會計入。","FlightAware is disabled on the server; reserved usage still counts.")}</p>:!usage.manual_authorized?<p>{auditText("授權設定尚未就緒，請檢查管理員設定。","Authorization is not ready. Check admin settings.")}</p>:fa.exhausted?<p role="alert">{uiText("可用額度已用完；仍可手動新增航班。")}</p>:usage.warning_level?<p role="status">{auditText("有效額度已使用達 ","Effective quota used: ")}{usage.warning_level}%。</p>:null}
    </section>
    <section className="admin-provider"><div className="usage-card-heading"><div><h3>AeroDataBox</h3><p>{uiText("歷史航班查詢")}</p></div><span className="usage-state">{adb.usable?(adb.exhausted?uiText("額度已用完"):uiText("可查詢")):uiText("暫不可用")}</span></div>
     <div className="usage-allowance"><small>{uiText("目前可用查詢")}</small><strong>{adb.usable?auditText(`${historical.remaining} 次`,`${historical.remaining} requests`):uiText("暫不可用")}</strong></div><Progress value={adb}/>
     <p>{auditText("保守查詢期間計入 ","Conservative period usage: ")}{historical.requests} {auditText("次 · 已設定上限 "," requests · Configured limit: ")}{historical.request_limit?auditText(`${historical.request_limit} 次`,`${historical.request_limit} requests`):uiText("尚未設定")}</p><p>{auditText("所有週期本地保留 ","Local reservations across all periods: ")}{historical.recorded_requests??0} {auditText("次 · "," requests · ")}{historical.recorded_units??0} {auditText("單位"," units")}</p><p>{auditText("保守計入 ","Conservative usage: ")}{historical.units} {auditText("單位 · 已設定上限 "," units · Configured limit: ")}{historical.unit_limit?auditText(`${historical.unit_limit} 單位`,`${historical.unit_limit} units`):uiText("尚未設定")}</p><p>{auditText("安全緩衝：","Safety buffer: ")}{historical.unit_buffer===null||historical.unit_buffer===undefined?uiText("尚未確認"):auditText(`${historical.unit_buffer} 單位`,`${historical.unit_buffer} units`)}{auditText("；設定上限最多 380 單位。","; maximum configured limit: 380 units.")}</p>
     <button disabled={changingProvider} onClick={()=>void changeProvider('aerodatabox',historical.kill_switch)}>{historical.kill_switch?uiText("解除緊急停用"):uiText("緊急停用")}</button><dl className="usage-facts"><div><dt>{uiText("伺服器設定")}</dt><dd>{historical.config_enabled?uiText("已啟用"):uiText("已停用")}</dd></div><div><dt>{uiText("緊急停用")}</dt><dd>{historical.kill_switch?uiText("已啟用"):uiText("未啟用")}</dd></div><div><dt>{uiText("額度驗證")}</dt><dd>{historical.period_configured?uiText("已確認"):historical.verification_state==='expired'?uiText("已過期"):uiText("尚未確認")}</dd></div><div><dt>{uiText("連線狀態")}</dt><dd>{uiText("查詢時確認")}</dd></div><div><dt>{uiText("驗證到期")}</dt><dd>{historical.period_configured?reset(historical.period_end):uiText("尚未確認")}</dd></div></dl>
     {!historical.period_configured?<p role="alert">{historical.verification_state==='expired'?auditText("已儲存的額度驗證已過期。","Stored quota verification expired."):auditText("執行要求前，必須先取得已驗證的目前額度標頭。","Verified current quota headers are required before requests.")}{auditText("請先重新驗證已儲存的額度，或在允許時進行初始化。","Revalidate stored quota or initialize when permitted.")}</p>:historical.kill_switch?<p>{uiText("緊急停用已啟用，新的要求已暫停。")}</p>:!historical.config_enabled?<p>{auditText("伺服器目前未啟用 AeroDataBox；已保留的用量仍會計入。","AeroDataBox is disabled on the server; reserved usage still counts.")}</p>:historical.status!=='configured'?<p>{auditText("服務或授權設定尚未就緒。","Service or authorization is not ready.")}</p>:adb.exhausted?<p role="alert">{uiText("可用額度已用完；仍可手動新增航班。")}</p>:historical.warning_level?<p role="status">{auditText("有效額度已使用達 ","Effective quota used: ")}{historical.warning_level}%。</p>:null}
    </section>
   </div>
   <section className="usage-controls"><h3>{uiText("管理操作")}</h3><p>{auditText("對帳 FlightAware 會聯絡服務商；額度重新驗證只讀取本機已儲存資料。緊急停用不會取消已開始的要求。","FlightAware reconciliation contacts the provider. Quota revalidation reads stored local data only. Emergency stop does not cancel requests already started.")}</p><div className="usage-control-buttons"><button disabled={reconciling} onClick={reconcile}>{uiText("對帳 FlightAware 用量")}</button><button disabled={revalidating||!historical.quota} onClick={()=>void revalidateQuota()}>{revalidating?uiText("重新驗證中…"):uiText("重新驗證 AeroDataBox 額度")}</button>{approvableQuota&&<button disabled={revalidating} onClick={()=>void approveStoredQuota()}>{uiText("核准已驗證的額度資料")}</button>}</div><small>{auditText("解除緊急停用不會略過伺服器設定、授權或額度限制。","Resuming service does not bypass server configuration, authorization or quota limits.")}</small></section>
   <MemberUsage flight={usage.users} historical={historical.users}/>
   <details className="usage-technical"><summary>{uiText("進階設定與技術資訊")}</summary><h3>FlightAware</h3><p>{auditText("本週期本地保留 ","Local reservations this period: ")}{usage.local_requests??0} {auditText("次 · 所有週期本地保留 "," requests · All periods: ")}{usage.recorded_requests??0} {auditText("次 · 外部要求 "," requests · External requests: ")}{usage.external_requests??uiText("尚未設定")} {auditText("次 · 外部費用 "," requests · External cost: ")}{usage.external_dollars===null||usage.external_dollars===undefined?uiText("尚未設定"):`$${usage.external_dollars.toFixed(3)}`}</p><p>{auditText("服務商已報告 ","Provider reported: ")}{usage.reported_requests??uiText("尚未確認")} {auditText("次 · 已報告費用 "," requests · Reported cost: ")}{usage.reported_dollars===null||usage.reported_dollars===undefined?uiText("尚未確認"):`$${usage.reported_dollars.toFixed(3)}`} {auditText("· 週期開始 "," · Period start: ")}{reset(usage.period_start??null)} {auditText("· 結束 "," · End: ")}{reset(usage.period_end)}</p><p>{auditText("結果集 ","Result sets: ")}{usage.reserved_result_sets} {auditText("· 快取命中 "," · Cache hits: ")}{usage.cache_hits} {auditText("· 對帳次數 "," · Reconciliations: ")}{usage.usage_checks} {auditText("· 最後對帳 "," · Last reconciliation: ")}{reset(usage.reconciliation_at)} {auditText("· 自動要求 "," · Automatic requests: ")}{usage.automatic} {auditText("· 監控中 "," · Monitoring: ")}{usage.active_jobs} {auditText("班 · "," flights · ")}{status(usage.monitoring_reason??'paused')}</p>
    <h3>AeroDataBox</h3><p>{auditText("本期本地保留 ","Local reservations this period: ")}{historical.reserved_requests} {auditText("次、"," requests, ")}{historical.reserved_units} {auditText("單位 · 所有週期本地保留 "," units · All periods: ")}{historical.recorded_requests??0} {auditText("次、"," requests, ")}{historical.recorded_units??0} {auditText("單位 · 外部 "," units · External: ")}{historical.external_requests??uiText("尚未設定")} {auditText("次、"," requests, ")}{historical.external_units??uiText("尚未設定")} {auditText("單位 · 快取命中 "," units · Cache hits: ")}{historical.cache_hits} {auditText("· 最後觀察 "," · Last observation: ")}{reset(historical.reconciliation_at)}</p>{historical.quota&&<><p>{auditText("要求餘額 ","Requests remaining: ")}{historical.quota.request_remaining??'—'}/{historical.quota.request_limit??'—'} {auditText("· 單位餘額 "," · Units remaining: ")}{historical.quota.unit_remaining??'—'}/{historical.quota.unit_limit??'—'} {auditText("· 免費方案要求 "," · Free plan requests: ")}{historical.quota.hard_remaining??'—'}/{historical.quota.hard_limit??'—'} {auditText("· 最早重設 "," · Earliest reset: ")}{reset(historical.quota.reset_at)}</p>{historical.quota.details&&<details><summary>{auditText("檢視上游額度回應標頭與時間","View upstream quota headers and timestamps")}</summary><pre>{historical.quota.details}</pre></details>}</>}
    <p>{auditText("一般歷史航班查詢請使用「新增航班 → 歷史航班」。重新驗證只檢查既有資料；核准保留原始到期時間。","For ordinary historical lookups, use Add Flight → Historical Flight. Revalidation checks existing data only; approval preserves the original expiration.")}</p>{!historical.period_configured&&historical.bootstrap_allowed?<details><summary>{auditText("核准一次歷史航班額度初始化","Approve one historical quota initialization request")}</summary><p>{auditText("只用於實際需要的歷史航班；核准後會送出一次真實要求並使用額度。","Use only for a needed historical flight. Approval sends one real request and consumes quota.")}</p><form onSubmit={bootstrap}><label>{uiText("航班編號")}<input required value={number} onChange={event=>setNumber(event.target.value.toUpperCase())}/></label><label>{uiText("當地出發日期")}<input required type="date" value={date} onChange={event=>setDate(event.target.value)}/></label><label>{auditText("已使用的外部要求數","External requests used")}<input required type="number" min="0" value={externalRequests} onChange={event=>setExternalRequests(event.target.value)}/></label><label>{auditText("已使用的外部 units","External units used")}<input required type="number" min="0" value={externalUnits} onChange={event=>setExternalUnits(event.target.value)}/></label><button>{auditText("核准一次要求","Approve one request")}</button></form></details>:<p>{historical.period_configured?auditText("額度已設定，無需初始化。","Quota configured; initialization is unnecessary."):auditText("初始化目前未開放；不會送出要求。","Initialization unavailable; no request will be sent.")}</p>}
   </details>{notice&&<p className="admin-usage-notice" role="status">{notice}</p>}
  </section>;
}
