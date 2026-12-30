export type MontageLocation={lat:number;lon:number;city:string;country:string};
export type MontageRecord={from:string;to:string;number:string;delay:number|null;date?:string};
export type MontageRoute=MontageRecord&{index:number;connected:boolean;points:[number,number][];distance:number;tier:'ontime'|'minorDelay'|'delayed'|'unknown'};
export type MontageSegment={transitionStart:number;transferDuration:number;start:number;duration:number;end:number;route:MontageRoute;connected:boolean};
export type MontageTimeline={segments:MontageSegment[];overviewStart:number;duration:number};
export function prepareItinerary(records:MontageRecord[],locations:Record<string,MontageLocation>):MontageRoute[];
export function timelineFor(routes:MontageRoute[]):MontageTimeline;
