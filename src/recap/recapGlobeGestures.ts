// Input stays on the interactive surface, separate from story navigation.
// Movement is expressed in the renderer's 720px logical width; pinch ratios
// are independent of device pixel density. No animation or network request.
export type GlobePoint={x:number;y:number};
export type GlobeGesture={dx:number;dy:number;zoom:number};
export function globeGesture(before:GlobePoint[],after:GlobePoint[],width:number):GlobeGesture|null{
 if(!before.length||before.length!==after.length||before.length>2||!(width>0))return null;
 const mean=(pts:GlobePoint[],axis:'x'|'y')=>pts.reduce((sum,p)=>sum+p[axis],0)/pts.length;
 const distance=(pts:GlobePoint[])=>Math.hypot(pts[1].x-pts[0].x,pts[1].y-pts[0].y);
 const zoom=before.length===2?Math.max(.5,Math.min(2,distance(after)/Math.max(1,distance(before)))):1;
 return {dx:(mean(after,'x')-mean(before,'x'))*720/width,dy:(mean(after,'y')-mean(before,'y'))*720/width,zoom};
}
export function bindGlobeGestures(element:HTMLElement,move:(dx:number,dy:number,zoom:number)=>void){
 const pointers=new Map<number,GlobePoint>();
 const down=(event:PointerEvent)=>{
  if((event.pointerType==='mouse'&&event.button!==0)||pointers.size>=2)return;
  event.preventDefault();pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  try{element.setPointerCapture(event.pointerId)}catch{/* synthetic/cancelled pointer */}
  if(event.pointerType==='mouse')element.focus({preventScroll:true});
 };
 const update=(event:PointerEvent)=>{
  if(!pointers.has(event.pointerId))return;
  event.preventDefault();
  const before=[...pointers.values()];pointers.set(event.pointerId,{x:event.clientX,y:event.clientY});
  const rect=element.getBoundingClientRect(),width=Math.min(rect.width,rect.height*9/16);
  const delta=globeGesture(before,[...pointers.values()],width);
  if(delta&&(delta.dx||delta.dy||delta.zoom!==1))move(delta.dx,delta.dy,delta.zoom);
 };
 const end=(event:PointerEvent)=>{pointers.delete(event.pointerId)};
 const wheel=(event:WheelEvent)=>{
  event.preventDefault();
  const pixels=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?element.clientHeight:1);
  if(pixels)move(0,0,Math.exp(-Math.max(-500,Math.min(500,pixels))*.0018));
 };
 element.addEventListener('pointerdown',down);
 element.addEventListener('pointermove',update);
 for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)element.addEventListener(name,end);
 element.addEventListener('wheel',wheel,{passive:false});
 return ()=>{
  element.removeEventListener('pointerdown',down);element.removeEventListener('pointermove',update);
  for(const name of ['pointerup','pointercancel','lostpointercapture'] as const)element.removeEventListener(name,end);
  element.removeEventListener('wheel',wheel);
  for(const id of pointers.keys())if(element.hasPointerCapture(id))element.releasePointerCapture(id);
  pointers.clear();
 };
}
