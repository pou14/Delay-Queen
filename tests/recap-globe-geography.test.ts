import {describe,it,expect} from 'vitest';
import {EARTH_RADIUS,globePoint} from '../src/recap/recapGlobe.js';
import {sphericalTriangle,globeVectorBuffers,globeCoastOpacity,globeNearPlane,createGlobeGeography} from '../src/recap/recapGlobeGeography.js';

describe('high-detail spherical vector geography',()=>{
 it('subdivides long land triangles into short edges without losing planar area',()=>{
  const a=[-120,20],b=[-50,50],c=[-125,70],area=(x:number[],y:number[],z:number[])=>Math.abs((y[0]-x[0])*(z[1]-x[1])-(y[1]-x[1])*(z[0]-x[0]))/2;
  let total=0,count=0;
  sphericalTriangle(a,b,c,(x:number[],y:number[],z:number[])=>{
   count++;total+=area(x,y,z);
   for(const [p,q] of [[x,y],[y,z],[z,x]])expect(Math.hypot(p[0]-q[0],p[1]-q[1])).toBeLessThanOrEqual(3.000001);
   const center=globePoint(x[0],x[1],.075).add(globePoint(y[0],y[1],.075)).add(globePoint(z[0],z[1],.075)).multiplyScalar(1/3);
   expect(center.length()).toBeGreaterThan(EARTH_RADIUS);
  });
  expect(count).toBeGreaterThan(100);expect(total).toBeCloseTo(area(a,b,c));
 });
 it('builds the full global land and boundary geometry once, with finite spherical coordinates',()=>{
  const b=globeVectorBuffers();
  expect(b.land.length).toBeGreaterThan(100000);
  expect(b.coasts.length).toBeGreaterThan(250000);
  expect(b.borders.length).toBeGreaterThan(100000);
  expect(b.land.length%9).toBe(0);expect(b.coasts.length%6).toBe(0);expect(b.borders.length%6).toBe(0);
  for(const [array,height] of [[b.land,.075],[b.coasts,.12],[b.borders,.105]] as const){
   for(let i=0;i<array.length;i+=Math.max(3,Math.floor(array.length/1800)*3)){
    expect(Math.hypot(array[i],array[i+1],array[i+2])).toBeCloseTo(EARTH_RADIUS+height,3);
   }
  }
  expect(globeVectorBuffers()).toBe(b);
 });
});

describe('clean globe level of detail',()=>{
 it('smoothly fades coastline strokes for global views and restores them on close zoom',()=>{
  expect(globeCoastOpacity(EARTH_RADIUS*1.1)).toBeCloseTo(.58);
  expect(globeCoastOpacity(EARTH_RADIUS*2)).toBeGreaterThan(0);
  expect(globeCoastOpacity(EARTH_RADIUS*2)).toBeLessThan(.58);
  expect(globeCoastOpacity(EARTH_RADIUS*2.6)).toBeCloseTo(0);
  expect(globeCoastOpacity(EARTH_RADIUS*5)).toBe(0);
  expect(globeCoastOpacity(EARTH_RADIUS*1.1)).toBeCloseTo(.58);
 });
 it('keeps land and coastlines without rendering country-border strokes',()=>{
  const {group,coastLines}=createGlobeGeography({land:'#faf9f6',coast:'#c7becb',border:'#d5ced6'});
  expect(group.children).toHaveLength(2);
  expect(group.children[0].isMesh).toBe(true);
  expect(group.children[1]).toBe(coastLines);
  group.traverse((object:any)=>{object.geometry?.dispose();object.material?.dispose()});
 });
 it('improves distant depth precision while keeping the surface inside the near plane',()=>{
  for(const altitude of [3,12,50,150,400]){
   const near=globeNearPlane(EARTH_RADIUS+altitude);
   expect(near).toBeGreaterThanOrEqual(.05);
   expect(near).toBeLessThan(altitude);
  }
  expect(globeNearPlane(EARTH_RADIUS*5)).toBeGreaterThan(10);
 });
});
