// Use Taiwan's calendar, consistent with annual achievement history.
// A report unlocks on December 1 of its own year and never relocks.
const taiwanOffsetMs=8*60*60*1000;
export function isRecapUnlocked(year:string,now=Date.now()){
 if(!/^\d{4}$/.test(year))return false;
 const today=new Date(now+taiwanOffsetMs),selected=Number(year),current=today.getUTCFullYear();
 return selected<current||(selected===current&&today.getUTCMonth()===11);
}

/** Home promotion is seasonal; previously unlocked reports remain in Statistics. */
export function latestAvailableRecapYear(flights:readonly {date:string;operational:string}[],now=Date.now()){
 const today=new Date(now+taiwanOffsetMs),year=String(today.getUTCFullYear());
 return today.getUTCMonth()===11&&flights.some(f=>f.date.slice(0,4)===year&&['landed','cancelled'].includes(f.operational))?year:null;
}

// Always offer the current Taiwan calendar year. Saved past and future
// flight years remain selectable; selection does not unlock a recap.
export function currentReportYear(now=Date.now()){return String(new Date(now+taiwanOffsetMs).getUTCFullYear())}
export function reportYears(flights:readonly {date:string}[],now=Date.now()){return [...new Set([currentReportYear(now),...flights.map(f=>f.date.slice(0,4)).filter(y=>/^\d{4}$/.test(y))])].sort().reverse()}
