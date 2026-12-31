import {describe,it,expect} from 'vitest';
import {EARTH_RADIUS,globePoint,orbitFromCamera,orbitGlobe,globeOrbitCamera} from '../src/recap/recapGlobe.js';
import {globeGesture} from '../src/recap/recapGlobeGestures';
describe('post-animation globe interaction',()=>{
 it('preserves the settled camera and orbits without leaving Earth or rolling north',()=>{
  const initial=globePoint(121,25,150),state=orbitFromCamera(initial);
  expect(globeOrbitCamera(state).position.distanceTo(initial)).toBeLessThan(1e-8);
  const moved=orbitGlobe(state,120,60,1.5),view=globeOrbitCamera(moved);
  expect(moved.lon).toBeLessThan(state.lon);expect(moved.lat).toBeGreaterThan(state.lat);
  expect(moved.altitude).toBeCloseTo(100);
  expect(view.up.dot(view.position.clone().normalize())).toBeCloseTo(0);
  expect(view.position.length()).toBeGreaterThan(EARTH_RADIUS);
  const close=orbitGlobe(moved,1e6,1e6,1e6);
  expect(close.altitude).toBe(3);expect(close.lat).toBe(89.5);expect(Math.abs(close.lon)).toBeLessThanOrEqual(180);
  expect(orbitGlobe(close,0,0,1e-9).altitude).toBe(400);
  expect(orbitGlobe(close,NaN,0,1)).toEqual(close);
 });
 it('normalizes drag and pinch gestures to the same logical viewport',()=>{
  expect(globeGesture([{x:10,y:20}],[{x:40,y:30}],360)).toEqual({dx:60,dy:20,zoom:1});
  expect(globeGesture([{x:100,y:100},{x:200,y:100}],[{x:60,y:120},{x:260,y:120}],720)).toEqual({dx:10,dy:20,zoom:2});
  expect(globeGesture([{x:10,y:10}],[],360)).toBeNull();
  expect(globeGesture([{x:10,y:10}],[{x:20,y:20}],0)).toBeNull();
 });
});
