import type {RecapData} from './recapData';
import {prepareItinerary,timelineFor,type MontageRecord} from '../../experiments/recap-3d-montage/itinerary.js';
import type {MontageRenderer} from './recap3d.js';
export function montagePlan(data:RecapData){
 // Only prefiltered completed, mappable records. Never consult live providers,
 // private notes, friend history, or the fictional study fixture.
 const records:MontageRecord[]=data.routes.map(({flight})=>({from:flight.origin,to:flight.destination,number:flight.number,date:flight.date,delay:flight.departure_delay}));
 const routes=prepareItinerary(records,data.mappedAirports);
 return {routes,locations:data.mappedAirports,timeline:timelineFor(routes)};
}
export async function loadRecapMontage(data:RecapData,english:boolean,width=720):Promise<MontageRenderer>{
 const plan=montagePlan(data);
 const {createMontageRenderer}=await import('./recap3d.js');
 return createMontageRenderer({...plan,year:data.year,english,width});
}
