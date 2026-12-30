// ZIP32 store-only archive: PNG and video are already compressed.
// Keep blobs separate and calculate checksums in chunks to avoid copying a
// complete video into a single large ArrayBuffer on mobile.
export type ArchiveEntry={name:string;blob:Blob};
const table=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0});
export function crc32Update(crc:number,bytes:Uint8Array){for(const b of bytes)crc=table[(crc^b)&255]^(crc>>>8);return crc>>>0}
function cancelled(signal:AbortSignal){if(signal.aborted)throw new DOMException('Cancelled','AbortError')}
export async function createRecapZip(entries:readonly ArchiveEntry[],signal:AbortSignal):Promise<Blob>{
 const local:BlobPart[]=[],central:BlobPart[]=[];let offset=0,centralSize=0;
 const names=new Set<string>();
 if(entries.length>65535)throw Error('Too many archive entries');
 for(const entry of entries){
  cancelled(signal);
  if(!/^[A-Za-z0-9._-]+$/.test(entry.name)||names.has(entry.name))throw Error('Invalid or duplicate archive filename');
  names.add(entry.name);
  const name=new TextEncoder().encode(entry.name),size=entry.blob.size;
  if(size>0xffffffff||offset+30+name.length+size>0xffffffff)throw Error('Archive too large');
  let crc=0xffffffff;
  for(let i=0;i<size;i+=1024*1024){cancelled(signal);crc=crc32Update(crc,new Uint8Array(await entry.blob.slice(i,i+1024*1024).arrayBuffer()))}
  crc=(crc^0xffffffff)>>>0;
  const l=new ArrayBuffer(30),lv=new DataView(l);
  lv.setUint32(0,0x04034b50,true);lv.setUint16(4,20,true);lv.setUint16(12,33,true);
  lv.setUint32(14,crc,true);lv.setUint32(18,size,true);lv.setUint32(22,size,true);lv.setUint16(26,name.length,true);
  local.push(l,name,entry.blob);
  const c=new ArrayBuffer(46),cv=new DataView(c);
  cv.setUint32(0,0x02014b50,true);cv.setUint16(4,20,true);cv.setUint16(6,20,true);cv.setUint16(14,33,true);
  cv.setUint32(16,crc,true);cv.setUint32(20,size,true);cv.setUint32(24,size,true);cv.setUint16(28,name.length,true);cv.setUint32(42,offset,true);
  central.push(c,name);centralSize+=46+name.length;offset+=30+name.length+size;
 }
 cancelled(signal);
 if(offset+centralSize+22>0xffffffff)throw Error('Archive too large');
 const end=new ArrayBuffer(22),ev=new DataView(end);
 ev.setUint32(0,0x06054b50,true);ev.setUint16(8,entries.length,true);ev.setUint16(10,entries.length,true);ev.setUint32(12,centralSize,true);ev.setUint32(16,offset,true);
 return new Blob([...local,...central,end],{type:'application/zip'});
}
