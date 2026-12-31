import {describe,it,expect,vi} from 'vitest';
import {recapPlaybackSize,presentRecap} from '../src/recap/recapViewport';
import {globeViewport} from '../src/recap/recapGlobeViewport.js';
import {recapWave,synthesizeRecapSamples} from '../src/recap/recapSound';
describe('Retina recap playback sizing',()=>{
 it('renders a 3x phone at native pixels without upscaling artwork',()=>{
  expect(recapPlaybackSize(430,932,3)).toEqual({width:1290,height:2796,artWidth:1296,artHeight:2304});
  expect(recapPlaybackSize(390,844,3)).toEqual({width:1170,height:2532,artWidth:1170,artHeight:2080});
 });
 it('uses at least 1080p artwork and bounds large screens',()=>{
  expect(recapPlaybackSize(320,568,1).artWidth).toBe(1080);
  const large=recapPlaybackSize(3000,5000,4);
  expect(large.width*large.height).toBeLessThanOrEqual(4500000);
  expect(large.artWidth).toBe(1440);expect(large.artHeight).toBe(2560);
 });
});
describe('native recap soundtrack',()=>{
 it('encodes the original synthesized loop in standard mono PCM WAV',()=>{
  const samples=synthesizeRecapSamples(8000),buffer=recapWave(samples,8000),v=new DataView(buffer);
  expect(samples.length).toBeGreaterThan(8000*16);
  expect(samples.some(x=>Math.abs(x)>.01)).toBe(true);
  expect(String.fromCharCode(...new Uint8Array(buffer,0,4))).toBe('RIFF');
  expect(v.getUint16(20,true)).toBe(1);expect(v.getUint16(22,true)).toBe(1);
  expect(v.getUint32(24,true)).toBe(8000);expect(v.getUint16(34,true)).toBe(16);
  expect(v.getUint32(40,true)).toBe(samples.length*2);
 });
});

describe('globe viewport edge fill',()=>{
 for(const [width,height] of [[900,1200],[1170,2532],[1080,1920]]){
  it(`does not smear geography into unused pixels at ${width}x${height}`,()=>{
   const source={width:1080,height:1920} as HTMLCanvasElement;
   const gradient={addColorStop:vi.fn()};
   const context={setTransform:vi.fn(),clearRect:vi.fn(),fillRect:vi.fn(),createLinearGradient:vi.fn(()=>gradient),drawImage:vi.fn()};
   const target={width,height,getContext:()=>context} as unknown as HTMLCanvasElement;
   presentRecap(source,target,true,0,'globe');
   expect(context.fillRect).toHaveBeenCalledWith(0,0,width,height);
   // Exactly one complete map draw, never one-pixel edge samples.
   expect(context.drawImage).toHaveBeenCalledTimes(1);
   const [image,x,y,w,h]=context.drawImage.mock.calls[0] as unknown as [HTMLCanvasElement,number,number,number,number];
   expect(image).toBe(source);expect(w/h).toBeCloseTo(9/16);
   expect(x).toBeGreaterThanOrEqual(0);expect(y).toBeGreaterThanOrEqual(0);
   expect(x+w).toBeLessThanOrEqual(width+.001);expect(y+h).toBeLessThanOrEqual(height+.001);
  });
 }
 it('retains the existing edge-color treatment for non-map cards',()=>{
  const context={setTransform:vi.fn(),clearRect:vi.fn(),drawImage:vi.fn()};
  presentRecap({width:1080,height:1920} as HTMLCanvasElement,{width:900,height:1200,getContext:()=>context} as unknown as HTMLCanvasElement,true);
  expect(context.drawImage.mock.calls.length).toBeGreaterThan(1);
 });
});

describe('native full-bleed globe viewport',()=>{
 for(const [w,h] of [[900,1200],[1170,2532],[1080,1920],[1600,900]]){
  it(`fits camera and overlay into the actual ${w}x${h} map viewport`,()=>{
   const v=globeViewport(w,h,100);
   expect(v.width*v.scale).toBeCloseTo(w);expect(v.height*v.scale).toBeCloseTo(h);
   expect(v.width/v.height).toBeCloseTo(w/h);
   expect(v.width).toBeGreaterThanOrEqual(720-1e-7);expect(v.height).toBeGreaterThanOrEqual(1280-1e-7);
   expect(v.x).toBeGreaterThanOrEqual(-1e-7);expect(v.top).toBeGreaterThanOrEqual(0);
   expect(v.x+720).toBeLessThanOrEqual(v.width+1e-7);expect(v.top+1280).toBeLessThanOrEqual(v.height+1e-7);
  });
 }
 it('preserves the original 9:16 export overlay coordinates',()=>{
  expect(globeViewport(1080,1920)).toEqual({scale:1.5,width:720,height:1280,x:0,top:0,bottom:0});
 });
});
