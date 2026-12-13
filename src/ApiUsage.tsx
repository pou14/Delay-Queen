import {useEffect, useState} from 'react';
import {localizeServiceMessage} from './localization';

type Breakdown = {owner_id: string; label: string; requests: number}[];
type Historic = {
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
  reconciliation_status: string;
  reconciliation_at: number | null;
  usage_checks: number;
  requests: number;
  remaining: number;
  request_limit: number;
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

function warning(used: number, limit: number) {
  if (!limit) return '';
  const percentage = used / limit;
  return percentage >= 0.95 ? '95%' : percentage >= 0.9 ? '90%' : percentage >= 0.75 ? '75%' : '';
}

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

function BreakdownList({users}: {users: Breakdown}) {
  return (
    <details>
      <summary>依成員檢視用量</summary>
      {users.length ? <ul>{users.map(user => <li key={user.owner_id}>{user.label}：{user.requests} 次要求</li>)}</ul> : <p>尚無要求紀錄。</p>}
    </details>
  );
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

  async function disable(provider: string) {
    if (!confirm(`確定要停止 ${provider} 的外部要求嗎？`)) return;
    try {
      const response = await fetch(`/api/admin/providers/${provider}/disable`, {method: 'POST'});
      if (!response.ok) throw Error();
      load();
    } catch {
      setError(true);
    }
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

  const historical = usage.aerodatabox;
  const flightAwareWarning = warning(usage.reserved_dollars, usage.cost_ceiling_dollars) || warning(usage.requests, usage.request_limit);
  const aeroDataBoxWarning = warning(historical.units, historical.unit_limit) || warning(historical.requests, historical.request_limit);
  return (
    <section className="card admin-card admin-usage">
      <h2>航班 API 用量</h2>
      <div className="admin-usage-grid">
      <div className="admin-provider">
      <h3>FlightAware</h3>
      <p>{usage.requests} 次要求已保留 · 本期剩餘 {usage.remaining}/{usage.request_limit} 次</p>
      <p>預估保留費用：${usage.reserved_dollars.toFixed(3)} / ${usage.cost_ceiling_dollars.toFixed(2)} 美元 · 全域上限 800 次與 $4 美元</p>
      <p>帳戶用量：{status(usage.reconciliation_status)} · {usage.reconciliation_at ? `檢查時間 ${new Date(usage.reconciliation_at).toLocaleString('zh-TW')}` : '尚未檢查'} · 免費用量檢查：{usage.usage_checks} 次</p>
      <button onClick={reconcile}>對帳 FlightAware 用量</button>
      <p>自動檢查：{usage.automatic} 次 · 監控航班：{usage.active_jobs} 班 · 快取命中：{usage.cache_hits} 次</p>
      <p>狀態：{status(usage.monitoring)}{usage.monitoring_reason ? `（${status(usage.monitoring_reason)}）` : ''} · 重設時間：{reset(usage.period_end)} · 緊急開關：{usage.kill_switch ? '已停用' : '可用'}</p>
      {!usage.period_configured ? (
        <p role="alert">執行要求前，必須先驗證帳單週期、價格與近期的全帳戶用量。</p>
      ) : usage.remaining === 0 ? (
        <p role="alert">FlightAware 額度已用完，需等候並設定下一個已驗證週期；仍可手動新增航班。</p>
      ) : flightAwareWarning ? <p role="status">FlightAware 已達有效額度的 {flightAwareWarning}。</p> : null}
      <BreakdownList users={usage.users} />
      <button disabled={usage.kill_switch} onClick={() => void disable('flightaware')}>停用 FlightAware 要求</button>

      </div>
      <div className="admin-provider">
      <h3>AeroDataBox</h3>
      <p>本地已保留 {historical.reserved_requests} 次要求、{historical.reserved_units} 單位；保守計入 {historical.requests} 次要求、{historical.units} 單位（可能重複計算）。可用 {historical.remaining}/{historical.request_limit} 次。</p>
      <p>額度標頭：{status(historical.reconciliation_status)} · {historical.reconciliation_at ? `檢查時間 ${new Date(historical.reconciliation_at).toLocaleString('zh-TW')}` : '尚未檢查'}</p>
      {historical.quota && (
        <>
          <p>
            要求額度 {historical.quota.request_remaining ?? '—'}/{historical.quota.request_limit ?? '—'} ·
            {' '}API units {historical.quota.unit_remaining ?? '—'}/{historical.quota.unit_limit ?? '—'} ·
            {' '}免費方案要求 {historical.quota.hard_remaining ?? '—'}/{historical.quota.hard_limit ?? '—'} ·
            {' '}額度驗證到期時間（最早重設）{reset(historical.quota.reset_at)}
          </p>
          {historical.quota.details && <details><summary>檢視上游額度回應標頭與時間</summary><pre>{historical.quota.details}</pre></details>}
          <button disabled={revalidating} onClick={() => void revalidateQuota()}>{revalidating ? '重新驗證中…' : '重新驗證已儲存的額度回應'}</button>
          {approvableQuota && <button disabled={revalidating} onClick={() => void approveStoredQuota()}>核准已驗證的額度資料</button>}
          <p>只會重新檢查資料庫中的原始觀察，不會呼叫 AeroDataBox，也不會修改額度或用量記錄。</p>
        </>
      )}
      <p>全域上限 {historical.request_limit} 次要求與 {historical.unit_limit} units · 快取命中：{historical.cache_hits} 次</p>
      <p>狀態：{status(historical.status)} · 重設時間：{reset(historical.period_end)} · 緊急開關：{historical.kill_switch ? '已停用' : '可用'}</p>
      {!historical.period_configured ? (
        <p role="alert">執行要求前，必須先取得已驗證的目前額度標頭。請先重新驗證已儲存的額度，或在允許時進行初始化。</p>
      ) : historical.remaining === 0 ? (
        <p role="alert">AeroDataBox 額度已用完，需等候並設定下一個已驗證週期；仍可手動新增航班。</p>
      ) : aeroDataBoxWarning ? <p role="status">AeroDataBox 已達有效額度的 {aeroDataBoxWarning}。</p> : null}
      <BreakdownList users={historical.users} />
      <button disabled={historical.kill_switch} onClick={() => void disable('aerodatabox')}>停用 AeroDataBox 要求</button>
      <p>一般歷史航班查詢請使用「新增航班 → 歷史航班」。重新驗證只檢查既有資料；核准會保留原始到期時間。</p>
      {!historical.period_configured && historical.bootstrap_allowed ? <details>
        <summary>核准一次歷史航班額度初始化</summary>
        <p>僅用於實際需要的歷史航班，請勿用於檢查額度更新。這會在明確的伺服器設定允許且自動航班監控暫停時，送出一次真實要求。</p>
        <form onSubmit={bootstrap}>
          <label>航班編號<input required value={number} onChange={event => setNumber(event.target.value.toUpperCase())} /></label>
          <label>當地出發日期<input required type="date" value={date} onChange={event => setDate(event.target.value)} /></label>
          <label>已使用的外部要求數<input required type="number" min="0" value={externalRequests} onChange={event => setExternalRequests(event.target.value)} /></label>
          <label>已使用的外部 units<input required type="number" min="0" value={externalUnits} onChange={event => setExternalUnits(event.target.value)} /></label>
          <button>核准一次要求</button>
        </form>
      </details> : <p>{historical.period_configured?'額度已設定，無需初始化。':'初始化目前未開放；不會送出要求。'}</p>}
      </div>
      </div>
      {notice && <p className="admin-usage-notice" role="status">{notice}</p>}
      <p><small>緊急開關會停止新的要求，但不會取消已開始的要求。請分別向服務供應商核對帳戶及外部用量。</small></p>
    </section>
  );
}
