import type {RecapData} from './recapData';
import type {Intensity} from './recapNarration';
import {durationOf,type Scene} from './recapTimeline';
import {renderRecap,renderRecapCard} from './recapRenderer';
import {createRecapZip,type ArchiveEntry} from './recapArchive';
import {loadRecapMontage} from './recapMontage';
import type {MontageRenderer} from './recap3d.js';
export function exportFormat(){if(typeof MediaRecorder==='undefined'||!HTMLCanvasElement.prototype.captureStream)return null;return ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type))??null}
export type RecapExportOptions={data:RecapData;scenes:Scene[];english:boolean;intensity:Intensity;quality:'720'|'1080';logo:HTMLImageElement|null;reducedMotion:boolean;signal:AbortSignal;progress:(value:number)=>void;use3d?:boolean};
export async function exportRecap(options:RecapExportOptions):Promise<{blob:Blob;extension:string}>{
 const {data,scenes,english,intensity,quality,logo,reducedMotion,signal,progress}=options;if(data.scope!=='export')throw new Error('Private recap cannot be exported');const mime=exportFormat();if(!mime)throw new Error('unsupported');if(signal.aborted)throw new DOMException('Cancelled','AbortError');
 const canvas=document.createElement('canvas');canvas.width=quality==='1080'?1080:720;canvas.height=quality==='1080'?1920:1280;const stream=canvas.captureStream(30);let recorder:MediaRecorder|undefined;let frame=0;let abort=()=>{};let montage:MontageRenderer|null=null;
 try {if(options.use3d&&data.routes.length&&scenes.some(s=>s.id==='map')){montage=await loadRecapMontage(data,english,canvas.width);if(signal.aborted)throw new DOMException('Cancelled','AbortError')}
  const chunks:Blob[]=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:quality==='1080'?8000000:4000000});const recording=recorder;
  const stopped=new Promise<Blob>((resolve,reject)=>{recording.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recording.onerror=()=>reject(new Error('recorder'));recording.onstop=()=>signal.aborted?reject(new DOMException('Cancelled','AbortError')):resolve(new Blob(chunks,{type:mime.split(';')[0]}))});
  const total=durationOf(scenes);let start=0;
  abort=()=>{cancelAnimationFrame(frame);if(recording.state!=='inactive')recording.stop()};signal.addEventListener('abort',abort,{once:true});
  const drawAt=(t:number)=>{renderRecap(canvas,data,scenes,t,english,intensity,logo,reducedMotion,montage);exportCredit(canvas,data)};
  drawAt(0);recording.start(1000);
  let renderError:unknown;const draw=(now:number)=>{try{if(!start)start=now;const t=Math.min(total,(now-start)/1000);drawAt(t);progress(t/total);if(t>=total){if(recording.state!=='inactive')recording.stop()}else frame=requestAnimationFrame(draw)}catch(e){renderError=e;if(recording.state!=='inactive')recording.stop()}};frame=requestAnimationFrame(draw);
  const blob=await stopped;if(renderError)throw renderError;if(!blob.size)throw new Error('empty');return {blob,extension:mime.startsWith('video/mp4')?'mp4':'webm'};
 } finally {cancelAnimationFrame(frame);signal.removeEventListener('abort',abort);if(recorder&&recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(t=>t.stop());montage?.dispose();canvas.width=canvas.height=0}
}

// Every independently shareable file must retain the attribution even if
// the viewer never shares the final summary card.
function exportCredit(canvas:HTMLCanvasElement,data:RecapData){
 if(!data.flightaware&&!data.aerodatabox)return;
 const c=canvas.getContext('2d');if(!c)return;
 c.save();c.setTransform(canvas.width/1080,0,0,canvas.height/1920,0,0);c.globalAlpha=1;
 c.fillStyle='#21172c';c.fillRect(0,1880,1080,40);c.fillStyle='#ffffff';
 c.font='500 21px system-ui, sans-serif';c.textAlign='center';c.textBaseline='middle';c.fillText([data.flightaware?'Contains AeroAPI data © FlightAware LLC':'',data.aerodatabox?'Flight data: AeroDataBox':''].filter(Boolean).join(' · '),540,1900,1020);c.restore();
}
function checkAbort(signal:AbortSignal){if(signal.aborted)throw new DOMException('Cancelled','AbortError')}
export function cardFilename(year:string,scene:Scene,index:number,extension:string){
 return `Delay-Queen-${year}-${String(index+1).padStart(2,'0')}-${scene.id}${scene.page===undefined?'':`-${scene.page+1}`}.${extension}`;
}
export function cardVideoTimeline(scene:Scene):Scene[]{return [{...scene,start:0}]}
export async function exportCardImage(options:RecapExportOptions,scene:Scene):Promise<Blob>{
 const {data,english,intensity,logo,signal}=options;
 if(data.scope!=='export')throw new Error('Private recap cannot be exported');
 checkAbort(signal);
 const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1920;
 let montage:MontageRenderer|null=null;
 try{
  if(logo&&!logo.complete)await logo.decode().catch(()=>{});
  if(typeof document.fonts!=='undefined')await document.fonts.ready;
  checkAbort(signal);
  if(scene.id==='map'&&options.use3d&&data.routes.length)montage=await loadRecapMontage(data,english,1080);
  checkAbort(signal);
  // The simplified renderer has an 8.8s introductory chase; guarantee its
  // network reveal is complete even on a very short annual itinerary.
  const card=scene.id==='map'&&!montage?{...scene,duration:Math.max(17,scene.duration)}:scene;
  renderRecapCard(canvas,data,card,card.duration,english,intensity,logo,false,montage);
  exportCredit(canvas,data);
  const blob=await new Promise<Blob>((resolve,reject)=>canvas.toBlob(value=>value?resolve(value):reject(Error('PNG encoding failed')),'image/png'));
  checkAbort(signal);return blob;
 }finally{montage?.dispose();canvas.width=canvas.height=0}
}
export async function exportCardVideo(options:RecapExportOptions,scene:Scene){
 // A standalone flight clip begins at its own first frame, not the intro.
 // Always animate the clip regardless of the viewer's reduced-motion setting.
 return exportRecap({...options,scenes:cardVideoTimeline(scene),reducedMotion:false});
}
export async function exportCardCollection(options:RecapExportOptions,includeMapVideo:boolean):Promise<Blob>{
 const {data,scenes,signal,progress}=options;
 const entries:ArchiveEntry[]=[];
 const map=scenes.find(s=>s.id==='map'),video=!!map&&includeMapVideo;
 // Weight the real-time clip more heavily than instantaneous still renders.
 const imageWeight=scenes.length,videoWeight=video?Math.max(1,map!.duration):0,total=imageWeight+videoWeight+1;
 for(let i=0;i<scenes.length;i++){
  checkAbort(signal);const scene=scenes[i],blob=await exportCardImage(options,scene);
  entries.push({name:cardFilename(data.year,scene,i,'png'),blob});progress((i+1)/total);
 }
 if(video&&map){
  const result=await exportCardVideo({...options,progress:p=>progress((imageWeight+p*videoWeight)/total)},map);
  entries.push({name:cardFilename(data.year,map,scenes.indexOf(map),result.extension),blob:result.blob});
 }
 checkAbort(signal);
 const zip=await createRecapZip(entries,signal);progress(1);return zip;
}
