import {describe,it,expect} from 'vitest';
import {recapPlaybackSize} from '../src/recap/recapViewport';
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
