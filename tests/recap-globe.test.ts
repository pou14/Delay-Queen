import {describe,it,expect} from 'vitest';
import * as THREE from 'three';
import {EARTH_RADIUS,globePoint,northAt,globeVisible,overviewGlobeFit,sphericalCamera} from '../src/recap/recapGlobe.js';
describe('spherical recap geography',()=>{
 it('places every point on a sphere with continuous longitude and correct north',()=>{
  for(const lon of [-180,-121,0,121,180,540])for(const lat of [-90,-40,0,45,90]){
   const p=globePoint(lon,lat);expect(p.length()).toBeCloseTo(EARTH_RADIUS);
   expect(p.distanceTo(globePoint(lon+360,lat))).toBeLessThan(1e-8);
   const up=p.normalize(),north=northAt(up);expect(north.length()).toBeCloseTo(1);expect(north.dot(up)).toBeCloseTo(0);
  }
  expect(globePoint(0,90).y).toBeCloseTo(EARTH_RADIUS);
  expect(globePoint(0,0,1).length()).toBeCloseTo(EARTH_RADIUS+1);
 });
 it('keeps the camera outside Earth and obscures far-side airports',()=>{
  const fit=overviewGlobeFit([{points:[[121,25],[160,45],[238,38]]}],{centerLon:180,centerLat:40});
  expect(fit.dual).toBe(false);
  for(let i=0;i<=20;i++){
   const v=sphericalCamera({target:[121,0,-25],position:[121,30,-10]},fit,i/20);
   expect(v.position.length()).toBeGreaterThan(EARTH_RADIUS);
   expect(v.up.length()).toBeCloseTo(1);
  }
  const camera=new THREE.Vector3(EARTH_RADIUS*4,0,0);
  expect(globeVisible(globePoint(0,0),camera)).toBe(true);
  expect(globeVisible(globePoint(180,0),camera)).toBe(false);
 });
 it('uses two hemispheres for a truly global network and preserves regional framing for nearby airports',()=>{
  expect(overviewGlobeFit([{points:[[0,0],[90,0],[180,0],[270,0]]}],{centerLon:135,centerLat:0}).dual).toBe(true);
  const local=overviewGlobeFit([{points:[[-122,38],[-118,34]]}],{centerLon:-120,centerLat:36});expect(local.local).toBe(true);expect(local.dual).toBe(false);
 });
});
