import {auditText,outcomeLabel,countLabel,displayCity,displayCountry,uiLocale} from './ui-text';
import {uiText} from './ui-text';
import {useEffect,useRef,useState} from 'react';
import * as maplibregl from 'maplibre-gl';
import {Maximize2,Globe2} from 'lucide-react';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
maplibregl.setWorkerUrl(workerUrl);
import 'maplibre-gl/dist/maplibre-gl.css';
import type {Flight} from './model';
import {groupMapRoutes,mapYears,selectMapFlights,type MapStatus} from './mapData';
import {localizeCity,localizeCountry} from './localization';
import {softenBasemap,ROUTE_COLORS} from './mapStyle';
export type Airport={code:string;name:string;city:string;country:string;lat:number;lon:number};
export type Airports=Record<string,Airport>;
export function greatCircle(a:Airport,b:Airport):[number,number][]{const rad=Math.PI/180,xyz=(p:Airport)=>[Math.cos(p.lat*rad)*Math.cos(p.lon*rad),Math.cos(p.lat*rad)*Math.sin(p.lon*rad),Math.sin(p.lat*rad)];const x=xyz(a),y=xyz(b),omega=Math.acos(Math.max(-1,Math.min(1,x[0]*y[0]+x[1]*y[1]+x[2]*y[2])));const points:[number,number][]=[];for(let i=0;i<=64;i++){const t=i/64;let v:number[];if(omega<1e-8)v=x;else if(Math.abs(Math.sin(omega))<1e-8){const lon=a.lon+((((b.lon-a.lon)+540)%360)-180)*t;points.push([lon,a.lat+(b.lat-a.lat)*t]);continue}else v=x.map((n,j)=>n*Math.sin((1-t)*omega)/Math.sin(omega)+y[j]*Math.sin(t*omega)/Math.sin(omega));let lon=Math.atan2(v[1],v[0])/rad;const lat=Math.atan2(v[2],Math.hypot(v[0],v[1]))/rad;if(points.length){const previous=points[points.length-1][0];while(lon-previous>180)lon-=360;while(lon-previous< -180)lon+=360}points.push([lon,lat])}return points}
export function antimeridianBounds(points:[number,number][]):[[number,number],[number,number]]|null{
 const valid=points.filter(([lon,lat])=>Number.isFinite(lon)&&Number.isFinite(lat));if(!valid.length)return null;
 const longitudes=valid.map(([lon])=>((lon%360)+360)%360).sort((a,b)=>a-b);let largestGap=-1,gapIndex=0;
 for(let i=0;i<longitudes.length;i++){const next=i===longitudes.length-1?longitudes[0]+360:longitudes[i+1],gap=next-longitudes[i];if(gap>largestGap){largestGap=gap;gapIndex=i}}
 const start=longitudes[(gapIndex+1)%longitudes.length],west=((start+180)%360+360)%360-180,east=west+360-largestGap;
 return [[west,Math.min(...valid.map(([,lat])=>lat))],[east,Math.max(...valid.map(([,lat])=>lat))]]
}
type TravelMapProps={flights:Flight[];airports:Airports;focus:{code:string}|null;flightsReady?:boolean;airportsReady?:boolean};
export function TravelMap({flights,airports,focus,flightsReady=true,airportsReady=true}:TravelMapProps){
 const container=useRef<HTMLDivElement>(null),frame=useRef<HTMLDivElement>(null),mapRef=useRef<maplibregl.Map|null>(null),didFit=useRef(false),pendingFit=useRef(false),routePopup=useRef<maplibregl.Popup|null>(null);
 const [filter,setFilter]=useState<MapStatus>(()=>readMapPreference('filter','Completed',['All','Completed','Delayed','On time','Upcoming','Cancelled']) as MapStatus),[year,setYear]=useState(()=>readMapPreference('year','all')),[limit,setLimit]=useState(()=>readMapPreference('limit','20',['5','10','20','all'])),[ready,setReady]=useState(false),[containerReady,setContainerReady]=useState(false),[status,setStatus]=useState<'loading'|'ready'|'error'>('loading'),[attempt,setAttempt]=useState(0),[selectedRoute,setSelectedRoute]=useState(''),[selectedAirport,setSelectedAirport]=useState(''),[focusedCode,setFocusedCode]=useState('');
 useEffect(()=>{try{localStorage.setItem('dq-map-preferences',JSON.stringify({filter,year,limit}))}catch{/* Storage unavailable. */}},[filter,year,limit]);
 useEffect(()=>{
  const element=container.current;if(!element)return;
  setReady(false);setContainerReady(false);setStatus('loading');didFit.current=false;let disposed=false;let map:maplibregl.Map|undefined;
  const timeout=window.setTimeout(()=>{if(!disposed)setStatus(current=>current==='loading'?'error':current)},20000);
  const fail=()=>{if(!disposed){window.clearTimeout(timeout);setStatus('error')}};
  let observer:ResizeObserver|undefined;
  try{
   map=new maplibregl.Map({container:element,style:'https://tiles.openfreemap.org/styles/positron',center:[0,20],zoom:1.1,renderWorldCopies:true});
   mapRef.current=map;map.addControl(new maplibregl.NavigationControl(),'top-right');
   const zoomIn=element.querySelector<HTMLButtonElement>('.maplibregl-ctrl-zoom-in'),zoomOut=element.querySelector<HTMLButtonElement>('.maplibregl-ctrl-zoom-out'),compass=element.querySelector<HTMLButtonElement>('.maplibregl-ctrl-compass');
   if(zoomIn){zoomIn.setAttribute('aria-label',auditText("放大","Zoom in"));zoomIn.title=auditText("放大","Zoom in")}
   if(zoomOut){zoomOut.setAttribute('aria-label',auditText("縮小","Zoom out"));zoomOut.title=auditText("縮小","Zoom out")}
   if(compass){compass.setAttribute('aria-label',auditText("重設方向","Reset bearing"));compass.title=auditText("重設方向","Reset bearing")}
   map.on('error',fail);map.on('webglcontextlost',fail);
   map.on('load',()=>{if(!disposed&&map){softenBasemap(map);map.resize();setReady(true);setContainerReady(element.clientWidth>0&&element.clientHeight>0)}});
   map.once('idle',()=>{if(!disposed){window.clearTimeout(timeout);setStatus(current=>current==='error'?current:'ready')}});
   observer=new ResizeObserver(entries=>{const size=entries[0]?.contentRect;if(!disposed&&size){map?.resize();if(size.width>0&&size.height>0)setContainerReady(true)}});observer.observe(element);
  }catch{fail()}
  return()=>{disposed=true;window.clearTimeout(timeout);observer?.disconnect();routePopup.current?.remove();routePopup.current=null;mapRef.current=null;map?.remove()};
 },[attempt]);
 const hasRoute=(f:Flight)=>!!(f.origin&&f.destination&&airports[f.origin]&&airports[f.destination]);
 const selection=selectMapFlights(flights,hasRoute,filter,year,limit==='all'?null:Number(limit)),eligible=selection.displayed,years=mapYears(flights),groups=groupMapRoutes(eligible);
 function fitRoutes(items:Flight[],duration=700){
  const m=mapRef.current;if(!m||!items.length)return;
  const unique=new Map(items.map(f=>[JSON.stringify([f.origin,f.destination]),f]));
  const points=[...unique.values()].flatMap(f=>greatCircle(airports[f.origin],airports[f.destination]));
  const bounds=antimeridianBounds(points);if(!bounds)return;
  const padding=m.getContainer().clientWidth<600?28:64;
  m.fitBounds(new maplibregl.LngLatBounds(bounds[0],bounds[1]),{padding,maxZoom:5,duration});
 }
 useEffect(()=>{if(!ready||!containerReady||!airportsReady||!flightsReady||didFit.current)return;if(!focus&&eligible.length)fitRoutes(eligible,0);didFit.current=true},[ready,containerReady,airportsReady,flightsReady,flights,airports,focus,filter,year,limit]);
 useEffect(()=>{if(!pendingFit.current||!ready||!containerReady||!airportsReady||!flightsReady)return;pendingFit.current=false;if(eligible.length)fitRoutes(eligible)},[filter,year,limit,ready,containerReady,airportsReady,flightsReady,flights,airports]);
 function changeFilter(action:()=>void){pendingFit.current=true;setSelectedRoute('');setSelectedAirport('');setFocusedCode('');routePopup.current?.remove();action()}
 useEffect(()=>{
  const m=mapRef.current;if(!m||!ready)return;
  const markers:maplibregl.Marker[]=[];
  const features=groups.map(g=>({type:'Feature' as const,properties:{id:g.id,origin:g.origin,destination:g.destination,status:g.status,offset:g.offset,count:g.flights.length,flights:JSON.stringify(g.flights.map(f=>({number:f.number,date:f.date})))},geometry:{type:'LineString' as const,coordinates:greatCircle(airports[g.origin],airports[g.destination])}}));
  if(m.getLayer('route-hit'))m.removeLayer('route-hit');if(m.getLayer('routes'))m.removeLayer('routes');if(m.getLayer('route-halo'))m.removeLayer('route-halo');if(m.getSource('routes'))m.removeSource('routes');
  m.addSource('routes',{type:'geojson',data:{type:'FeatureCollection',features}});
  m.addLayer({id:'route-halo',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fffdfd','line-offset':['get','offset'],'line-width':6.5,'line-opacity':0.76}});
  m.addLayer({id:'routes',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-offset':['get','offset'],'line-width':3.3,'line-opacity':0.94,'line-color':['match',['get','status'],'Delayed',ROUTE_COLORS.delayed,'Minor delay',ROUTE_COLORS.minorDelay,'On time',ROUTE_COLORS.onTime,'Cancelled',ROUTE_COLORS.cancelled,'Upcoming',ROUTE_COLORS.upcoming,ROUTE_COLORS.unknown]}});
  m.addLayer({id:'route-hit',type:'line',source:'routes',layout:{'line-cap':'round','line-join':'round'},paint:{'line-color':'#fff','line-offset':['get','offset'],'line-width':18,'line-opacity':0.001}});
  const click=(e:maplibregl.MapLayerMouseEvent)=>{const p=e.features?.[0]?.properties;if(!p)return;setSelectedRoute(String(p.id));setSelectedAirport('');const statuses:Record<string,string>={Delayed:'延誤','Minor delay':'輕微延誤','On time':'準時',Cancelled:'取消',Upcoming:'待出發',Unknown:'待確認'};const node=document.createElement('div');node.className='map-popup-content';const details=JSON.parse(String(p.flights)) as {number:string;date:string}[];const title=document.createElement('strong');title.textContent=`${p.origin} → ${p.destination} · ${outcomeLabel(statuses[String(p.status)]||'待確認')} · ${countLabel(Number(p.count),'班航班','flight')}`;node.append(title);const list=document.createElement('div');list.className='map-route-flights';details.forEach(f=>{const item=document.createElement('div');item.textContent=`${f.date} · ${f.number}`;list.append(item)});node.append(list);routePopup.current?.remove();routePopup.current=new maplibregl.Popup().setLngLat(e.lngLat).setDOMContent(node).addTo(m)};
  m.on('click','route-hit',click);
  const codes=new Set(eligible.flatMap(f=>[f.origin,f.destination]));if(focusedCode&&airports[focusedCode])codes.add(focusedCode);
  codes.forEach(code=>{const a=airports[code],node=document.createElement('div');node.className='map-popup-content';node.textContent=`${a.code} · ${a.name} · ${displayCity(a.city,localizeCity)}, ${displayCountry(a.country,localizeCountry)}`;const target=document.createElement('div');target.className='airport-marker-target';target.setAttribute('role','button');target.setAttribute('tabindex','0');target.setAttribute('aria-pressed','false');target.setAttribute('aria-label',auditText(`機場 ${code}：${a.name}`,`Airport ${code}: ${a.name}`));const markerDot=document.createElement('span');markerDot.className='airport-marker';markerDot.dataset.airport=code;target.append(markerDot);const marker=new maplibregl.Marker({element:target,anchor:'center'}).setLngLat([a.lon,a.lat]).addTo(m);const openPopup=(event:Event)=>{event.stopPropagation();if(event instanceof MouseEvent&&event.detail>0){const targets=Array.from(m.getContainer().querySelectorAll<HTMLElement>('.airport-marker-target'));const nearest=targets.map(el=>{const box=el.getBoundingClientRect();return {el,distance:Math.hypot(event.clientX-(box.left+box.width/2),event.clientY-(box.top+box.height/2))}}).filter(x=>x.distance<=22).sort((a,b)=>a.distance-b.distance)[0]?.el;if(nearest&&nearest!==target){nearest.click();return}}setSelectedAirport(code);setSelectedRoute('');routePopup.current?.remove();routePopup.current=new maplibregl.Popup({offset:12}).setLngLat([a.lon,a.lat]).setDOMContent(node).addTo(m)};target.addEventListener('click',openPopup);target.addEventListener('keydown',event=>{if(event instanceof KeyboardEvent&&(event.key==='Enter'||event.key===' ')){event.preventDefault();target.click()}});markers.push(marker)});
  return()=>{m.off('click','route-hit',click);markers.forEach(x=>x.remove())};
 },[flights,airports,filter,year,limit,ready,focusedCode,uiLocale()]);
 useEffect(()=>{const m=mapRef.current;if(m?.getLayer('routes')){m.setPaintProperty('routes','line-width',['case',['==',['get','id'],selectedRoute],5,3.3]);m.setPaintProperty('route-halo','line-width',['case',['==',['get','id'],selectedRoute],9,6.5])}container.current?.querySelectorAll<HTMLElement>('.airport-marker').forEach(el=>{const selected=el.dataset.airport===selectedAirport;el.classList.toggle('is-selected',selected);el.parentElement?.setAttribute('aria-pressed',String(selected))})},[selectedRoute,selectedAirport,flights,airports,filter,year,limit,ready,focusedCode,uiLocale()]);
 useEffect(()=>{
  const m=mapRef.current,element=frame.current,a=focus&&airports[focus.code];if(!focus||!a||!m||!element||!ready)return;
  setFocusedCode(focus.code);setSelectedAirport(focus.code);setSelectedRoute('');routePopup.current?.remove();
  const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches,rect=element.getBoundingClientRect();
  const nav=document.querySelector('nav'),navStyle=nav&&getComputedStyle(nav),top=nav&&navStyle?.position==='sticky'?nav.getBoundingClientRect().bottom:0;
  const needsScroll=rect.top<top||rect.bottom>window.innerHeight-(window.innerWidth<=720?80:0);
  let timer=0,started=false;
  const start=()=>{if(started)return;started=true;window.removeEventListener('scrollend',start);window.clearTimeout(timer);m.flyTo({center:[a.lon,a.lat],zoom:5,duration:reduced?0:900});const node=document.createElement('div');node.className='map-popup-content';node.textContent=`${a.code} · ${a.name} · ${displayCity(a.city,localizeCity)}, ${displayCountry(a.country,localizeCountry)}`;routePopup.current=new maplibregl.Popup({offset:12}).setLngLat([a.lon,a.lat]).setDOMContent(node).addTo(m)};
  if(needsScroll){element.scrollIntoView({behavior:reduced?'auto':'smooth',block:'start'});if(reduced)start();else{window.addEventListener('scrollend',start,{once:true});timer=window.setTimeout(start,1200)}}else start();
  return()=>{window.removeEventListener('scrollend',start);window.clearTimeout(timer)};
 },[focus,airports,ready]);
 return <><div className="map-controls"><div className="map-filter-controls"><label>{uiText("航線篩選")}<select aria-label={uiText("航線篩選")} value={filter} onChange={event=>{const value=event.target.value as MapStatus;if(value!==filter)changeFilter(()=>setFilter(value))}}>{[['All','全部航班'],['Completed','已完成'],['Delayed','延誤'],['On time','準時'],['Upcoming','待出發'],['Cancelled','已取消']].map(([value,label])=><option key={value} value={value}>{uiText(label)}</option>)}</select></label><label>{uiText("年度")}<select aria-label={uiText("年度")} value={year} onChange={event=>{const value=event.target.value;if(value!==year)changeFilter(()=>setYear(value))}}><option value="all">{uiText("歷年")}</option>{years.map(y=><option key={y} value={y}>{y}</option>)}</select></label><div className="map-limit-row"><div className="map-limit"><span id="map-limit-label">{uiText("顯示數量")}</span><div className="map-limit-segments" role="group" aria-labelledby="map-limit-label">{[['5',auditText("5 班","5")],['10',auditText("10 班","10")],['20',auditText("20 班","20")],['all','全部']].map(([value,label])=><button key={value} type="button" aria-pressed={limit===value} onClick={()=>{if(value!==limit)changeFilter(()=>setLimit(value))}}>{uiText(label)}</button>)}</div></div><div className="map-actions"><button type="button" onClick={()=>fitRoutes(eligible)} aria-label={auditText("縮放至航線","Fit routes")} title={auditText("縮放至航線","Fit routes")} disabled={!eligible.length}><Maximize2 size={18} aria-hidden="true"/></button><button type="button" onClick={()=>mapRef.current?.flyTo({center:[0,20],zoom:1.1})} aria-label={auditText("重設世界地圖","Reset world map")} title={auditText("重設世界地圖","Reset world map")}><Globe2 size={18} aria-hidden="true"/></button></div></div></div></div><p className="map-count" aria-live="polite">{auditText("顯示 ","Showing ")}{eligible.length} / {selection.matching} {auditText("班可繪製航班"," mappable flights")}{selection.matching>eligible.length?auditText(" · 僅顯示部分符合條件的航班"," · Showing only some matching flights"):''}</p><div className="map-legend" aria-label={auditText("航線顏色圖例","Route color legend")}>{[['延誤',ROUTE_COLORS.delayed],['輕微延誤',ROUTE_COLORS.minorDelay],['準時',ROUTE_COLORS.onTime],['已取消',ROUTE_COLORS.cancelled],['待出發',ROUTE_COLORS.upcoming]].map(([label,color])=><span key={uiText(label)}><i style={{backgroundColor:color}} aria-hidden="true"/>{uiText(label)}</span>)}</div><div ref={frame} className="map-frame"><div ref={container} className="world-map" aria-label={auditText("互動式航線地圖","Interactive route map")}/>{status==='loading'&&<div className="map-status" role="status">{uiText("正在載入地圖…")}</div>}{status==='error'&&<div className="map-status" role="alert"><span>{auditText("無法載入地圖，請檢查網路連線後重試。","Unable to load map. Check your connection and retry.")}</span><button onClick={()=>setAttempt(n=>n+1)}>{uiText("重試地圖")}</button></div>}</div><p>{auditText("航線為機場間的示意路徑，並非實際飛行軌跡。地圖圖磚由 OpenFreeMap 與 OpenStreetMap contributors 提供；機場資料來自 OurAirports。","Routes are illustrative airport-to-airport paths, not actual flight tracks. Map tiles by OpenFreeMap and OpenStreetMap contributors; airport data by OurAirports.")}</p></>}

function readMapPreference(key:string,fallback:string,allowed?:string[]):string {
 try {
  const value=JSON.parse(localStorage.getItem('dq-map-preferences')||'{}')?.[key];
  return typeof value==='string'&&(allowed?allowed.includes(value):value==='all'||/^\d{4}$/.test(value))?value:fallback;
 } catch {return fallback;}
}
