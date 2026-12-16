/** The maximum normalized consumption across the provider's independent budgets. */
export function quotaWarning(ratio:number):0|80|90 {
 return ratio>=.9?90:ratio>=.8?80:0;
}


// Add Flight warnings. Independent of admin warning thresholds.
export function bannerWarning(
 ratio:number|null|undefined,
 remaining:number|null|undefined
):0|75|90|95|100 {
 if(typeof ratio!=='number'||!Number.isFinite(ratio)||ratio<0)
  return 0;
 if(remaining===0||ratio>=1)return 100;
 if(ratio>=.95)return 95;
 if(ratio>=.9)return 90;
 if(ratio>=.75)return 75;
 return 0;
}
