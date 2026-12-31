// All header artwork uses a single 1080 × 1920 reference frame.
export const recapHeader={x:78,brandY:142,brandSize:28,titleY:238,titleSize:32,dividerY:275,right:1002,logoX:862,logoY:96,logoSize:120} as const;
export function drawRecapHeader(c:CanvasRenderingContext2D,year:string,kicker:string){
 const h=recapHeader;
 c.save();
 c.textAlign='left';c.textBaseline='alphabetic';
 c.fillStyle='#efc5dc';c.font=`700 ${h.brandSize}px system-ui, sans-serif`;c.fillText('DELAY QUEEN  /  '+year,h.x,h.brandY,940);
 c.fillStyle='#d9ccd9';c.font=`700 ${h.titleSize}px system-ui, sans-serif`;c.fillText(kicker,h.x,h.titleY,940);
 c.strokeStyle='#ffffff55';c.lineWidth=2;c.beginPath();c.moveTo(h.x,h.dividerY);c.lineTo(h.right,h.dividerY);c.stroke();
 c.restore();
}
