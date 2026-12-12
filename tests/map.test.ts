import {expect,it} from 'vitest';
import {antimeridianBounds,greatCircle,type Airport} from '../src/Map';
it('keeps date-line routes continuous in longitude',()=>{const a={lon:170,lat:30} as Airport,b={lon:-170,lat:35} as Airport,p=greatCircle(a,b);expect(p).toHaveLength(65);expect(p.at(-1)?.[0]).toBeCloseTo(190);for(let i=1;i<p.length;i++)expect(Math.abs(p[i][0]-p[i-1][0])).toBeLessThan(180)});
it('fits a date-line route in its smallest longitude interval',()=>{expect(antimeridianBounds([[170,10],[-170,20]])).toEqual([[170,10],[190,20]])});
it('centers Taiwan-to-Houston bounds over the Pacific',()=>{const taipei={lon:121.23,lat:25.08} as Airport,houston={lon:-95.34,lat:29.99} as Airport,bounds=antimeridianBounds(greatCircle(taipei,houston));expect(bounds).not.toBeNull();if(!bounds)return;const [west,south]=bounds[0],[east,north]=bounds[1];expect(east-west).toBeLessThan(180);expect((west+east)/2).toBeGreaterThan(150);expect((west+east)/2).toBeLessThan(220);expect(south).toBeLessThan(north)});
it('returns no bounds when there are no route points',()=>{expect(antimeridianBounds([])).toBeNull()});
