import {localizeServiceMessage} from './localization';
/** Only present what the server outcome proves; budget and provider rate limits can overlap. */
export function refreshSuccess(result:{outcome?:string;message?:string},preserved:boolean):string {
 const text=result.outcome==='updated'?'航班資訊已更新！最新航班狀態已同步。':result.outcome==='unchanged'?'沒變耶！已確認航班資訊，目前沒有任何變動。':result.outcome==='cached'?'已載入近期航班資訊。':localizeServiceMessage(result.message||'Flight check unavailable.');
 return text+(result.outcome==='updated'&&preserved?' 已保留既有延誤紀錄。':'');
}
export function refreshFailure(raw:string,localized:string):string {
 if(raw.includes('cooldown'))return '別急，飛機又不會跑掉。更新太頻繁，請稍後再試。';
 if(raw.includes('allowance or rate limit'))return '航班查詢額度或頻率已達上限，請稍後再試或手動輸入。';
 if(raw.includes('allowance'))return '額度也跟著抵累了。本期查詢額度已用完，仍可手動輸入。';
 if(raw.includes('disabled')||raw.includes('not configured')||raw.includes('rate limit')||raw.includes('頻繁'))return localized;
 return '好喔，現在連 API 都抵累。目前無法更新航班資訊，請稍後再試。';
}
