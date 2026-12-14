import type {Map as MapLibreMap} from 'maplibre-gl';
import {statusColors} from './status-colors';

export const ROUTE_COLORS = {delayed:statusColors.delayed, onTime:statusColors.onTime, minorDelay:statusColors.minorDelay, cancelled:statusColors.cancelled, upcoming:statusColors.upcoming, unknown:statusColors.unknown} as const;

// OpenFreeMap Positron layer names; absent layers are safely ignored if the style changes.
export function softenBasemap(map: MapLibreMap) {
  const paint = (id:string, property:string, value:unknown) => {
    if (map.getLayer(id)) map.setPaintProperty(id, property as Parameters<MapLibreMap['setPaintProperty']>[1], value as Parameters<MapLibreMap['setPaintProperty']>[2]);
  };
  const hide = (id:string) => { if (map.getLayer(id)) map.setLayoutProperty(id, 'visibility', 'none'); };
  paint('background','background-color','#faf9f6');
  paint('water','fill-color','#e2ecee');
  paint('park','fill-color','#edf1ea');
  paint('landuse_residential','fill-color','#f5f3f1');
  paint('landcover_wood','fill-color','#edf1eb');
  for(const id of ['landcover_ice_shelf','landcover_glacier']) paint(id,'fill-color','#f7f8f8');
  for(const id of ['boundary_2','boundary_3','boundary_disputed']) {
    paint(id,'line-color','#d5ced6');
    paint(id,'line-opacity',0.65);
  }
  paint('waterway','line-color','#d5e3e6');
  for(const layer of map.getStyle().layers ?? []) {
    if(layer.type !== 'symbol') continue;
    const id=layer.id;
    if((id.startsWith('water_') || id.startsWith('waterway_')) || id.startsWith('highway-') || id.startsWith('road_shield') || ['airport','label_other','label_village','label_state'].includes(id)) {
      hide(id);
      continue;
    }
    if(id.startsWith('label_')) {
      paint(id,'text-color','#8b7e8d');
      paint(id,'text-halo-color','#faf9f6');
      paint(id,'text-halo-width',1.2);
      if(id==='label_city' || id==='label_city_capital') paint(id,'icon-opacity',0);
      const min = ({label_town:8,label_city:5,label_city_capital:4,label_country_2:3,label_country_3:5} as Record<string,number>)[id];
      if(min!==undefined) map.setLayerZoomRange(id,min,layer.maxzoom ?? 24);
    }
  }
}
