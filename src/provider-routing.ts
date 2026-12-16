export function historicalWindow(date:string,now=Date.now()){
 const age=(now-Date.parse(date+'T12:00:00Z'))/86400000;
 return age>8&&age<=365;
}
export function searchProvider(date:string,now=Date.now()):'flightaware'|'aerodatabox'{
 return historicalWindow(date,now)?'aerodatabox':'flightaware';
}
