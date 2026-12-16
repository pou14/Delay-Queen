import {Fragment,useEffect,useState} from 'react';
import {showWinnerJoke} from './leaderboard-copy';
import {achievementTiers} from './achievement-levels';
import type {AirportInfo} from './model';

type Result={id:string;name:string;avatar:string;rank:number;value:number|null;waiting:number;delayed:number;completed:number;onTime:number;rate:number|null;average:number|null;longest:number|null;cancelled:number;awards:{id:string;icon:string;name:string;level:number}[]};

export function Friends({compact=false,revision}: {compact?:boolean;airports?:Record<string,AirportInfo>;revision?:unknown}){
 const [category,setCategory]=useState<'waiting'|'rate'>('waiting');
 const [period,setPeriod]=useState('all');
 const [rows,setRows]=useState<Result[]|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState('');
 const [selected,setSelected]=useState<string|null>(null);
 const now=new Date(),year=String(now.getFullYear()),month=`${year}-${String(now.getMonth()+1).padStart(2,'0')}`;
 const query=period==='month'?`year=${year}&month=${month}`:period==='year'?`year=${year}`:`year=${period}`;
 useEffect(()=>{
  const controller=new AbortController();let active=true;
  setLoading(true);
  fetch(`/api/leaderboard?category=${category}&${query}`,{signal:controller.signal,cache:'no-store'}).then(async response=>{
   if(!response.ok)throw Error();const value=await response.json();if(!Array.isArray(value.entries))throw Error();
   if(active){setRows(value.entries);setError('');setSelected(old=>value.entries.some((r:Result)=>r.id===old)?old:null)}
  }).catch(()=>{if(active){setRows(null);setError('無法載入好友排行榜，請稍後再試。')}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;controller.abort()};
 },[category,query,revision]);
 const max=Math.max(0,...(rows??[]).map(r=>r.value??0));
 const changePeriod=(value:string)=>{if(value!==period){setRows(null);setPeriod(value)}};
 const periodLabel=period==='all'?'歷年統計':period==='month'?`${year} 年 ${now.getMonth()+1} 月統計`:`${period==='year'?year:period} 年統計`;
 return <section className="card leaderboard" aria-busy={loading}>
  <div className="kicker">好友俱樂部</div><h2>猜猜誰最倒楣 👑</h2><p>比的不是飛行里程，是誰被浪費最多生命。</p>
  <div className="leaderboard-controls"><div className="leaderboard-segments" role="group" aria-label="排行榜分類"><button aria-pressed={category==='waiting'} onClick={()=>{if(category!=='waiting'){setRows(null);setCategory('waiting')}}}>浪費生命</button><button aria-pressed={category==='rate'} onClick={()=>{if(category!=='rate'){setRows(null);setCategory('rate')}}}>被雷機率</button></div></div>
  <div className="leaderboard-segments friend-periods" role="group" aria-label="統計期間">{[['all','歷年'],['year','今年'],['month','本月']].map(([value,label])=><button key={value} aria-pressed={period===value} onClick={()=>changePeriod(value)}>{label}</button>)}</div>
  <label className="friend-year-filter">其他年度<select aria-label="排行榜年度" value={/^\d{4}$/.test(period)?period:''} onChange={e=>changePeriod(e.target.value||'all')}><option value="">選擇年度</option>{Array.from({length:Math.max(0,now.getFullYear()-1899)},(_,i)=>now.getFullYear()-i).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}{!rows?(!error&&<p role="status">正在載入好友排行榜…</p>):!rows.length?<p className="empty">目前沒有可顯示的好友排行榜資料。</p>:<div className="leaderboard-list">{rows.slice(0,compact?3:undefined).map(row=>{const open=selected===row.id;return <Fragment key={row.id}>
   <button className={`leaderboard-rank${row.rank===1&&(row.value??0)>0?' is-first':''}${open?' is-selected':''}`} aria-expanded={open} aria-label={`${row.name}，已知出發延誤累計 ${row.waiting} 分鐘（未知未計），${row.delayed} 次延誤，${row.completed} 班已完成，開啟飛行統計`} onClick={()=>setSelected(open?null:row.id)}>
    <span className="rank-medal">{(row.value===null||row.rank===0||(category==='waiting'&&row.value===0))?'—':['🥇','🥈','🥉'][row.rank-1]||`#${row.rank}`}</span><span className="rank-avatar" aria-hidden="true">{row.avatar||'✈️'}</span><span className="rank-body"><span className="rank-heading"><strong>{row.name}</strong><b>{row.value===null?'—':category==='waiting'?`${row.value.toLocaleString()} 分鐘`:`${row.value}%`}</b></span><span className="rank-bar"><span style={{width:`${category==='rate'?(row.value??0):max?(row.value??0)/max*100:0}%`}}/></span><small>{row.delayed} 次延誤 · {row.completed} 班已完成</small></span>
   </button>
   {open&&<div className="friend-history friend-summary" role="region" aria-label={`${row.name} 飛行統計`}><h3>{row.name} 的飛行統計</h3><small>{periodLabel}</small>
    <div className="metrics friend-metrics">{[['✈','已完成',row.completed],['☁','延誤',row.delayed],['◷','累積浪費生命',row.rate===null?'—':row.waiting],['✧','準時',row.onTime]].map(([icon,label,n])=><div className="metric card" key={label}><span>{icon}</span><strong>{n}</strong><small>{label}</small></div>)}</div>
    <section className="card"><div className="kicker">好友航班統計</div><h3>看看你到底有多倒楣</h3><div className="summary-grid">{[['☁','被雷機率',row.rate,'%'],['◷','平均浪費生命',row.average,'分鐘'],['⌛','最慘的一次',row.longest,'分鐘'],['✕','白跑一趟',row.cancelled,'班']].map(([icon,label,value,unit])=><div key={label}><span>{icon} {label}</span><strong>{value===null?'—':value} <small>{unit}</small></strong></div>)}</div></section>
      <section className="card friend-recent-section">
        <h3>✨ 最近解鎖的成就</h3>
        {row.awards.length ? (
          <div className="friend-recent-awards">
            {row.awards.slice(0,6).map(award=>{
              const tier=achievementTiers[award.level-1];
              if(!tier)return null;
              return (
                <div
                  key={award.id}
                  className="friend-recent-award"
                  style={{
                    background:tier.background,
                    borderColor:tier.color,
                  }}
                >
                  <span className="friend-recent-icon"
                    aria-hidden="true">{award.icon}</span>
                  <strong>{award.name}</strong>
                  <small style={{color:'#584655'}}>
                    {tier.icon} Lv.{award.level}
                  </small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="empty">尚未解鎖成就。</p>
        )}
      </section>
    <button type="button" onClick={()=>setSelected(null)}>關閉統計</button>
   </div>}
  </Fragment>})}</div>}
  <small>排行榜包含已完成航班的實際及預估出發延誤；未知延誤不計入。</small>{showWinnerJoke(rows)&&<p>第一名請客，反正你也很會等。</p>}
 </section>;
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
      .then(value => setProfile({...value, share_history:!!value.share_history,
        leaderboard:!!value.leaderboard}))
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
                    <small>參與排行榜將分享統計資料及最近六個已解鎖的成就，不包含私人航班紀錄。</small>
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
