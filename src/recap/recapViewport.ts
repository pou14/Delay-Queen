// Keep every word and route visible, with a full-bleed continuation of the
// artwork's edge colors on taller phone screens. Exports remain 9:16.
export function presentRecap(source:HTMLCanvasElement,target:HTMLCanvasElement,mobile:boolean,clearance=0){
 const c=target.getContext('2d');if(!c)return;
 const w=target.width,h=target.height;
 const scale=Math.min(w/source.width,h/source.height);
 const aw=source.width*scale,ah=source.height*scale;
 const x=(w-aw)/2;
 // Keep the top-right logo clear of floating controls on compact screens.
 const y=Math.max(0,Math.min(h-ah,Math.max((h-ah)/2,clearance-ah*.05)));
 c.setTransform(1,0,0,1,0,0);c.globalAlpha=1;c.clearRect(0,0,w,h);
 if(mobile){
  if(y>0)c.drawImage(source,0,0,source.width,1,x,0,aw,y);
  if(y+ah<h)c.drawImage(source,0,source.height-1,source.width,1,x,y+ah,aw,h-y-ah);
  if(x>0){
   c.drawImage(source,0,0,1,source.height,0,0,x,h);
   c.drawImage(source,source.width-1,0,1,source.height,x+aw,0,w-x-aw,h);
  }
 }
 c.drawImage(source,x,y,aw,ah);
}
