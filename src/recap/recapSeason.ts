// Use Taiwan's calendar, consistent with the annual achievement history.
const taiwanOffsetMs=8*60*60*1000;
export function isRecapSeason(now=Date.now()){
 return new Date(now+taiwanOffsetMs).getUTCMonth()===11;
}
