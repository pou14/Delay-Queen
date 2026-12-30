import {describe,it,expect} from 'vitest';
import {airports,chaseIndices,flights,greatCircle,mapBudget,prepareItinerary,timelineFor,overviewFrame,alignItineraryLongitudes} from '../experiments/recap-3d-montage/itinerary';
describe('fictional montage planning',()=>{
 it('keeps real endpoints and unwraps international date line paths',()=>{const p=greatCircle(airports.TPE,airports.SFO);expect(p[0][0]).toBeCloseTo(airports.TPE.lon);expect(p.at(-1)![0]).toBeCloseTo(airports.SFO.lon+360);for(let i=1;i<p.length;i++)expect(Math.abs(p[i][0]-p[i-1][0])).toBeLessThan(180)});
 it('keeps connected legs continuous and classifies all six records',()=>{const routes=prepareItinerary();expect(routes.map(x=>x.tier)).toEqual(['ontime','minorDelay','delayed','ontime','minorDelay','delayed']);for(let i=1;i<routes.length;i++){expect(routes[i].connected).toBe(true);expect(routes[i].points[0][0]).toBeCloseTo(routes[i-1].points.at(-1)![0]);expect(routes[i].points[0][1]).toBeCloseTo(routes[i-1].points.at(-1)![1])}expect(timelineFor(routes).duration).toBeGreaterThanOrEqual(15);expect(timelineFor(routes).duration).toBeLessThan(20)});
 it('marks disconnected records without creating a connecting route',()=>{const routes=prepareItinerary([flights[0],flights[2]]);expect(routes[1].connected).toBe(false);expect(routes).toHaveLength(2);expect(routes[1].points[0][1]).toBeCloseTo(airports.LAX.lat)});
 it('bounds large-history shot counts and assigns the documented time budgets',()=>{expect([1,10,25,50,100].map(mapBudget)).toEqual([10,16,21,26,30]);const picks=chaseIndices(100);expect(picks).toHaveLength(12);expect(picks[0]).toBe(0);expect(picks.at(-1)).toBe(99);expect(new Set(picks).size).toBe(12);expect(timelineFor(Array.from({length:100},(_,i)=>({...prepareItinerary()[i%6],index:i}))).duration).toBeCloseTo(30)});
 it('fits the complete Pacific route geometry north-up inside a horizontal panel',()=>{
  const routes=prepareItinerary(),frame=overviewFrame(routes)!;
  expect(frame.up).toEqual([0,0,-1]);expect(frame.centerLon).toBeGreaterThan(180);expect(frame.centerLon).toBeLessThan(210);
  const points=routes.flatMap(r=>r.points);
  expect(frame.north).toBeGreaterThan(Math.max(...points.map(p=>p[1])));
  for(const [lon,lat] of points){const x=360+(lon-frame.centerLon)/frame.worldPerPixel,y=640-(lat-frame.centerLat)/frame.worldPerPixel;expect(x).toBeGreaterThan(0);expect(x).toBeLessThan(720);expect(y).toBeGreaterThan(frame.bandTop);expect(y).toBeLessThan(frame.bandBottom)}
  expect(frame.bandBottom-frame.bandTop).toBeLessThan(720);
 });
 it('zooms closer for regional routes and handles empty bounds',()=>{
  const full=overviewFrame(prepareItinerary())!,domestic=overviewFrame(prepareItinerary([flights[1],flights[2],flights[3]]))!;
  expect(domestic.altitude).toBeLessThan(full.altitude);expect(domestic.east-domestic.west).toBeLessThan(40);expect(overviewFrame([])).toBeNull();
 });
 it('aligns equivalent date-line longitude copies without inventing connections',()=>{
  const routes=prepareItinerary([flights[1],flights[0],flights[2]]),frame=overviewFrame(routes)!;
  expect(frame.east-frame.west).toBeLessThan(180);expect(routes[1].connected).toBe(false);
  const aligned=alignItineraryLongitudes([{from:'TPE',to:'SFO',points:[[121,25],[238,38]]},{from:'SFO',to:'DFW',points:[[-122,38],[-97,33]]}]);
  expect(aligned[1].connected).toBe(true);expect(aligned[1].points[0][0]).toBeCloseTo(238);
 });
});
