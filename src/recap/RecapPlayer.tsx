import type {RecapUnlock} from './recapAchievements';
import {useEffect,useMemo,useRef,useState} from 'react';
import type {Flight,AirportInfo} from '../model';
import type {AnalyticsSnapshot} from '../flightAnalytics';
import {prepareRecap} from './recapData';
import {makeTimeline,advanceCard} from './recapTimeline';
import {renderRecapCard,renderRecapMapViewport} from './recapRenderer';
import {presentRecap,recapPlaybackSize} from './recapViewport';
import type {RecapPlayback} from './recapSound';
import {loadRecapMontage} from './recapMontage';
import {bindGlobeGestures} from './recapGlobeGestures';
import type {MontageRenderer} from './recap3d.js';
import type {Intensity} from './recapNarration';
import './recap.css';

type Props={audio:RecapPlayback;privateFlights?:Flight[];analytics?:AnalyticsSnapshot;exportAnalytics?:AnalyticsSnapshot|null;flights:Flight[];airports:Record<string,AirportInfo>;year:string;english:boolean;onClose:()=>void;startExport?:boolean;unlocks?:readonly RecapUnlock[]|null};
export default function RecapPlayer({flights,airports,year,english:en,onClose,startExport=false,unlocks=null,privateFlights,analytics,exportAnalytics,audio}:Props){
 const tr=(zh:string,eng:string)=>en?eng:zh;
 const reducedMotion=useMemo(()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches,[]);
 // Keep one immutable report per open recap; background flight refreshes must
 // not restart cards or dispose/reload the aircraft mid-animation.
 const [{data,exportData}]=useState(()=>{const now=Date.now();return {data:prepareRecap(flights,year,airports,unlocks,'private',now,analytics,privateFlights),exportData:prepareRecap(flights,year,airports,unlocks,'export',now,exportAnalytics)}});
 const scenes=useMemo(()=>makeTimeline(data),[data]),exportScenes=useMemo(()=>makeTimeline(exportData),[exportData]);
 const montage=useRef<MontageRenderer|null>(null),montagePending=useRef(data.routes.length>0);
 const [mapState,setMapState]=useState<'loading'|'3d'|'fallback'|'none'>(data.routes.length?'loading':'none');
 const canvas=useRef<HTMLCanvasElement>(null),time=useRef(0),cardRef=useRef(0),playing=useRef(!startExport),logo=useRef<HTMLImageElement|null>(null),controller=useRef<AbortController|null>(null),closeRef=useRef<HTMLButtonElement>(null),overlay=useRef<HTMLDivElement>(null);
 const [videoSupported,setVideoSupported]=useState<boolean|null>(null);
 const [cardIndex,setCardIndex]=useState(0),[position,setPosition]=useState(0),[isPlaying,setPlaying]=useState(!startExport),[quality,setQuality]=useState<'720'|'1080'>('720'),[exportOpen,setExportOpen]=useState(startExport),[progress,setProgress]=useState<number|null>(null),[error,setError]=useState(''),[file,setFile]=useState<{blob:Blob;name:string}|null>(null),[exportMode,setExportMode]=useState<'image'|'map'|'all'|'full'|null>(null);
 useEffect(()=>{let alive=true;if(exportOpen)void import('./recapExport').then(m=>{if(alive)setVideoSupported(!!m.exportFormat())},()=>{if(alive)setVideoSupported(false)});return()=>{alive=false}},[exportOpen]);
 const [muted,setMuted]=useState(startExport);
 const [audioState,setAudioState]=useState(audio.state);
 useEffect(()=>audio.subscribe(setAudioState),[audio]);
 useEffect(()=>{
  const sync=()=>{if(muted||exportOpen||document.hidden)audio.pause();else audio.play(true)};
  if(muted||exportOpen||document.hidden)audio.pause();else audio.play();
  document.addEventListener('visibilitychange',sync);window.addEventListener('pageshow',sync);
  return()=>{document.removeEventListener('visibilitychange',sync);window.removeEventListener('pageshow',sync)};
 },[audio,muted,exportOpen]);
 const musicOff=muted||audioState==='blocked'||audioState==='idle';
 const toggleMusic=()=>{if(musicOff){setMuted(false);audio.play(true)}else{audio.pause();setMuted(true)}};
 const intensity:Intensity='savage';
 const card=scenes[cardIndex],exportCard=exportScenes.find(s=>s.id===card.id&&s.page===card.page);
 const exportTrigger=useRef<HTMLButtonElement>(null),exportPanel=useRef<HTMLDivElement>(null),exportClose=useRef<HTMLButtonElement>(null);
 const resumeAfterExport=useRef(startExport),resumeAfterVisibility=useRef(false);
 const transition=useRef<{canvas:HTMLCanvasElement;start:number}|null>(null),revision=useRef(0);
 const globeSurface=useRef<HTMLDivElement>(null);
 const globeReady=card.id==='map'&&mapState==='3d'&&!isPlaying&&!exportOpen&&position>=card.duration-1e-6;
 const moveGlobe=(dx:number,dy:number,zoom:number)=>{montage.current?.moveGlobe(dx,dy,zoom);revision.current++};
 const resetGlobe=()=>{montage.current?.resetGlobe();revision.current++};
 useEffect(()=>{
  const element=globeSurface.current;if(!globeReady||!element)return;
  return bindGlobeGestures(element,(dx,dy,zoom)=>{montage.current?.moveGlobe(dx,dy,zoom);revision.current++});
 },[globeReady]);
 useEffect(()=>{const previousFocus=document.activeElement as HTMLElement|null;const image=new Image();image.src='/branding/logo-mark.png';logo.current=image;closeRef.current?.focus();const old=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{controller.current?.abort();document.body.style.overflow=old;logo.current=null;previousFocus?.focus()}},[]);
 useEffect(()=>{let active=true;montagePending.current=!!data.routes.length;setMapState(data.routes.length?'loading':'none');if(data.routes.length){loadRecapMontage(data,en,1080).then(value=>{if(!active){value.dispose();return}montage.current=value;montagePending.current=false;setMapState('3d')},(error:unknown)=>{if(active){console.warn('[Delay Queen] 3D map initialization failed:',error);montagePending.current=false;setMapState('fallback')}})}return()=>{active=false;montage.current?.dispose();montage.current=null}},[data,en]);
 useEffect(()=>{
  let frame=0,last=0,shown=0,drawn=-1,drawnCard=-1,drawnRevision=-1,logoReady=false;
  const art=document.createElement('canvas');
  let displayW=0,displayH=0,displayDpr=0;
  const tick=(now:number)=>{
   const delta=last?Math.min(.1,(now-last)/1000):0;last=now;
   const index=cardRef.current,current=scenes[index],waiting=current.id==='map'&&montagePending.current;
   if(!waiting&&playing.current){
    const next=advanceCard(current,time.current,reducedMotion?current.duration:delta);
    time.current=next.position;
    if(next.finished){playing.current=false;setPlaying(false);setPosition(next.position)}
   }
   const ready=!!logo.current?.complete;
   const mobile=window.matchMedia('(max-width:720px)').matches;
   const output=canvas.current;
   const cw=output?.clientWidth??0,ch=output?.clientHeight??0;
   const dpr=window.devicePixelRatio||1;
   const changed=cw!==displayW||ch!==displayH||dpr!==displayDpr;
   if(output&&cw>0&&ch>0&&!waiting&&(changed||index!==drawnCard||time.current!==drawn||ready!==logoReady||revision.current!==drawnRevision||transition.current)){
    const target=output;displayW=cw;displayH=ch;displayDpr=dpr;
    const {width:w,height:h,artWidth,artHeight}=recapPlaybackSize(cw,ch,dpr);
    if(target.width!==w||target.height!==h){target.width=w;target.height=h}
    if((current.id!=='map'||!montage.current)&&(art.width!==artWidth||art.height!==artHeight)){art.width=artWidth;art.height=artHeight}
    target.dataset.artWidth=String(artWidth);
    const controls=overlay.current?.querySelector('.recap-story-header')?.getBoundingClientRect();
    const bounds=target.getBoundingClientRect();
    const clearance=controls?Math.max(0,(controls.bottom-bounds.top)*(h/ch)):0;
    let nativeMap=false;
    try{
     if(current.id==='map'&&montage.current){
      // Keep Retina source quality while matching the actual viewport aspect.
      const scale=Math.min(w/720,h/1280),quality=Math.max(1,artWidth/(720*scale));
      const density=Math.min(quality,Math.sqrt(4500000/(w*h)));
      const mw=Math.max(1,Math.round(w*density)),mh=Math.max(1,Math.round(h*density));
      if(art.width!==mw||art.height!==mh){art.width=mw;art.height=mh}
      renderRecapMapViewport(art,data,current,time.current,en,intensity,logo.current,reducedMotion,montage.current,clearance*mh/h);
      target.dataset.mapWidth=String(montage.current.canvas.width);target.dataset.mapHeight=String(montage.current.canvas.height);
      const ctx=target.getContext('2d');if(ctx){ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1;ctx.drawImage(art,0,0,w,h)}
      nativeMap=true;
     }else renderRecapCard(art,data,current,time.current,en,intensity,logo.current,reducedMotion,montage.current);
    }catch(error){console.warn('[Delay Queen] 3D map rendering failed:',error);montage.current?.dispose();montage.current=null;setMapState('fallback');art.width=artWidth;art.height=artHeight;renderRecapCard(art,data,current,time.current,en,intensity,logo.current,reducedMotion)}
    target.dataset.mapViewport=nativeMap?'full':'fixed';
    if(!nativeMap)presentRecap(art,target,mobile,clearance,current.id==='map'?'globe':'story');
    const fade=transition.current;
    if(fade){
     if(!fade.start)fade.start=now;
     const p=Math.min(1,(now-fade.start)/280),ctx=target.getContext('2d');
     if(ctx&&p<1){ctx.save();ctx.setTransform(1,0,0,1,0,0);ctx.globalAlpha=1-p*p*(3-2*p);ctx.drawImage(fade.canvas,0,0,target.width,target.height);ctx.restore()}
     else{fade.canvas.width=fade.canvas.height=0;transition.current=null}
    }
    drawn=time.current;drawnCard=index;logoReady=ready;drawnRevision=revision.current;
   }
   if(playing.current&&now-shown>100){setPosition(time.current);shown=now}
   frame=requestAnimationFrame(tick);
  };
  frame=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(frame);art.width=art.height=0}
 },[data,scenes,en,intensity,reducedMotion,mapState]);
 useEffect(()=>()=>{const fade=transition.current;if(fade)fade.canvas.width=fade.canvas.height=0;transition.current=null},[]);
 useEffect(()=>{
  const visibility=()=>{
   if(document.hidden){
    // Mobile has no pause/play control: remember whether its card was running.
    resumeAfterVisibility.current=!exportOpen&&playing.current&&window.matchMedia('(max-width:720px)').matches;
    playing.current=false;setPlaying(false);controller.current?.abort();
   }else if(resumeAfterVisibility.current){
    resumeAfterVisibility.current=false;
    if(!exportOpen&&!controller.current&&time.current<scenes[cardRef.current].duration){playing.current=true;setPlaying(true)}
   }
  };
  document.addEventListener('visibilitychange',visibility);
  return()=>document.removeEventListener('visibilitychange',visibility)
 },[exportOpen,scenes]);
 const seek=(v:number)=>{const current=scenes[cardRef.current];if(v<current.duration-1e-6)resetGlobe();time.current=Math.max(0,Math.min(current.duration,v));playing.current=false;setPlaying(false);setPosition(time.current);revision.current++};
 const go=(index:number)=>{
  if(index<0||index>=scenes.length||index===cardRef.current||controller.current||exportOpen)return;
  const old=transition.current;if(old)old.canvas.width=old.canvas.height=0;
  transition.current=null;
  const target=canvas.current;
  if(target&&!reducedMotion){const snapshot=document.createElement('canvas');snapshot.width=target.width;snapshot.height=target.height;snapshot.getContext('2d')?.drawImage(target,0,0);transition.current={canvas:snapshot,start:0}}
  resetGlobe();cardRef.current=index;time.current=0;playing.current=true;revision.current++;
  setCardIndex(index);setPosition(0);setPlaying(true);
 };
 const toggle=()=>{const current=scenes[cardRef.current];if(time.current>=current.duration){resetGlobe();time.current=0;setPosition(0);playing.current=true}else playing.current=!playing.current;revision.current++;setPlaying(playing.current)};
 const previous=()=>go(cardRef.current-1);
 const next=()=>go(cardRef.current+1);
 const openExport=()=>{audio.pause();resumeAfterExport.current=playing.current;playing.current=false;setPlaying(false);setError('');setFile(null);setExportMode(null);setExportOpen(true)};
 const closeExport=()=>{
  if(controller.current)return;
  setExportOpen(false);if(!muted)audio.play(true);
  // Restore a running mobile card, but never restart an already finished one.
  if(window.matchMedia('(max-width:720px)').matches&&resumeAfterExport.current&&time.current<scenes[cardRef.current].duration){playing.current=true;setPlaying(true)}
  resumeAfterExport.current=false;
  requestAnimationFrame(()=>exportTrigger.current?.focus());
 };
 useEffect(()=>{if(exportOpen)exportClose.current?.focus()},[exportOpen]);
 const playLabel=isPlaying?tr('暫停','Pause'):position>=card.duration?tr('重新播放','Replay'):tr('播放','Play');
 async function start(mode:'image'|'map'|'all'|'full'){
  const visible=scenes[cardRef.current],selected=exportScenes.find(s=>s.id===visible.id&&s.page===visible.page);
  if((mode==='image'||mode==='map')&&!selected)return;
  const needsMap=mode==='map'||mode==='all'||mode==='full'||selected?.id==='map';
  if(controller.current||(needsMap&&montagePending.current))return;
  playing.current=false;setPlaying(false);setError('');setFile(null);setExportMode(mode);
  const abort=new AbortController();controller.current=abort;setProgress(0);
  try{
   const {exportRecap,exportCardImage,exportCardVideo,exportCardCollection,cardFilename,exportFormat}=await import('./recapExport');
   const options={data:exportData,scenes:exportScenes,english:en,intensity,quality,logo:logo.current,reducedMotion,signal:abort.signal,progress:setProgress,use3d:mapState==='3d'};
   let result:{blob:Blob;name:string};
   if(mode==='image'&&selected){result={blob:await exportCardImage(options,selected),name:cardFilename(year,selected,exportScenes.indexOf(selected),'png')}}
   else if(mode==='map'&&selected){const video=await exportCardVideo(options,selected);result={blob:video.blob,name:cardFilename(year,selected,exportScenes.indexOf(selected),video.extension)}}
   else if(mode==='all'){result={blob:await exportCardCollection(options,!!exportFormat()),name:`Delay-Queen-Wrapped-${year}-cards.zip`}}
   else {const video=await exportRecap(options);result={blob:video.blob,name:`Delay-Queen-Wrapped-${year}.${video.extension}`}}
   if(!abort.signal.aborted){
    setFile(result);
    // A quick PNG may still have the original tap's activation. Long video
    // recording needs a fresh tap, so leave its native save action ready.
    if(mode==='image'&&navigator.userActivation?.isActive!==false&&canNativeSave(result)){
     void shareNative(result).catch(()=>{/* Keep the ready file available for another tap. */});
    }
   }
  }catch(e){if(!(e instanceof DOMException&&e.name==='AbortError')){console.warn('[Delay Queen] Recap export failed:',e);setError(mode==='image'?tr('卡片匯出失敗，請重試。','Card export failed. Try again.'):tr('匯出失敗。請嘗試 720p 或改用單張圖片。','Export failed. Try 720p or export individual images.'))}}
  finally{controller.current=null;setProgress(null)}
 }
 function download(){if(!file)return;const url=URL.createObjectURL(file.blob);const a=document.createElement('a');a.href=url;a.download=file.name;a.click();setTimeout(()=>URL.revokeObjectURL(url),60000)}
 function nativeFile(result:{blob:Blob;name:string}){return new File([result.blob],result.name,{type:result.blob.type})}
 function canNativeSave(result:{blob:Blob;name:string}){
  if(!/^(image\/png|video\/mp4|video\/webm)$/.test(result.blob.type)||typeof navigator.share!=='function'||typeof navigator.canShare!=='function')return false;
  try{return navigator.canShare({files:[nativeFile(result)]})}catch{return false}
 }
 function shareNative(result:{blob:Blob;name:string}){return navigator.share({files:[nativeFile(result)]})}
 async function share(){if(!file)return;setError('');try{await shareNative(file)}catch(e){if(!(e instanceof DOMException&&e.name==='AbortError'))setError(tr('無法開啟系統儲存，請使用下載。','Unable to open native saving; use download instead.'))}}
 const nativeSaveReady=!!file&&canNativeSave(file);
 return <div ref={overlay} className="recap-overlay" role="dialog" aria-modal="true" aria-label={tr('年度飛行回顧','Annual flight recap')} onKeyDown={e=>{
  if(e.key==='Tab'){
   const scope=exportOpen?exportPanel.current:overlay.current;
   const nodes=Array.from(scope?.querySelectorAll<HTMLElement>('button:not(:disabled), select:not(:disabled), input:not(:disabled), [tabindex="0"]')??[]).filter(node=>node.getClientRects().length>0);
   const first=nodes[0],last=nodes[nodes.length-1];
   if(!first){e.preventDefault();return}
   if(!nodes.includes(document.activeElement as HTMLElement)){e.preventDefault();(e.shiftKey?last:first)?.focus()}
   else if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
   else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
  }else if(e.key==='Escape'){e.preventDefault();if(progress!==null)controller.current?.abort();else if(exportOpen)closeExport();else onClose()}
  else if(!exportOpen&&!(e.target instanceof HTMLInputElement)&&!(e.target instanceof HTMLSelectElement)){
   if(e.key==='ArrowLeft'){e.preventDefault();previous()}else if(e.key==='ArrowRight'){e.preventDefault();next()}
  }
 }}>
  <div className="recap-player" aria-hidden={exportOpen||undefined}>
   <div className="recap-story-header">
    <div className="recap-card-steps" aria-label={tr('回顧卡片','Recap cards')}>{scenes.map((s,i)=><button key={`${s.id}-${s.start}`} type="button" className={i===cardIndex?'current':i<cardIndex?'complete':''} data-card-target={i} aria-label={tr(`第 ${i+1} 張卡片`,`Card ${i+1}`)} aria-current={i===cardIndex?'step':undefined} disabled={exportOpen} onClick={()=>go(i)}><span style={{width:`${i<cardIndex?100:i===cardIndex?Math.min(100,position/card.duration*100):0}%`}}/></button>)}</div>
    <div className="recap-story-toolbar">
     <span className="recap-story-count" aria-live="polite">{cardIndex+1} / {scenes.length}</span>
     <div className="recap-top-actions">
      <button type="button" className="recap-sound-toggle" aria-label={musicOff?tr("開啟音樂","Unmute music"):tr("關閉音樂","Mute music")} aria-pressed={audioState==='playing'&&!muted} data-audio-state={audioState} disabled={exportOpen} onClick={toggleMusic}><svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M11 5L6 9H3v6h3l5 4z"/>{musicOff?<path d="m16 9 5 6m0-6-5 6"/>:<><path d="M15 9a4 4 0 0 1 0 6"/><path d="M18 5a9 9 0 0 1 0 14"/></>}</svg></button>
      <button ref={exportTrigger} type="button" className="recap-top-export" aria-expanded={exportOpen} onClick={openExport} disabled={exportOpen}><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M12 3v12m-5-5 5 5 5-5M5 16v4h14v-4"/></svg>{tr('匯出','Export')}</button>
      <button ref={closeRef} type="button" className="recap-close" onClick={onClose} disabled={exportOpen} aria-label={tr('關閉','Close')}>×</button>
     </div>
    </div>
   </div>
   <div className="recap-card-art">
    <p className="recap-sr-only">{tr(`${year} 年：${data.stats.done} 班已完成，${data.known.length} 班已知出發延誤，${data.stats.delayed} 班延誤。`,`${year}: ${data.stats.done} completed flights, ${data.known.length} with known departure delays, ${data.stats.delayed} delayed.`)}</p>
    <canvas ref={canvas} data-map-renderer={mapState} data-globe-ready={globeReady} data-recap-timeline={JSON.stringify(scenes)} data-card-index={cardIndex} data-card-id={card.id} width="720" height="1280" aria-label={tr('年度飛行回顧動畫','Annual flight recap animation')}/>
    {globeReady?<><div ref={globeSurface} className="recap-globe-surface" tabIndex={0} role="group" aria-label={tr('互動地球：拖曳旋轉，雙指或滾輪縮放','Interactive globe: drag to rotate, pinch or scroll to zoom')} onKeyDown={e=>{
     const actions:Record<string,[number,number,number]>={ArrowLeft:[60,0,1],ArrowRight:[-60,0,1],ArrowUp:[0,60,1],ArrowDown:[0,-60,1],'+':[0,0,1.3],'=':[0,0,1.3],'-':[0,0,1/1.3]};
     if(e.key==='Home'){e.preventDefault();e.stopPropagation();resetGlobe()}
     else if(actions[e.key]){e.preventDefault();e.stopPropagation();moveGlobe(...actions[e.key])}
    }}/>
    <div className="recap-globe-toolbar">
     <small>{tr('拖曳旋轉 · 雙指／滾輪縮放','Drag to rotate · Pinch / scroll to zoom')}</small>
     <div className="recap-globe-actions">
      <button className="recap-globe-mobile-nav" type="button" data-tap="previous" aria-label={tr('上一幕','Previous scene')} onClick={previous}>‹</button>
      <button type="button" onClick={()=>moveGlobe(0,0,1/1.35)} aria-label={tr('縮小地球','Zoom out globe')}>−</button>
      <button type="button" onClick={resetGlobe}>{tr('重設視角','Reset view')}</button>
      <button type="button" onClick={()=>moveGlobe(0,0,1.35)} aria-label={tr('放大地球','Zoom in globe')}>+</button>
      <button className="recap-globe-mobile-nav" type="button" data-tap="next" aria-label={tr('下一幕','Next scene')} onClick={next}>›</button>
     </div>
    </div></>:<div className="recap-tap-zones">
     <button type="button" data-tap="previous" aria-label={tr('上一幕','Previous scene')} disabled={cardIndex===0||exportOpen} onClick={previous}/>
     <button type="button" data-tap="next" aria-label={tr('下一幕','Next scene')} disabled={cardIndex===scenes.length-1||exportOpen} onClick={next}/>
    </div>}
    {card.id==='map'&&mapState==='loading'&&<div className="recap-map-loading" role="status">{tr('正在載入 3D 飛行地圖…','Loading 3D flight map…')}</div>}
   </div>
   {(card.id==='map'||card.id==='final')&&<div className="recap-story-notices">
    {card.id==='map'&&mapState==='fallback'&&<small role="status">{tr('此裝置無法使用 3D 地圖，改用簡化版。','3D is unavailable on this device; using the simplified map.')}</small>}
    {card.id==='map'&&data.travel.missingRoutes>0&&<small>{tr(`${data.travel.missingRoutes} 班航班缺少機場座標，未顯示航線。`,`${data.travel.missingRoutes} flights lack airport coordinates and are not mapped.`)}</small>}
    {card.id==='final'&&data.achievements===null&&<small>{tr('成就紀錄尚未載入；重新開啟回顧可更新。','Achievement history is unavailable; reopen the recap to refresh.')}</small>}
   </div>}
   <div className="recap-mobile-hint">{cardIndex===scenes.length-1?tr('回顧完成 · 左側返回','Recap complete · tap left to go back'):tr('點左側返回 · 點右側繼續','Tap left to go back · right to continue')}</div>
   <div className="recap-card-controls">
    <div className="recap-card-meta"><span>{tr(`第 ${cardIndex+1} / ${scenes.length} 張`,`Card ${cardIndex+1} / ${scenes.length}`)}</span><span>{!isPlaying&&position>=card.duration&&cardIndex<scenes.length-1?tr('點下一張繼續','Tap Next to continue'):tr('依自己的步調回顧','At your own pace')}</span></div>
    <input type="range" min="0" max={card.duration} step="any" value={position} onChange={e=>seek(Number(e.target.value))} aria-label={tr('播放進度','Playback position')} disabled={exportOpen}/>
    <div className="recap-control-row">
     <button onClick={previous} disabled={cardIndex===0||exportOpen} aria-label={tr('上一幕','Previous scene')}>{tr('上一張','Back')}</button>
     <button onClick={toggle} disabled={exportOpen} aria-label={playLabel}>{isPlaying?tr('暫停','Pause'):position>=card.duration?tr('重播','Replay'):tr('播放','Play')}</button>
     {cardIndex<scenes.length-1?<button className="recap-next-card" onClick={next} disabled={exportOpen} aria-label={tr('下一幕','Next scene')}>{tr('下一張','Next')} →</button>:<button className="recap-next-card" onClick={onClose} disabled={exportOpen}>{tr('完成','Done')}</button>}
    </div>
   </div>
  </div>
  {exportOpen&&<div className="recap-export-backdrop"><div ref={exportPanel} className="recap-export" role="region" aria-label={tr('匯出年度回顧','Export annual recap')}>
   <div className="recap-export-title"><strong>{tr('匯出年度回顧','Export annual recap')}</strong><button ref={exportClose} type="button" onClick={closeExport} disabled={progress!==null} aria-label={tr('關閉匯出','Close export')}>×</button></div>
   <p className="recap-export-disclosure">{tr('回顧使用可匯出的獨立紀錄；受限制的供應商資料不包含在內。影片無音訊。','Recap uses export-eligible independent records; restricted provider data is excluded. Video is silent.')}</p>
   {data.travel.missingRoutes>0&&<p className="recap-export-disclosure">{tr(`${data.travel.missingRoutes} 班航班缺少機場座標，未顯示航線。`,`${data.travel.missingRoutes} flights lack airport coordinates and are not mapped.`)}</p>}
   <p className="recap-export-disclosure">{tr(`私人回顧：${data.stats.done} 班已完成、${data.routes.length} 班有航線；可匯出：${exportData.stats.done} 班已完成、${exportData.routes.length} 班有航線。`,`Private recap: ${data.stats.done} completed, ${data.routes.length} mapped. Export: ${exportData.stats.done} completed, ${exportData.routes.length} mapped.`)}</p>
   {!exportCard&&<p className="recap-export-disclosure">{tr('目前卡片沒有可匯出的資料。','This card has no exportable data.')}</p>}
   <div className="recap-export-selection">
    <span>{tr(`目前卡片 ${cardIndex+1} / ${scenes.length}`,`Current card ${cardIndex+1} / ${scenes.length}`)}</span>
    {card.id==='map'&&videoSupported!==false?<button className="recap-export-primary" onClick={()=>start('map')} disabled={!exportCard||progress!==null||mapState==='loading'||videoSupported!==true}><strong>{tr('儲存目前卡片','Save current card')}</strong><small>{tr('飛行動畫 · MP4 / WebM','Flight animation · MP4 / WebM')}</small></button>:<button className="recap-export-primary" onClick={()=>start('image')} disabled={!exportCard||progress!==null||(card.id==='map'&&mapState==='loading')}><strong>{tr('儲存目前卡片','Save current card')}</strong><small>1080 × 1920 · PNG</small></button>}
    {card.id==='map'&&videoSupported!==false&&<button onClick={()=>start('image')} disabled={!exportCard||progress!==null||mapState==='loading'}><strong>{tr('儲存飛行地圖圖片','Save map image')}</strong><small>1080 × 1920 · PNG</small></button>}
    <button onClick={()=>start('all')} disabled={progress!==null||mapState==='loading'||videoSupported===null}><strong>{tr('匯出所有卡片','Export all cards')}</strong><small>{exportScenes.some(s=>s.id==='map')&&videoSupported?tr('所有 PNG 圖片＋飛行動畫 · ZIP','All PNG cards + flight clip · ZIP'):tr('所有 PNG 圖片 · ZIP','All PNG cards · ZIP')}</small></button>
    <button onClick={()=>start('full')} disabled={progress!==null||mapState==='loading'||videoSupported!==true}><strong>{tr('匯出完整影片','Create recap video')}</strong><small>{tr('完整年度動畫 · MP4 / WebM','Continuous recap · MP4 / WebM')}</small></button>
   </div>
   {videoSupported===true&&<><label>{tr('影片畫質','Video quality')} <select value={quality} disabled={progress!==null} onChange={e=>setQuality(e.target.value as '720'|'1080')}><option value="720">720p</option><option value="1080">1080p</option></select></label><p className="recap-export-disclosure">{tr('影片在裝置上即時錄製，請保持此頁面開啟。格式依瀏覽器支援而定；切換到背景會取消匯出。','Video records locally in real time. Keep this page open; backgrounding cancels export. Format depends on browser support.')}</p></>}
   {videoSupported===false&&<p className="recap-export-disclosure">{tr('此瀏覽器不支援影片錄製；仍可儲存全部圖片。','Video recording is unavailable in this browser; all cards can still be saved as images.')}</p>}
   {progress!==null&&<div className="recap-export-progress"><span role="status">{exportMode==='image'?tr('正在製作圖片…','Creating image…'):exportMode==='all'?tr('正在製作卡片收藏…','Preparing card collection…'):tr('正在製作影片…','Creating video…')} {Math.round(progress*100)}%</span><progress value={progress} max="1"/><button onClick={()=>controller.current?.abort()}>{tr('取消','Cancel')}</button></div>}
   {file&&<div className="recap-export-result">
    {nativeSaveReady?<><button className="recap-export-primary" onClick={share}>{file.blob.type.startsWith('image/')?tr('儲存／分享圖片','Save / share image'):tr('儲存／分享影片','Save / share video')}</button><small>{tr('在系統選單中選擇儲存圖片或影片。','Choose Save Image or Save Video in the system menu if available.')}</small>{error&&<button onClick={download}>{tr('下載','Download')} {file.name.split('.').at(-1)?.toUpperCase()}</button>}</>:<button onClick={download}>{tr('下載','Download')} {file.name.split('.').at(-1)?.toUpperCase()}</button>}
   </div>}{error&&<p role="alert">{error}</p>}
  </div></div>}
 </div>
}
