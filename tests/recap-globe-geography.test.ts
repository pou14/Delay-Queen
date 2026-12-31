import {describe,it,expect} from 'vitest';
import {EARTH_RADIUS,globePoint} from '../src/recap/recapGlobe.js';
import {sphericalTriangle,globeVectorBuffers} from '../src/recap/recapGlobeGeography.js';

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
