export function duration(minutes:number):string {
 const n=Math.max(0,Math.round(minutes)),hours=Math.floor(n/60),rest=n%60;
 return hours?`${hours} 小時${rest?` ${rest} 分鐘`:''}`:`${rest} 分鐘`;
}
