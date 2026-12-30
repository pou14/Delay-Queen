// Use Taiwan's calendar, consistent with annual achievement history.
// A report unlocks on December 1 of its own year and never relocks.
const taiwanOffsetMs=8*60*60*1000;
export function isRecapUnlocked(year:string,now=Date.now()){
 if(!/^\d{4}$/.test(year))return false;
 const today=new Date(now+taiwanOffsetMs),selected=Number(year),current=today.getUTCFullYear();
 return selected<current||(selected===current&&today.getUTCMonth()===11);
}

/** Announce the newest unlocked year with actual completed diary records. */
export function latestAvailableRecapYear(flights:readonly {date:string;operational:string}[],now=Date.now()){
 return [...new Set(flights.filter(f=>f.operational==='landed'||f.operational==='cancelled').map(f=>f.date.slice(0,4)))].filter(year=>isRecapUnlocked(year,now)).sort().at(-1)??null;
}
