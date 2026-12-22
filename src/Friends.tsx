import {auditText} from './ui-text';
import {uiText} from './ui-text';
import {Fragment,useEffect,useState} from 'react';
import {useTranslation} from 'react-i18next';
import {setLanguage} from './i18n';
import {showWinnerJoke} from './leaderboard-copy';
import {achievementTiers} from './achievement-levels';
import type {AirportInfo} from './model';

const imageAvatar=(value:string)=>value.startsWith('data:image/png;base64,');
function Avatar({value}:{value:string}){return imageAvatar(value)?<img src={value} alt="" width={32} height={32} style={{objectFit:'contain',borderRadius:8}}/>:<>{value||'✈️'}</>}
async function prepareAvatar(file:File){
 if(!['image/png','image/jpeg','image/webp','image/gif','image/heic','image/heif'].includes(file.type)||file.size>10*1024*1024)throw Error('Invalid image');
 const url=URL.createObjectURL(file);
 try{
  const image=new Image();image.src=url;await image.decode();
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=128;
  const ctx=canvas.getContext('2d');if(!ctx||!image.naturalWidth||!image.naturalHeight)throw Error('Invalid image');
  const scale=Math.min(128/image.naturalWidth,128/image.naturalHeight),w=image.naturalWidth*scale,h=image.naturalHeight*scale;
  ctx.drawImage(image,(128-w)/2,(128-h)/2,w,h);
  const data=canvas.toDataURL('image/png');if(data.length>87398)throw Error('Image too large');return data;
 }finally{URL.revokeObjectURL(url)}
}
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
  }).catch(()=>{if(active){setRows(null);setError(auditText("無法載入好友排行榜，請稍後再試。","Unable to load leaderboard. Try again later."))}}).finally(()=>{if(active)setLoading(false)});
  return()=>{active=false;controller.abort()};
 },[category,query,revision]);
 const max=Math.max(0,...(rows??[]).map(r=>r.value??0));
 const changePeriod=(value:string)=>{if(value!==period){setRows(null);setPeriod(value)}};
 const periodLabel=period==='all'?auditText("歷年統計","All-time statistics"):period==='month'?auditText(`${year} 年 ${now.getMonth()+1} 月統計`,new Intl.DateTimeFormat("en-US",{month:"long",year:"numeric"}).format(now)):auditText(`${period==='year'?year:period} 年統計`,`${period==='year'?year:period} statistics`);
 return <section className="card leaderboard" aria-busy={loading}>
  <div className="kicker">{uiText("好友俱樂部")}</div><h2>{uiText("猜猜誰最倒楣 👑")}</h2><p>{uiText("比的不是飛行里程，是誰被浪費最多生命。")}</p>
  <div className="leaderboard-controls"><div className="leaderboard-segments" role="group" aria-label={auditText("排行榜分類","Leaderboard category")}><button aria-pressed={category==='waiting'} onClick={()=>{if(category!=='waiting'){setRows(null);setCategory('waiting')}}}>{uiText("浪費生命")}</button><button aria-pressed={category==='rate'} onClick={()=>{if(category!=='rate'){setRows(null);setCategory('rate')}}}>{uiText("被雷機率")}</button></div></div>
  <div className="leaderboard-segments friend-periods" role="group" aria-label={auditText("統計期間","Statistics period")}>{[['all',auditText("歷年","All time")],['year',auditText("今年","This year")],['month',auditText("本月","This month")]].map(([value,label])=><button key={value} aria-pressed={period===value} onClick={()=>changePeriod(value)}>{uiText(label)}</button>)}</div>
  <label className="friend-year-filter">{uiText("其他年度")}<select aria-label={auditText("排行榜年度","Leaderboard year")} value={/^\d{4}$/.test(period)?period:''} onChange={e=>changePeriod(e.target.value||'all')}><option value="">{uiText("選擇年度")}</option>{Array.from({length:Math.max(0,now.getFullYear()-1899)},(_,i)=>now.getFullYear()-i).map(y=><option key={y} value={y}>{y}</option>)}</select></label>
  {error&&<p role="alert">{error}</p>}{!rows?(!error&&<p role="status">{uiText("正在載入好友排行榜…")}</p>):!rows.length?<p className="empty">{uiText("目前沒有可顯示的好友排行榜資料。")}</p>:<div className="leaderboard-list">{rows.slice(0,compact?3:undefined).map(row=>{const open=selected===row.id;return <Fragment key={row.id}>
   <button className={`leaderboard-rank${row.rank===1&&(row.value??0)>0?' is-first':''}${open?' is-selected':''}`} aria-expanded={open} aria-label={`${row.name}，已知出發延誤累計 ${row.waiting} 分鐘（未知未計），${row.delayed} 次延誤，${row.completed} 班已完成，開啟飛行統計`} onClick={()=>setSelected(open?null:row.id)}>
    <span className="rank-medal">{(row.value===null||row.rank===0||(category==='waiting'&&row.value===0))?'—':['🥇','🥈','🥉'][row.rank-1]||`#${row.rank}`}</span><span className="rank-avatar" aria-hidden="true"><Avatar value={row.avatar}/></span><span className="rank-body"><span className="rank-heading"><strong>{row.name}</strong><b>{row.value===null?'—':category==='waiting'?auditText(`${row.value.toLocaleString()} 分鐘`,`${row.value.toLocaleString("en-US")} min`):`${row.value}%`}</b></span><span className="rank-bar"><span style={{width:`${category==='rate'?(row.value??0):max?(row.value??0)/max*100:0}%`}}/></span><small>{row.delayed} {auditText("次延誤 · "," delays · ")}{row.completed} {auditText("班已完成"," completed flights")}</small></span>
   </button>
   {open&&<div className="friend-history friend-summary" role="region" aria-label={`${row.name} 飛行統計`}><h3>{row.name} {auditText("的飛行統計"," flight statistics")}</h3><small>{periodLabel}</small>
    <div className="metrics friend-metrics">{[['✈','已完成',row.completed],['☁','延誤',row.delayed],['◷','累積浪費生命',row.rate===null?'—':row.waiting],['✧','準時',row.onTime]].map(([icon,label,n])=><div className="metric card" key={uiText(label)}><span>{icon}</span><strong>{typeof n==='number'?n.toLocaleString():n}</strong><small>{uiText(label)}</small></div>)}</div>
    <section className="card"><div className="kicker">{uiText("好友航班統計")}</div><h3>{uiText("看看你到底有多倒楣")}</h3><div className="summary-grid">{[['☁','被雷機率',row.rate,'%'],['◷','平均浪費生命',row.average,'分鐘'],['⌛','最慘的一次',row.longest,'分鐘'],['✕','白跑一趟',row.cancelled,'班']].map(([icon,label,value,unit])=><div key={uiText(label)}><span>{icon} {uiText(label)}</span><strong>{value===null?'—':value} <small>{unit==='分鐘'?auditText("分鐘","min"):unit==='班'?auditText("班","flights"):unit}</small></strong></div>)}</div></section>
      <section className="card friend-recent-section">
        <h3>{uiText("✨ 最近解鎖的成就")}</h3>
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
                  <strong>{uiText(award.name)}</strong>
                  <small style={{color:'#584655'}}>
                    {tier.icon} Lv.{award.level}
                  </small>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="empty">{uiText("尚未解鎖成就。")}</p>
        )}
      </section>
    <button type="button" onClick={()=>setSelected(null)}>{uiText("關閉統計")}</button>
   </div>}
  </Fragment>})}</div>}
  <small>{uiText("排行榜包含已完成航班的實際及預估出發延誤；未知延誤不計入。")}</small>{showWinnerJoke(rows)&&<p>{uiText("第一名請客，反正你也很會等。")}</p>}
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
  const {t,i18n} = useTranslation();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [message, setMessage] = useState('');
  const [avatarBusy,setAvatarBusy]=useState(false),[avatarError,setAvatarError]=useState(false);
  async function chooseAvatar(file:File){setAvatarBusy(true);setAvatarError(false);try{const avatar=await prepareAvatar(file);setProfile(old=>old?{...old,avatar}:old)}catch{setAvatarError(true)}finally{setAvatarBusy(false)}}

  useEffect(() => {
    fetch('/api/profile')
      .then(response => {
        if (!response.ok) throw Error();
        return response.json();
      })
      .then(value => setProfile({...value, share_history:!!value.share_history,
        leaderboard:!!value.leaderboard}))
      .catch(() => setMessage('loadError'));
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
      setMessage('saved');
      onSaved?.();
    } catch {
      setMessage('saveError');
    }
  }

  return (
    <section className="card profile-settings">
      <div className="settings-header">
        <h1>{t("profile.title")}</h1>
        <p>{t("profile.privacyIntro")}</p>
      </div>
      <section className="settings-section">
        <h2>{t('profile.language')}</h2>
        <div className="language-selector" role="group" aria-label={t('profile.language')}>
          {(['zh-TW','en'] as const).map(language => (
            <button key={language} type="button" lang={language}
              aria-pressed={i18n.resolvedLanguage === language}
              onClick={() => void setLanguage(language)}>
              {language === 'zh-TW' ? '繁體中文' : 'English'}
            </button>
          ))}
        </div>
      </section>
      {profile ? (
        <form onSubmit={save}>
          {profile.requires_confirmation && (
            <p className="settings-review" role="status">{t("profile.review")}</p>
          )}
          <section className="settings-section">
            <h2>{t("profile.details")}</h2>
            <div className="settings-profile-fields">
              <div className="custom-avatar-settings" onPaste={event=>{const file=Array.from(event.clipboardData.items).find(item=>item.kind==='file'&&item.type.startsWith('image/'))?.getAsFile();if(file){event.preventDefault();if(!avatarBusy)void chooseAvatar(file)}}}>
                <div className="profile-avatar-row">
                  <span className="rank-avatar profile-avatar-preview"><Avatar value={profile.avatar}/></span>
                  <div className="profile-avatar-actions">
                    <strong>{auditText("個人頭像","Profile avatar")}</strong>
                    <div className="profile-avatar-buttons">
                      <label className="profile-avatar-upload">{auditText("更換圖片","Change image")}<input type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/heic,image/heif" disabled={avatarBusy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';if(file)void chooseAvatar(file)}}/></label>
                      <button type="button" disabled={avatarBusy||!profile.avatar} onClick={()=>setProfile(old=>old?{...old,avatar:''}:old)}>{auditText("移除","Remove")}</button>
                    </div>
                    <small>{auditText("支援 Emoji、Genmoji","Supports emoji and Genmoji")}</small>
                  </div>
                </div>
              <label>{t("profile.displayName")}<input maxLength={40} required value={profile.display_name} onChange={event => setProfile({...profile, display_name: event.target.value})} /></label>
                <label>{t("profile.avatar")}<input maxLength={16} disabled={avatarBusy} value={imageAvatar(profile.avatar)?'':profile.avatar} placeholder={auditText("輸入 Emoji 或貼上 Genmoji","Enter emoji or paste Genmoji")} onChange={event=>setProfile(old=>old?{...old,avatar:event.target.value}:old)}/></label>
                {avatarError&&<p role="alert">{auditText("無法讀取圖片，請試試 PNG 或 JPEG。","Unable to read image. Try PNG or JPEG.")}</p>}
              </div>
            </div>
          </section>
          <section className="settings-section">
            <h2>{t("profile.privacy")}</h2>
            <div className="settings-options">
              {options.map(([key]) => (
                <label className="settings-option" key={key}>
                  <span className="settings-option-copy">
                    <strong>{t("profile.leaderboard")}</strong>
                    <small>{t("profile.sharing")}</small>
                  </span>
                  <input
                    className="settings-toggle"
                    type="checkbox"
                    role="switch"
                    aria-label={t("profile.leaderboard")}
                    checked={profile[key]}
                    onChange={event => setProfile({...profile, [key]: event.target.checked})}
                  />
                </label>
              ))}
            </div>
          </section>
          <div className="settings-footer"><button className="primary" disabled={avatarBusy}>{t("profile.save")}</button></div>
        </form>
      ) : <p role="status">{t("profile.loading")}</p>}
      {message && <p role="status">{t("profile."+message)}</p>}
    </section>
  );
}
