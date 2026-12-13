/** Curated airline identities and common aliases; maintained locally, no external data dependency. */
const airlines = [
  ['BR','長榮航空','EVA','EVA Air','EVA Airways','長榮'],
  ['CI','中華航空','CAL','China Airlines','華航'],
  ['JX','星宇航空','SJX','STARLUX Airlines','Starlux','星宇'],
  ['F9','邊疆航空','FFT','Frontier Airlines','Frontier'],
  ['AA','美國航空','AAL','American Airlines','American'],
  ['UA','聯合航空','UAL','United Airlines','United'],
  ['BA','英國航空','BAW','British Airways'],
  ['NH','全日空','ANA','All Nippon Airways','All Nippon','全日本空輸'],
] as const;
const normalize = (value:string) => value.trim().replace(/\s+/g,' ').toLocaleLowerCase('en-US');
const aliases = new Map<string,string>();
for (const [code,name,...names] of airlines) for (const alias of [code,name,...names]) aliases.set(normalize(alias),name);
/** Returns the canonical display identity without altering stored source data. */
export function airlineIdentity(value:string):string { return aliases.get(normalize(value)) ?? value.trim(); }
/** Search by any recognized alias while retaining unknown values. */
export function airlineSearchText(value:string):string { const identity=airlineIdentity(value);const row=airlines.find(([,name])=>name===identity);return row?row.join(' '):value; }
