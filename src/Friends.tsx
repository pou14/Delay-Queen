import {Fragment, useEffect, useLayoutEffect, useRef, useState} from 'react';
import {FlightCard} from './FlightCard';
import {showWinnerJoke} from './leaderboard-copy';
import {PaginationControls, paginateItems} from './Pagination';
import type {AirportInfo, Flight} from './model';

type Shared = {
  name: string;
  year: string;
  development_preview: boolean;
  can_preview_development: boolean;
  flights: Flight[];
};
type Result = {
  id: string;
  name: string;
  avatar: string;
  rank: number;
  value: number;
  waiting: number;
  delayed: number;
  completed: number;
  share_history: boolean;
  can_preview_development?: boolean;
};

export function Friends({compact = false, airports = {}, revision}: {compact?: boolean; airports?: Record<string, AirportInfo>; revision?:unknown}) {
  const [category, setCategory] = useState<'waiting' | 'delayed'>('waiting');
  const [year, setYear] = useState('all');
  const [rows, setRows] = useState<Result[] | null>(null);
  const [leaderboardLoading, setLeaderboardLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedFriend, setSelectedFriend] = useState<Result | null>(null);
  const [shared, setShared] = useState<Shared | null>(null);
  const [sharedLoading, setSharedLoading] = useState(false);
  const [previewDevelopment, setPreviewDevelopment] = useState(false);
  const [sharedPage, setSharedPage] = useState(1);
  const [historyMinHeight, setHistoryMinHeight] = useState(0);
  const historyRegion = useRef<HTMLDivElement>(null);
  const friendListScroll = useRef<number | null>(null);
  const restoreScroll = useRef<number | null>(null);
  const historyRequest = useRef(0);

  useEffect(() => {
    let active = true;
    setLeaderboardLoading(true);
    fetch(`/api/leaderboard?category=${category}&year=${year}`)
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(value => {
        if (!Array.isArray(value.entries)) throw Error();
        if (active) {
          setRows(value.entries);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('無法載入好友排行榜，請稍後再試。');
      })
      .finally(() => {
        if (active) setLeaderboardLoading(false);
      });
    return () => {
      active = false;
    };
  }, [category, year, revision]);

  useEffect(() => {
    if (!selectedFriend) {
      setSharedLoading(false);
      return;
    }
    let active = true;
    const request = ++historyRequest.current;
    setSharedLoading(true);
    const query = new URLSearchParams({year});
    if (previewDevelopment) query.set('preview', 'development');
    fetch(`/api/friends/${selectedFriend.id}/history?${query}`)
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(value => {
        if (active && request === historyRequest.current) {
          setShared(value);
          setSharedPage(current=>paginateItems(value.flights,current).page);
          setError('');
        }
      })
      .catch(() => {
        if (active && request === historyRequest.current) {
          setShared(null);
          setError('此好友的已完成航班紀錄為私人資料或目前無法使用。');
        }
      })
      .finally(() => {
        if (active && request === historyRequest.current) setSharedLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedFriend?.id, year, previewDevelopment, revision]);

  useLayoutEffect(() => {
    if (!selectedFriend) setHistoryMinHeight(0);
    else if (activeShared) {
      const height = historyRegion.current?.scrollHeight ?? 0;
      setHistoryMinHeight(previous => Math.max(previous, height));
    }
    if (restoreScroll.current !== null) {
      window.scrollTo(0, restoreScroll.current);
      restoreScroll.current = null;
    }
    if (!selectedFriend) friendListScroll.current = null;
  }, [selectedFriend, shared, year, previewDevelopment]);

  function closeFriendHistory() {
    restoreScroll.current = friendListScroll.current ?? window.scrollY;
    setSelectedFriend(null);
    setShared(null);
    setPreviewDevelopment(false);
    setSharedPage(1);
  }

  function openFriend(row: Result) {
    if (selectedFriend?.id === row.id) {
      closeFriendHistory();
      return;
    }
    setHistoryMinHeight(0);
    friendListScroll.current ??= window.scrollY;
    restoreScroll.current = window.scrollY;
    setSelectedFriend(row);
    setShared(null);
    setPreviewDevelopment(false);
    setSharedPage(1);
  }

  const max = Math.max(0, ...(rows ?? []).map(row => row.value));
  const currentYear = new Date().getFullYear();
  const activeShared = shared?.year === year && shared.development_preview === previewDevelopment ? shared : null;
  const sharedSlice = activeShared ? paginateItems(activeShared.flights, sharedPage) : null;
  let lastYear = '';

  return (
    <section className="card leaderboard" aria-busy={leaderboardLoading}>
      <div className="kicker">好友俱樂部</div>
      <h2>猜猜誰最倒楣 👑</h2>
      <p>比的不是飛行里程，是誰被浪費最多生命。</p>
      <div className="leaderboard-controls">
        <div className="leaderboard-segments" role="group" aria-label="排行榜分類">
          <button aria-pressed={category === 'waiting'} onClick={() => setCategory('waiting')}>浪費生命</button>
          <button aria-pressed={category === 'delayed'} onClick={() => setCategory('delayed')}>延誤次數</button>
        </div>
        <label>
          年度
          <select aria-label="排行榜年度" value={year} onChange={event => {
            restoreScroll.current = window.scrollY;
            setYear(event.target.value);
            setSharedPage(1);
          }}>
            <option value="all">歷年</option>
            {Array.from({length: currentYear - 1899}, (_, index) => currentYear - index).map(value => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
      </div>
      {error && <p role="alert">{error}</p>}
      {!rows ? (
        <p role="status">正在載入好友排行榜…</p>
      ) : rows.length === 0 ? (
        <p className="empty">目前沒有可顯示的好友排行榜資料。</p>
      ) : (
        <div className="leaderboard-list">
          {rows.slice(0, compact ? 3 : undefined).map(row => {
            const medal = row.value === 0 ? '—' : ['🥇', '🥈', '🥉'][row.rank - 1] || `#${row.rank}`;
            const value = category === 'waiting' ? `${row.value.toLocaleString()} 分鐘` : `${row.value} 次`;
            const selected = selectedFriend?.id === row.id;
            const canOpenHistory = row.share_history || !!row.can_preview_development;
            return (
              <Fragment key={row.id}>
                <button
                  className={`leaderboard-rank${row.rank === 1 && row.value > 0 ? ' is-first' : ''}${selected ? ' is-selected' : ''}`}
                  disabled={!canOpenHistory}
                  onClick={() => openFriend(row)}
                  aria-expanded={selected}
                  aria-label={`${row.name}，已知出發延誤累計 ${row.waiting} 分鐘（未知未計），${row.delayed} 次延誤，${row.completed} 班已完成${canOpenHistory ? '，開啟已完成航班紀錄' : '，紀錄為私人'}`}
                >
                  <span className="rank-medal">{medal}</span>
                  <span className="rank-avatar" aria-hidden="true">{row.avatar || '✈️'}</span>
                  <span className="rank-body">
                    <span className="rank-heading"><strong>{row.name}</strong><b>{value}</b></span>
                    <span className="rank-bar"><span style={{width: `${max ? row.value / max * 100 : 0}%`}} /></span>
                    <small>{row.delayed} 次延誤 · {row.completed} 班已完成{!row.share_history && ' · 航班紀錄未分享'}</small>
                  </span>
                </button>
                {selected && (
                  <div ref={historyRegion} className="friend-history" style={{minHeight: historyMinHeight || undefined}} role="region" aria-label={`${row.name} 已完成航班紀錄`} aria-busy={sharedLoading}>
                    <h3>{row.name} 的已完成航班</h3>
                    {shared?.can_preview_development && (
                      <label className="development-preview-toggle">
                        <input type="checkbox" checked={previewDevelopment} onChange={event => {
                          restoreScroll.current = window.scrollY;
                          setPreviewDevelopment(event.target.checked);
                          setSharedPage(1);
                        }}/>
                        <span>顯示虛構開發航班</span>
                      </label>
                    )}
                    {previewDevelopment && shared?.can_preview_development && (
                      <small className="development-preview-note">僅本人本機預覽；虛構資料不計入排行榜，也不會分享給其他帳號。</small>
                    )}
                    {sharedLoading && !activeShared && <p role="status">正在載入{year === 'all' ? '歷年' : `${year} 年`}航班紀錄…</p>}
                    {activeShared && (
                      <>
                        <p className="friend-history-count">共 {activeShared.flights.length} 班已完成航班{year !== 'all' && ` · ${year} 年`}</p>
                        {sharedSlice?.items.length ? sharedSlice.items.map(flight => {
                          const flightYear = flight.date.slice(0, 4);
                          const showYear = flightYear !== lastYear;
                          lastYear = flightYear;
                          return (
                            <Fragment key={flight.id}>
                              {showYear && <h4 className="flight-year-heading">{flightYear}</h4>}
                              <FlightCard flight={flight} airports={airports}/>
                            </Fragment>
                          );
                        }) : <p className="empty">目前沒有符合條件的已完成航班。</p>}
                        {sharedSlice && <PaginationControls slice={sharedSlice} onPageChange={setSharedPage} label="好友航班紀錄分頁"/>}
                      </>
                    )}
                    <button onClick={closeFriendHistory}>關閉紀錄</button>
                  </div>
                )}
              </Fragment>
            );
          })}
        </div>
      )}
      <small>排行榜包含已完成航班的實際及預估出發延誤；未知延誤不計入。好友只能分享已完成的航班紀錄。</small>{showWinnerJoke(rows)&&<p>第一名請客，反正你也很會等。</p>}
    </section>
  );
}

type Profile = {
  display_name: string;
  avatar: string;
  leaderboard: boolean;
  share_history: boolean;
  requires_confirmation: boolean;
};
const options = [
  ['leaderboard', '參與好友排行榜'],
  ['share_history', '分享已完成航班紀錄'],
] as const;

export function ProfileSettings({onSaved}: {onSaved?: () => void}) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState('');

  useEffect(() => {
    fetch('/api/profile')
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(value => setProfile({...value, ...Object.fromEntries(options.map(([key]) => [key, !!value[key]]))}))
      .catch(() => setMessage('無法載入個人設定。'));
  }, []);

  async function save(event: React.FormEvent) {
    event.preventDefault();
    try {
      const response = await fetch('/api/profile', {
        method: 'PATCH',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify(profile),
      });
      if (!response.ok) throw Error();
      setProfile(value => value ? {...value, requires_confirmation: false} : value);
      setMessage('個人設定已儲存。');
      onSaved?.();
    } catch {
      setMessage('無法儲存個人設定，請稍後再試。');
    }
  }

  return (
    <section className="card profile-settings">
      <div className="settings-header">
        <h1>個人設定</h1>
        <p>即將出發的航班與私人備註不會分享給好友。</p>
      </div>
      {profile ? (
        <form onSubmit={save}>
          {profile.requires_confirmation && (
            <p className="settings-review" role="status">請重新檢視並確認分享設定；目前選擇已保留。</p>
          )}
          <section className="settings-section">
            <h2>個人資料</h2>
            <div className="settings-profile-fields">
              <label>顯示名稱<input maxLength={40} required value={profile.display_name} onChange={event => setProfile({...profile, display_name: event.target.value})} /></label>
              <label>頭像 Emoji（選填）<input maxLength={16} value={profile.avatar} onChange={event => setProfile({...profile, avatar: event.target.value})} /></label>
            </div>
          </section>
          <section className="settings-section">
            <h2>隱私設定</h2>
            <div className="settings-options">
              {options.map(([key, label]) => (
                <label className="settings-option" key={key}>
                  <span className="settings-option-copy">
                    <strong>{label}</strong>
                    <small>{key === 'leaderboard' ? '關閉後，你的名稱與排行資料不會出現在好友排行榜。' : '只分享已完成航班；私人備註與即將出發的航班不會公開。'}</small>
                  </span>
                  <input
                    className="settings-toggle"
                    type="checkbox"
                    role="switch"
                    aria-label={label}
                    checked={profile[key]}
                    onChange={event => setProfile({...profile, [key]: event.target.checked})}
                  />
                </label>
              ))}
            </div>
          </section>
          <div className="settings-footer"><button className="primary">儲存設定</button></div>
        </form>
      ) : <p role="status">正在載入個人設定…</p>}
      {message && <p role="status">{message}</p>}
    </section>
  );
}
