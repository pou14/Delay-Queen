/** Avoid singling someone out when a winner is tied, absent, or not comparable. */
export function showWinnerJoke(rows:readonly {rank:number;value:number|null}[]|null):boolean {
 return !!rows&&rows.length>=2&&rows.every(row=>Number.isFinite(row.value))&&rows[0]?.rank===1&&(rows[0].value??0)>0&&rows.filter(row=>row.rank===1).length===1;
}
