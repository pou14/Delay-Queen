// The map fills its real viewport. Fit the 720x1280 overlay design uniformly,
// not the geography. This keeps text, pins and the globe circular at any ratio.
export function globeViewport(width,height,clearance=0){
 const w=Math.max(1,width),h=Math.max(1,height),scale=Math.min(w/720,h/1280);
 const logicalWidth=w/scale,logicalHeight=h/scale;
 const x=(logicalWidth-720)/2;
 // Extra top clearance is used only when the screen provides spare height.
 // On 9:16 exports the original framing and logo positions are unchanged.
 const top=Math.max(0,Math.min(logicalHeight-1280,Math.max((logicalHeight-1280)/2,clearance/scale-64)));
 return {scale,width:logicalWidth,height:logicalHeight,x,top,bottom:logicalHeight-1280};
}
