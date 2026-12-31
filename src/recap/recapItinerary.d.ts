export type MontageLocation={lat:number;lon:number;city:string;country:string};
export type MontageRecord={from:string;to:string;number:string;delay:number|null;date?:string};
export type MontageRoute=MontageRecord&{index:number;connected:boolean;points:[number,number][];distance:number;tier:'ontime'|'minorDelay'|'delayed'|'unknown'};
export type MontageSegment={transitionStart:number;transferDuration:number;start:number;duration:number;end:number;route:MontageRoute;connected:boolean};
export type MontageTimeline={segments:MontageSegment[];overviewStart:number;duration:number};
export function prepareItinerary(records?:MontageRecord[],locations?:Record<string,MontageLocation>):MontageRoute[];
export function timelineFor(routes:MontageRoute[]):MontageTimeline;
export const airports:Record<string,MontageLocation>;
export const flights:MontageRecord[];
export function chaseIndices(n:number):number[];
export function mapBudget(n:number):number;
export function greatCircle(a:MontageLocation,b:MontageLocation,previousLon?:number,steps?:number):[number,number][];
export function montageState(timeline:MontageTimeline,time:number):{index:number;segment:MontageSegment;local:number;transferring:boolean;transferProgress:number;completed:number}|null;
export function denseFixture():{locations:Record<string,MontageLocation>;records:MontageRecord[]};
export function alignItineraryLongitudes<T extends {from:string;to:string;points:[number,number][]}>(routes:T[]):(T&{connected:boolean})[];
export function overviewFrame(routes:{from:string;to:string;points:[number,number][];tier?:string}[],options?:{width?:number;height?:number;fov?:number}):{west:number;east:number;south:number;north:number;centerLon:number;centerLat:number;altitude:number;worldPerPixel:number;bandTop:number;bandBottom:number;up:[number,number,number]}|null;
export function routeGroups(routes:MontageRoute[]):{key:string;tier:MontageRoute['tier'];route:MontageRoute;indices:number[];lane:number;count:number}[];
export type ScreenAirport={code:string;x:number;y:number;visits?:number};
export type AirportCluster={code:string;x:number;y:number;members:ScreenAirport[];count:number;visits:number};
export function clusterAirports(points:ScreenAirport[],radius?:number):AirportCluster[];
export function airportLabelLayout(groups:AirportCluster[],options?:{width?:number;top?:number;bottom?:number;maxLabels?:number}):{x:number;y:number;w:number;h:number;text:string;group:AirportCluster}[];

export function northUpCamera(anchor:[number,number],frame:{centerLon:number;centerLat:number;altitude:number},overview?:number,extraHeight?:number,openingHeight?:number):{position:[number,number,number];target:[number,number,number];up:[number,number,number]};

export type RegionalFrame=NonNullable<ReturnType<typeof overviewFrame>>;
export function regionalFrames(routes:MontageRoute[],options?:{width?:number;height?:number;fov?:number}):RegionalFrame[];
export function regionalCamera(timeline:MontageTimeline,time:number,frames:RegionalFrame[],network:RegionalFrame,maxTilt?:number):{position:[number,number,number];target:[number,number,number];up:[number,number,number]}|null;

export function flightProgress(local:number):number;

export function anchoredAirportLabels(points:(ScreenAirport & {priority?:number})[],options?:{left?:number;right?:number;top?:number;bottom?:number;scale?:number}):{code:string;x:number;y:number;w:number;h:number;pinX:number;pinY:number}[];
