import {globeViewport} from './recapGlobeViewport.js';
// Bound memory while matching modern Retina displays, preserve 9:16 geometry.
export function recapPlaybackSize(cssWidth:number,cssHeight:number,dpr:number){
 const w=Math.max(1,cssWidth),h=Math.max(1,cssHeight);
 const density=Math.min(3,Math.max(1,Number.isFinite(dpr)?dpr:1),Math.sqrt(4500000/(w*h)));
 const width=Math.max(1,Math.floor(w*density)),height=Math.max(1,Math.floor(h*density));
 const fitted=Math.min(width,height*9/16);
 const artWidth=Math.min(1440,Math.max(1080,Math.ceil(fitted/9)*9));
 return {width,height,artWidth,artHeight:artWidth*16/9};
}
// Keep every word and route visible, with a full-bleed continuation of the
// artwork's edge colors on taller phone screens. Globe cards instead use
// clean branded gutters, because stretching a map edge duplicates geography.
// Exports remain 9:16.
export function presentRecap(source:HTMLCanvasElement,target:HTMLCanvasElement,mobile:boolean,clearance=0,edgeFill:'story'|'globe'='story'){
 const c=target.getContext('2d');if(!c)return;
 const w=target.width,h=target.height;
 const layout=globeViewport(w,h,clearance);
 const scale=layout.scale*720/source.width;
 const aw=source.width*scale,ah=source.height*scale;
 const x=layout.x*layout.scale;
 // Keep the top-right logo clear of floating controls on compact screens.
 const y=layout.top*layout.scale;
 c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.imageSmoothingEnabled=true;c.imageSmoothingQuality='high';c.clearRect(0,0,w,h);
 if(edgeFill==='globe'){
  // Keep the real spherical render inside its aspect-preserving viewport.
  // Never extrapolate land, water, route lines or labels into the margins.
  const bg=c.createLinearGradient(0,y,0,y+ah);
  bg.addColorStop(0,'#17132e');bg.addColorStop(.57,'#5d345e');bg.addColorStop(1,'#d982a4');
  c.fillStyle=bg;c.fillRect(0,0,w,h);
 }else if(mobile){
  if(y>0)c.drawImage(source,0,0,source.width,1,x,0,aw,y);
  if(y+ah<h)c.drawImage(source,0,source.height-1,source.width,1,x,y+ah,aw,h-y-ah);
  if(x>0){
   c.drawImage(source,0,0,1,source.height,0,0,x,h);
   c.drawImage(source,source.width-1,0,1,source.height,x+aw,0,w-x-aw,h);
  }
 }
 c.drawImage(source,x,y,aw,ah);
}
