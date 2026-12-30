// Original, locally synthesized electronic travel soundtrack. No external audio.
let context:AudioContext|undefined;
let buffer:AudioBuffer|undefined;
export function unlockRecapAudio():AudioContext|undefined{
 try{
  if(typeof AudioContext==='undefined')return;
  context??=new AudioContext();
  if(context.state==='suspended')void context.resume().catch(()=>{});
  return context;
 }catch{return undefined}
}
const hz=(n:number)=>440*2**((n-69)/12);
function soundtrack(ctx:AudioContext){
 if(buffer&&buffer.sampleRate===ctx.sampleRate)return buffer;
 const rate=ctx.sampleRate,beat=60/112,bar=beat*4,length=Math.round(bar*8*rate);
 const audio=ctx.createBuffer(1,length,rate),out=audio.getChannelData(0);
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
 buffer=audio;return audio;
}
export function createRecapSound(ctx:AudioContext,destination:AudioNode=ctx.destination){
 const source=ctx.createBufferSource(),gain=ctx.createGain();
 source.buffer=soundtrack(ctx);source.loop=true;source.connect(gain);gain.connect(destination);
 gain.gain.value=0;
 let started=false,stopped=false;
 return {
  start(){if(started||stopped)return;started=true;source.start()},
  volume(value:number){if(stopped)return;gain.gain.cancelScheduledValues(ctx.currentTime);gain.gain.setTargetAtTime(value,ctx.currentTime,.055)},
  stop(){if(stopped)return;stopped=true;try{if(started)source.stop()}catch{}source.disconnect();gain.disconnect()}
 };
}
