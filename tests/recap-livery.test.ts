import {describe,expect,it} from 'vitest';
import * as THREE from 'three';
import {addUpperFuselageLogo} from '../src/recap/recapLivery.js';

describe('upper fuselage livery',()=>{
 it('projects the top logo onto the fuselage skin without modifying the tail or wings',()=>{
  const model=new THREE.Group();
  const paint=new THREE.MeshStandardMaterial();paint.name='paint_white';
  const body=new THREE.Mesh(new THREE.CylinderGeometry(2,2,38,64),paint);
  body.name='fuselage';body.rotation.x=Math.PI/2;body.position.y=4;model.add(body);
  const fin=new THREE.Mesh(new THREE.BoxGeometry(.2,4,4),paint);fin.name='fin';fin.position.set(0,7,-15);model.add(fin);
  const wing=new THREE.Mesh(new THREE.BoxGeometry(30,.2,4),paint);wing.name='wing_L';model.add(wing);
  const material=new THREE.MeshBasicMaterial();
  const decals=addUpperFuselageLogo(model,material);
  expect(decals).toHaveLength(1);expect(decals[0].name).toBe('delay-queen-top-logo');
  const p=decals[0].geometry.getAttribute('position'),uv=decals[0].geometry.getAttribute('uv');
  expect(p.count).toBeGreaterThan(0);expect(p.count).toBe(uv.count);
  for(let i=0;i<p.count;i++){
   expect(p.getY(i)).toBeGreaterThan(3.9);
   expect(Math.abs(p.getX(i))).toBeLessThanOrEqual(1.94);
   expect(p.getZ(i)).toBeGreaterThan(2);expect(p.getZ(i)).toBeLessThan(7);
   expect(uv.getX(i)).toBeGreaterThanOrEqual(-.001);expect(uv.getX(i)).toBeLessThanOrEqual(1.001);
   expect(uv.getY(i)).toBeGreaterThanOrEqual(-.001);expect(uv.getY(i)).toBeLessThanOrEqual(1.001);
  }
  expect(fin.material).toBe(paint);expect(wing.material).toBe(paint);expect(body.material).toBe(paint);
 });
 it('does not attach the logo to a model missing the fuselage',()=>{
  expect(addUpperFuselageLogo(new THREE.Group(),new THREE.MeshBasicMaterial())).toEqual([]);
 });
});
