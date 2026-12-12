import {expect,it} from 'vitest';
import type {Map} from 'maplibre-gl';
import {softenBasemap} from '../src/mapStyle';
it('softens the map and hides low-priority labels without changing unrelated layers',()=>{
 const layers=['background','water','boundary_2','water_name_point_label','waterway_line_label','highway-name-major','label_village','label_city','label_country_1','routes'].map(id=>({id,type:id==='background'?'background':id==='water'?'fill':id==='boundary_2'?'line':id==='routes'?'line':'symbol'}));
 const paint:Record<string,unknown>={},layout:Record<string,unknown>={},zoom:Record<string,number[]>={};
 const map={getLayer:(id:string)=>layers.find(x=>x.id===id),getStyle:()=>({layers}),setPaintProperty:(id:string,key:string,value:unknown)=>{paint[id+':'+key]=value},setLayoutProperty:(id:string,key:string,value:unknown)=>{layout[id+':'+key]=value},setLayerZoomRange:(id:string,min:number,max:number)=>{zoom[id]=[min,max]}} as unknown as Map;
 softenBasemap(map);
 expect(paint['water:fill-color']).toBe('#e2ecee');expect(paint['background:background-color']).toBe('#faf9f6');
 for(const id of ['water_name_point_label','waterway_line_label','highway-name-major','label_village'])expect(layout[id+':visibility']).toBe('none');
 expect(paint['label_country_1:text-color']).toBe('#8b7e8d');expect(zoom.label_city[0]).toBe(5);expect(paint['routes:line-color']).toBeUndefined();
});
