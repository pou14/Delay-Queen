import {createRecapZip,crc32Update} from '../src/recap/recapArchive';
import {afterEach,describe,expect,it,vi} from 'vitest';
import {exportFormat,exportRecap,cardFilename,cardVideoTimeline,exportCardImage} from '../src/recap/recapExport';
import {prepareRecap} from '../src/recap/recapData';
import {makeTimeline} from '../src/recap/recapTimeline';
afterEach(()=>vi.unstubAllGlobals());
describe('local video export',()=>{
 it('selects an actual supported format and reports unsupported browsers',()=>{class Canvas{captureStream(){return null}};vi.stubGlobal('HTMLCanvasElement',Canvas);vi.stubGlobal('MediaRecorder',class {static isTypeSupported(type:string){return type==='video/webm;codecs=vp8'}});expect(exportFormat()).toBe('video/webm;codecs=vp8');vi.stubGlobal('MediaRecorder',undefined);expect(exportFormat()).toBeNull()});
 it('stops captured tracks and releases the canvas when cancelled',async()=>{const stop=vi.fn();class Canvas{width=0;height=0;captureStream(){return {getTracks:()=>[{stop}]}}getContext(){return null}}const canvas=new Canvas();class Recorder{static isTypeSupported(type:string){return type==='video/webm'}state='inactive';onstop:()=>void=()=>{};ondataavailable=()=>{};onerror=()=>{};start(){this.state='recording'}stop(){this.state='inactive';queueMicrotask(()=>this.onstop())}}vi.stubGlobal('HTMLCanvasElement',Canvas);vi.stubGlobal('MediaRecorder',Recorder);vi.stubGlobal('document',{createElement:()=>canvas});vi.stubGlobal('requestAnimationFrame',()=>1);vi.stubGlobal('cancelAnimationFrame',vi.fn());const controller=new AbortController();const data=prepareRecap([],'2025',{});const result=exportRecap({data,scenes:makeTimeline(data),english:true,intensity:'mild',quality:'720',logo:null,reducedMotion:false,signal:controller.signal,progress:()=>{}});controller.abort();await expect(result).rejects.toMatchObject({name:'AbortError'});expect(stop).toHaveBeenCalledOnce();expect(canvas.width).toBe(0);expect(canvas.height).toBe(0)});
});

describe('individual card export',()=>{
 it('rebases a video card without mutating the full recap and gives every achievement page a distinct filename',()=>{
  const scene={id:'map' as const,start:8,duration:16};
  expect(cardVideoTimeline(scene)).toEqual([{id:'map',start:0,duration:16}]);expect(scene.start).toBe(8);
  expect(cardFilename('2026',{id:'achievements',start:20,duration:6,page:1},8,'png')).toBe('Delay-Queen-2026-09-achievements-2.png');
 });
 it('creates an image without a recorder and cleans up the 1080p canvas',async()=>{
  const canvas={width:0,height:0,getContext:()=>null,toBlob(cb:(value:Blob)=>void,type:string){expect(this.width).toBe(1080);expect(this.height).toBe(1920);expect(type).toBe('image/png');cb(new Blob(['fake png'],{type}))}};
  vi.stubGlobal('document',{createElement:()=>canvas});vi.stubGlobal('MediaRecorder',undefined);
  const data=prepareRecap([],'2025',{}),scenes=makeTimeline(data);
  const image=await exportCardImage({data,scenes,english:true,intensity:'savage',quality:'720',logo:null,reducedMotion:false,signal:new AbortController().signal,progress:()=>{}},scenes[0]);
  expect(image.type).toBe('image/png');expect(canvas.width).toBe(0);expect(canvas.height).toBe(0);
 });
 it('writes valid store-only ZIP headers, CRC, entry offsets and names',async()=>{
  const enc=new TextEncoder(),bytes=enc.encode('123456789');
  expect((crc32Update(0xffffffff,bytes)^0xffffffff)>>>0).toBe(0xcbf43926);
  const zip=await createRecapZip([{name:'one.png',blob:new Blob([bytes])},{name:'two.mp4',blob:new Blob(['video'])}],new AbortController().signal);
  const b=await zip.arrayBuffer(),v=new DataView(b),end=b.byteLength-22,central=v.getUint32(end+16,true);
  expect(zip.type).toBe('application/zip');expect(v.getUint32(0,true)).toBe(0x04034b50);expect(v.getUint32(14,true)).toBe(0xcbf43926);
  expect(v.getUint32(end,true)).toBe(0x06054b50);expect(v.getUint16(end+10,true)).toBe(2);
  expect(v.getUint32(central,true)).toBe(0x02014b50);expect(v.getUint32(central+42,true)).toBe(0);
  const second=central+46+7;expect(v.getUint32(second+42,true)).toBe(30+7+9);
 });
 it('rejects cancellation and duplicate archive names',async()=>{
  const abort=new AbortController();abort.abort();await expect(createRecapZip([{name:'a.png',blob:new Blob(['x'])}],abort.signal)).rejects.toMatchObject({name:'AbortError'});
  const entry={name:'a.png',blob:new Blob(['x'])};await expect(createRecapZip([entry,entry],new AbortController().signal)).rejects.toThrow('duplicate');
 });
});
