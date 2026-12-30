import type {RecapData} from './recapData';
import type {Intensity} from './recapNarration';
import {durationOf,type Scene} from './recapTimeline';
import {renderRecap} from './recapRenderer';
export function exportFormat(){if(typeof MediaRecorder==='undefined'||!HTMLCanvasElement.prototype.captureStream)return null;return ['video/mp4;codecs=avc1.42E01E','video/mp4','video/webm;codecs=vp9','video/webm;codecs=vp8','video/webm'].find(type=>MediaRecorder.isTypeSupported(type))??null}
export async function exportRecap(options:{data:RecapData;scenes:Scene[];english:boolean;intensity:Intensity;quality:'720'|'1080';logo:HTMLImageElement|null;reducedMotion:boolean;signal:AbortSignal;progress:(value:number)=>void}):Promise<{blob:Blob;extension:string}>{
 const {data,scenes,english,intensity,quality,logo,reducedMotion,signal,progress}=options;const mime=exportFormat();if(!mime)throw new Error('unsupported');if(signal.aborted)throw new DOMException('Cancelled','AbortError');
 const canvas=document.createElement('canvas');canvas.width=quality==='1080'?1080:720;canvas.height=quality==='1080'?1920:1280;const stream=canvas.captureStream(30);let recorder:MediaRecorder|undefined;let frame=0;let abort=()=>{};
 try {const chunks:Blob[]=[];recorder=new MediaRecorder(stream,{mimeType:mime,videoBitsPerSecond:quality==='1080'?8000000:4000000});const recording=recorder;
  const stopped=new Promise<Blob>((resolve,reject)=>{recording.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};recording.onerror=()=>reject(new Error('recorder'));recording.onstop=()=>signal.aborted?reject(new DOMException('Cancelled','AbortError')):resolve(new Blob(chunks,{type:mime.split(';')[0]}))});
  const total=durationOf(scenes);let start=0;
  abort=()=>{cancelAnimationFrame(frame);if(recording.state!=='inactive')recording.stop()};signal.addEventListener('abort',abort,{once:true});
  renderRecap(canvas,data,scenes,0,english,intensity,logo,reducedMotion);recording.start(1000);
  const draw=(now:number)=>{if(!start)start=now;const t=Math.min(total,(now-start)/1000);renderRecap(canvas,data,scenes,t,english,intensity,logo,reducedMotion);progress(t/total);if(t>=total){if(recording.state!=='inactive')recording.stop()}else frame=requestAnimationFrame(draw)};frame=requestAnimationFrame(draw);
  const blob=await stopped;if(!blob.size)throw new Error('empty');return {blob,extension:mime.startsWith('video/mp4')?'mp4':'webm'};
 } finally {cancelAnimationFrame(frame);signal.removeEventListener('abort',abort);if(recorder&&recorder.state!=='inactive')recorder.stop();stream.getTracks().forEach(t=>t.stop());canvas.width=canvas.height=0}
}
