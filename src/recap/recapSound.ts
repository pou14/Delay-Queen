// Original locally synthesized soundtrack; no network audio.
const hz=(n:number)=>440*2**((n-69)/12);
export function synthesizeRecapSamples(rate=44100){
 const beat=60/112,bar=beat*4,length=Math.round(bar*8*rate),out=new Float32Array(length);
 const chords=[[50,57,62,65],[46,53,58,62],[53,60,65,69],[48,55,60,64]];
 const note=(start:number,duration:number,midi:number,volume:number,kind:'pad'|'pluck'|'bass')=>{
  const f=hz(midi),count=Math.floor(duration*rate),offset=Math.round(start*rate);
  for(let i=0;i<count;i++){
   const t=i/rate,attack=kind==='pad'?.15:.012,release=kind==='pad'?.3:.09;
   const envelope=Math.min(1,t/attack)*Math.min(1,(duration-t)/release)*(kind==='pluck'?Math.exp(-t*5):1);
   const phase=2*Math.PI*f*t;
   const wave=Math.sin(phase)+.18*Math.sin(phase*2)+ (kind==='pad'?.12*Math.sin(phase*1.003):0);
   out[(offset+i)%length]+=wave*volume*envelope;
  }
 };
 for(let b=0;b<8;b++){
  const chord=chords[b%4],start=b*bar;
  for(const n of chord)note(start,bar+.18,n+12,.022,'pad');
  for(let k=0;k<8;k++){
   note(start+k*beat/2,beat*.64,chord[[0,2,1,3,0,1,2,3][k]]+24,.035,'pluck');
   if(k%2===0)note(start+k*beat/2,beat*.8,chord[0]-12,.055,'bass');
   // Soft synthesized kick and deterministic, short hi-hat.
   const offset=Math.round((start+k*beat/2)*rate);
   for(let i=0;i<Math.floor(.15*rate);i++){
    const t=i/rate;
    const kick=k%2===0?Math.sin(2*Math.PI*(52*t+1.4*(1-Math.exp(-t*35))))*Math.exp(-t*30)*.12:0;
    const hat=(Math.sin(i*17.13)*Math.sin(i*3.79))*Math.exp(-t*85)*.026;
    out[(offset+i)%length]+=kick+hat;
   }
  }
 }
 for(let i=0;i<length;i++)out[i]=Math.tanh(out[i]*1.6);
 return out;
}

export function recapWave(samples:Float32Array,rate:number){
 const bytes=new ArrayBuffer(44+samples.length*2),v=new DataView(bytes);
 const tag=(at:number,value:string)=>{for(let i=0;i<value.length;i++)v.setUint8(at+i,value.charCodeAt(i))};
 tag(0,'RIFF');v.setUint32(4,bytes.byteLength-8,true);tag(8,'WAVE');tag(12,'fmt ');
 v.setUint32(16,16,true);v.setUint16(20,1,true);v.setUint16(22,1,true);
 v.setUint32(24,rate,true);v.setUint32(28,rate*2,true);v.setUint16(32,2,true);v.setUint16(34,16,true);
 tag(36,'data');v.setUint32(40,samples.length*2,true);
 for(let i=0;i<samples.length;i++)v.setInt16(44+i*2,Math.round(Math.max(-1,Math.min(1,samples[i]*.7))*32767),true);
 return bytes;
}
let soundtrackBlob:Blob|undefined;
function audioSource(){
 const rate=44100;
 soundtrackBlob??=new Blob([recapWave(synthesizeRecapSamples(rate),rate)],{type:'audio/wav'});
 return URL.createObjectURL(soundtrackBlob);
}
export type RecapAudioState='idle'|'loading'|'playing'|'blocked';
// Start native media directly from the Play Recap gesture before lazy loading.
export function createRecapPlayback(){
 let media:HTMLAudioElement|undefined,url:string|undefined,state:RecapAudioState='idle',generation=0,desired=false,disposed=false;
 const listeners=new Set<(state:RecapAudioState)=>void>();
 const publish=(next:RecapAudioState)=>{if(disposed||state===next)return;state=next;for(const fn of listeners)fn(state)};
 const onPlaying=()=>{if(desired)publish('playing')};
 const onPause=()=>{if(desired)publish('blocked')};
 const onError=()=>{if(desired)publish('blocked')};
 const onWaiting=()=>{if(desired&&state==='playing')publish('loading')};
 const pause=()=>{desired=false;generation++;media?.pause();publish('idle')};
 const play=(retry=false)=>{
  if(disposed||document.hidden||state==='playing'||state==='loading'||(state==='blocked'&&!retry))return;
  desired=true;const token=++generation;
  try{
   if(!media){
    media=new Audio();media.loop=true;media.preload='auto';
    media.addEventListener('playing',onPlaying);media.addEventListener('pause',onPause);media.addEventListener('error',onError);media.addEventListener('waiting',onWaiting);
    url=audioSource();media.src=url;
   }
   publish('loading');
   const result=media.play();
   void Promise.resolve(result).then(()=>{if(token===generation&&desired&&!media?.paused)publish('playing')},()=>{if(token===generation&&desired)publish('blocked')});
  }catch{if(token===generation&&desired)publish('blocked')}
 };
 return {get state(){return state},play,pause,subscribe(fn:(state:RecapAudioState)=>void){listeners.add(fn);fn(state);return()=>{listeners.delete(fn)}},dispose(){
  if(disposed)return;pause();disposed=true;listeners.clear();
  if(media){media.removeEventListener('playing',onPlaying);media.removeEventListener('pause',onPause);media.removeEventListener('error',onError);media.removeEventListener('waiting',onWaiting);media.removeAttribute('src');media.load()}
  if(url)URL.revokeObjectURL(url);media=undefined;url=undefined;
 }};
}
export type RecapPlayback=ReturnType<typeof createRecapPlayback>;
