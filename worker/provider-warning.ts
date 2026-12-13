/** The maximum normalized consumption across the provider's independent budgets. */
export function quotaWarning(ratio:number):0|80|90 {
 return ratio>=.9?90:ratio>=.8?80:0;
}
