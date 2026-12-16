import {departureTier} from './punctuality';

export type FlightRecord = {
  date: string;
  operational?: string;
  departure_delay: number | null;
};

export type HistoryFilter = 'All' | 'Delayed' | 'On time' | 'Cancelled' | 'scheduled' | 'Unknown';

const cityNames: Record<string, string> = {
  Atlanta: '亞特蘭大',
  Bangkok: '曼谷',
  Barcelona: '巴塞隆納',
  Beijing: '北京',
  Boston: '波士頓',
  Chicago: '芝加哥',
  Copenhagen: '哥本哈根',
  'Dallas-Fort Worth': '達拉斯',
  Delhi: '德里',
  Dallas: '達拉斯',
  Denver: '丹佛',
  Dubai: '杜拜',
  Frankfurt: '法蘭克福',
  Guangzhou: '廣州',
  'Hong Kong': '香港',
  Houston: '休士頓',
  Istanbul: '伊斯坦堡',
  Jakarta: '雅加達',
  'Kuala Lumpur': '吉隆坡',
  London: '倫敦',
  'Los Angeles': '洛杉磯',
  Madrid: '馬德里',
  Manila: '馬尼拉',
  Melbourne: '墨爾本',
  Miami: '邁阿密',
  Milan: '米蘭',
  Munich: '慕尼黑',
  'New York': '紐約',
  Narita: '成田',
  Osaka: '大阪',
  'Paris (Roissy-en-France, Val-d\'Oise)': '巴黎',
  Paris: '巴黎',
  Phoenix: '鳳凰城',
  Rome: '羅馬',
  'San Diego': '聖地牙哥',
  'San Francisco': '舊金山',
  Seattle: '西雅圖',
  Seoul: '首爾',
  Singapore: '新加坡',
  Stockholm: '斯德哥爾摩',
  Sydney: '雪梨',
  Taipei: '台北',
  Taoyuan: '桃園',
  Tokyo: '東京',
  Toronto: '多倫多',
  Vancouver: '溫哥華',
  Vienna: '維也納',
  Zurich: '蘇黎世',
};

const countryNames: Record<string, string> = {
  FR: '法國',
  GB: '英國',
  HK: '香港',
  JP: '日本',
  KR: '韓國',
  SG: '新加坡',
  TW: '臺灣',
  US: '美國',
  'Hong Kong': '香港',
  'Hong Kong SAR': '香港',
  Japan: '日本',
  'Korea, Republic of': '韓國',
  Singapore: '新加坡',
  Taiwan: '臺灣',
  'Taiwan, Province of China': '臺灣',
  'United Kingdom': '英國',
  'United States': '美國',
  'United States of America': '美國',
  France: '法國',
};

export function localizeCity(city: string | undefined): string {
  return cityNames[city ?? ''] ?? city ?? '';
}

export function localizeCountry(country: string | undefined): string {
  const value = country ?? '';
  if (countryNames[value]) return countryNames[value];
  if (/^[A-Z]{2}$/.test(value)) {
    return new Intl.DisplayNames(['zh-TW'], {type: 'region'}).of(value) ?? value;
  }
  return value;
}

export function isPastUnconfirmed(flight:{date?:string;operational?:string},today=new Date().toLocaleDateString('en-CA')):boolean {
  if (!flight.date || flight.date >= today) return false;
  if (flight.operational === 'scheduled') return true;

  if (['departed', 'in_flight'].includes(flight.operational ?? '')) {
    const elapsed = Date.parse(today) - Date.parse(flight.date);
    return Number.isFinite(elapsed) && elapsed >= 3 * 86400000;
  }

  return false;
}

export function flightStatus(flight: Pick<FlightRecord, 'operational' | 'departure_delay'> & {date?:string}): string {
  if(isPastUnconfirmed(flight))return '待確認';
  switch (flight.operational) {
    case 'cancelled':
      return '取消';
    case 'diverted':
      return '轉降';
    case 'scheduled':
      return '待出發';
    case 'departed':
    case 'in_flight':
      return '飛行中';
    case 'landed':
      if (flight.departure_delay === null) return '待確認';
      return ({ontime:'準時','minor-delay':'輕微延誤',delayed:'延誤',unknown:'待確認'} as const)[departureTier(flight.departure_delay)];
    default:
      return '待確認';
  }
}

export function flightStatusClass(flight: Pick<FlightRecord, 'operational' | 'departure_delay'> & {date?:string}): string {
  switch (flightStatus(flight)) {
    case '延誤':
      return 'delayed';
    case '輕微延誤':
      return 'minor-delay';
    case '準時':
      return 'ontime';
    case '取消':
    case '轉降':
      return 'cancelled';
    case '待出發':
      return 'scheduled';
    case '飛行中':
      return 'inflight';
    default:
      return 'unknown';
  }
}

export function localizeTrackingState(state: string): string {
  const labels: Record<string, string> = {
    active: '監控中',
    awaiting: '待確認',
    complete: '已完成',
    historical: '歷史資料',
    needs_confirmation: '待確認航班',
    unavailable: '目前無法監控',
  };
  return labels[state] ?? state.replaceAll('_', ' ');
}

export function localizeServiceMessage(message: string): string {
  const known: Record<string, string> = {
    'This future flight is not yet available for lookup.': '太早了啦！這班還沒開放查詢。可以先儲存，等出發日期接近再確認航班資訊。',
    'Override unavailable or provider data expired. Refresh before resetting.': '手動設定不存在，或航班服務資料已過期；請更新航班狀態後再試。',
    'Saved historical flight identity cannot be changed. Delete the flight and add a new one.': '已儲存歷史航班的編號與日期無法變更；請刪除此航班後重新新增。',
    'Historical flight data changed. Reopen the flight before editing.': '歷史航班資料已變更，請重新開啟航班後再編輯。',
    'Provider data is unavailable or expired. Refresh before resetting.': '航班服務資料不存在或已過期，請先更新航班狀態再試。',
    'Override unavailable.': '目前沒有可恢復的手動修正。',
    'Lookup unavailable.': '目前無法查詢航班，請稍後再試或手動輸入。',
    'Bootstrap unavailable.': '目前無法初始化查詢，請稍後再試。',
    'Failed to fetch': '目前無法連線，請稍後再試或手動輸入。',
    'Load failed': '目前無法連線，請稍後再試或手動輸入。',
    'Account unavailable.': '帳戶目前無法使用。',
    'Explicit permanent removal confirmation required.': '請先確認永久移除成員。',
    'Cannot remove your own account.': '無法移除自己的管理員帳戶。',
    'Revoked member not found.': '找不到已撤銷的成員，請重新整理後再試。',
    'Active member not found.': '找不到可撤銷的成員，請重新整理後再試。',
    'Bootstrap is disabled or external usage confirmation does not match settings.': '初始化查詢未啟用，或外部用量確認與設定不符。',
    'Bootstrap blocked by the request, unit or rate limit.': '初始化查詢已達要求、API units 或頻率上限。',
    'A bootstrap attempt was already used recently. No request was made.': '近期已使用過一次初始化查詢，本次未送出要求。',
    'A member is already assigned.': '此成員已完成指派。',
    'AeroDataBox requests are disabled by the emergency switch.': 'AeroDataBox 要求已由緊急開關停用。',
    'A lookup for this flight is already in progress. Try again shortly.': '此航班正在查詢中，請稍後再試。',
    'AeroDataBox quota headers are unavailable or expired. Manual entry is available.': '連額度都要等確認喔？歷史航班查詢額度尚未確認或已過期，請稍後再試或手動輸入。',
    'Already a member.': '此帳戶已是成員。',
    'Administrator access required.': '需要管理員權限。',
    'Choose a member.': '請選擇一位成員。',
    'Delay must be a non-negative number of minutes.': '延誤時間必須為大於或等於零的分鐘數。',
    'Enter valid actual times with a UTC offset.': '請輸入含 UTC 時差的有效實際時間，例如 2026-01-01T12:30+08:00。',
    'Enter actual arrival after departure.': '實際抵達時間必須晚於出發時間。',
    'Enter either an actual time or delay when no scheduled time is available.': '沒有預定時間時，請擇一輸入實際時間或延誤分鐘。',
    'Enter actual times and delay minutes that agree.': '實際時間與延誤分鐘不一致，請檢查後再試。',
    'Enter actual times again after changing flight identity.': '變更航班身分後，請先清除自行輸入的實際時間，再重新輸入。',
    'Enter actual times after the local database is updated.': '本機資料庫尚未更新，暫時無法儲存實際時間。',
    'Enter a valid flight number, date, and status.': '請輸入有效的航班編號、日期與狀態。',
    'Enter different valid airport codes.': '請輸入不同且有效的機場代號。',
    'Flight information is temporarily unavailable.': '好喔，現在連 API 都抵累。目前無法取得航班資料，請稍後再試或手動輸入。',
    'Flight provider authorization failed.': '航班資料服務驗證失敗，請稍後再試。',
    'Flight provider rate limit reached.': '不要催啦，催了也不會比較快飛！航班資料服務要求頻率已達上限，請稍後再試或手動輸入。',
    'Historical flight information is temporarily unavailable.': '好喔，現在連 API 都抵累。目前無法取得歷史航班資料，請稍後再試或手動輸入。',
    'Historical flight information is unavailable.': '好喔，現在連 API 都抵累。目前無法取得歷史航班資料，請稍後再試或手動輸入。',
    'Historical provider authorization failed.': '歷史航班資料服務驗證失敗，請稍後再試或手動輸入。',
    'Historical provider rate limit reached.': '不要催啦，催了也不會比較快飛！歷史航班查詢頻率已達上限，請稍後再試或手動輸入。',
    'Unexpected provider response.': '航班資料服務回應格式無效。',
    'Flight provider returned invalid JSON.': '航班資料服務回應無法讀取。',
    'Flight provider response could not be parsed.': '無法解析航班資料服務的回應。',
    'Unexpected historical provider response.': '歷史航班資料服務回應格式無效。',
    'Invalid identity token': '身分驗證資料無效。',
    'Invalid signature algorithm': '身分驗證簽章格式無效。',
    'Unknown signing key': '無法驗證登入身分，請稍後再試。',
    'Identity verification failed': '身分驗證失敗，請重新登入。',
    'Unassigned flight not found.': '找不到尚未指派的航班。',
    'This date is outside verified historical coverage.': '此日期不在已驗證的歷史航班涵蓋範圍內。',
    'FlightAware reconciliation is disabled.': 'FlightAware 用量對帳目前未啟用。',
    'FlightAware billing period or timezone has not been verified.': 'FlightAware 帳單週期或時區尚未驗證。',
    'FlightAware external usage offsets are invalid.': 'FlightAware 外部用量調整值無效。',
    'FlightAware request budget or rate limit reached.': 'FlightAware 要求額度或頻率已達上限。',
    'FlightAware usage service unavailable.': '目前無法取得 FlightAware 用量資料。',
    'FlightAware usage response is invalid.': 'FlightAware 用量資料格式無效。',
    'Enter a display name and valid privacy settings.': '請輸入有效的顯示名稱與隱私設定。',
    'FlightAware budget period or verified price is not configured. Manual entry is available.': 'FlightAware 預算週期或價格尚未驗證，您仍可手動輸入。',
    'FlightAware requests are disabled by the emergency switch.': 'FlightAware 要求已由緊急開關停用。',
    'Fictional mock results; no live flight data.': '目前為模擬結果，沒有使用即時航班資料。',
    'Flight check unavailable.': '目前無法更新航班狀態。',
    'Historical selection is unavailable.': '目前無法使用這筆歷史航班查詢結果。',
    'Invalid JSON.': 'JSON 檔案格式無效。',
    'Invalid selection.': '航班選取資料無效，請重新搜尋。',
    'Invalid invitation settings.': '邀請設定無效。',
    'Invalid dashboard preferences.': '首頁版面設定無效。',
    'A check is in progress or the refresh cooldown has not elapsed.': '航班狀態更新正在進行，或尚未超過更新間隔。',
    'Check already claimed.': '航班狀態更新已由其他程序處理。',
    'Flight information is available. Search and confirm the correct flight.': '已有航班資料，請搜尋並確認正確航班。',
    'Multiple matches found; select the correct flight in search.': '找到多筆可能的航班，請搜尋並選取正確航班。',
    'No matching flight information is available yet.': '目前尚無符合的航班資料。',
    'Google sign-in failed.': 'Google 登入失敗，請稍後再試。',
    'Google sign-in is not configured.': 'Google 登入尚未設定。',
    'Historical provider requests are disabled by the emergency switch.': '歷史航班查詢已由緊急開關停用。',
    'Historical provider is disabled or not configured. Enter this flight manually.': '歷史航班查詢服務目前未啟用或尚未設定，請改為手動輸入。',
    'Identity service unavailable': '身分驗證服務目前無法使用。',
    'Invalid or unavailable invitation.': '邀請碼無效或已無法使用。',
    'Invalid sign-in state.': '登入狀態無效，請重新登入。',
    'Invitation required.': '需要有效邀請才能加入。',
    'Live lookup is disabled or restricted to the authorized licensee.': '即時航班查詢目前未啟用或僅限授權使用者使用。',
    'Member unavailable.': '找不到可指派的成員。',
    'Monitoring is not configured for this flight.': '此航班尚未設定狀態監控。',
    'Provider configuration changed.': '航班資料來源設定已變更，請重新查詢。',
    'Search results expired. Search again.': '查詢結果已過期，請重新搜尋。',
    'This flight is already in your diary.': '此航班已存在於你的日記中。',
    'This route is already saved for this flight and date.': '此航班與日期的航線已經儲存。',
    'This result cannot be uniquely identified. Add it manually.': '無法唯一識別此查詢結果，請改為手動輸入。',
    'Saved flight does not match this search.': '已儲存的航班與這次查詢不符。',
    'Choose a valid export with at most 200 flights.': '請選擇有效的匯出檔案，最多可包含 200 班航班。',
    'Enter valid flight records.': '航班資料格式無效。',
    'Enter valid permitted flight records.': '航班資料格式無效，或包含未核准的資料。',
    'Import file is too large.': '匯入檔案過大。',
    'No historical match found. Enter the flight manually.': '找不到符合的歷史航班，您可以手動輸入。',
    'No matching flight found on the first page. Try manual entry.': '目前查無符合的航班，您可以手動輸入。',
    'Request could not be completed.': '無法完成要求，請稍後再試。',
    'Sign in required.': '請先使用 Google 登入。',
    'Sign-in expired. Please try again.': '登入已逾期，請重新登入。',
    'Too many attempts. Try later.': '嘗試次數過多，請稍後再試。',
    'Viewers cannot modify the diary.': '唯讀檢視者無法修改航班日記。',
  };
  if (known[message]) return known[message];
  if (message.startsWith('This date is outside the configured historical coverage')) {
    return '此日期不在目前設定的歷史資料涵蓋範圍內，請改為手動輸入。';
  }
  if (message.startsWith('This date is outside the supported historical window')) {
    return '此日期超出歷史航班查詢支援範圍，請改為手動輸入。';
  }
  if (message.startsWith('This date is outside the ordinary lookup window')) {
    return '此日期不在即時航班查詢範圍內，請改為手動輸入。';
  }
  if (message.startsWith('AeroDataBox allowance or rate limit reached')) {
    return '飛機還沒飛，額度先飛了。AeroDataBox 額度或要求頻率已達上限，請稍後再試或手動輸入。';
  }
  if (message.startsWith('FlightAware allowance or rate limit reached')) {
    return '飛機還沒飛，額度先飛了。FlightAware 額度或要求頻率已達上限，請稍後再試或手動輸入。';
  }
  if (message.startsWith('FlightAware requests are disabled')) return 'FlightAware 要求目前已停用。';
  if (message.startsWith('Historical provider requests are disabled')) return '歷史航班查詢目前已停用。';
  const flightHttp = message.match(/^Flight information is temporarily unavailable \(HTTP (\d{3})\)\.$/);
  if (flightHttp) return '目前無法取得航班資料，請稍後再試或手動輸入。';
  if (message.startsWith('FlightAware usage service unavailable (HTTP')) return '目前無法取得 FlightAware 用量資料。';
  if (message.startsWith('Bootstrap completed;')) return '初始查詢已完成，請確認航班資料。';
  if (message.startsWith('Bootstrap completed, but quota headers could not be verified')) {
    return '初始查詢已完成，但額度標頭尚未驗證；後續查詢仍會暫停，請手動輸入航班。';
  }
  if (message.startsWith('A flight with this number and date is already saved')) {
    return '這個航班編號與日期已存在於您的日記中。';
  }
  if (message.startsWith('FlightAware cached results')) {
    return 'FlightAware 快取結果；請確認正確航班，且結果可能不完整。';
  }
  if (message.startsWith('FlightAware results;')) {
    return 'FlightAware 查詢結果；請確認正確航班。';
  }
  if (message.startsWith('Cached AeroDataBox results')) {
    return 'AeroDataBox 快取結果；請確認正確航班。';
  }
  if (message.startsWith('AeroDataBox results.')) {
    return 'AeroDataBox 查詢結果；請確認正確航班。';
  }
  if (message.startsWith('This flight is outside the monitoring window')) {
    return '此航班已超出監控期間，請改用歷史航班查詢或手動輸入。';
  }
  return message;
}

export function matchesHistoryFilter(flight: FlightRecord, filter: HistoryFilter): boolean {
  if (filter === 'All') return true;
  if (filter === 'Delayed' || filter === 'On time' || filter === 'Cancelled' || filter === 'scheduled') {
    const expected = filter === 'scheduled' ? '待出發' : filter === 'On time' ? '準時' : filter === 'Delayed' ? '延誤' : '取消';
    const actual = flightStatus(flight);
    return actual === expected || (filter === 'Delayed' && actual === '輕微延誤');
  }
  return flightStatus(flight) === '待確認' || flightStatus(flight) === '飛行中' || flightStatus(flight) === '轉降';
}

export function filterFlightsForMonth<T extends FlightRecord & {
  number: string;
  airline: string;
  origin: string;
  destination: string;
}>(flights: T[], month: string, filter: HistoryFilter, query = '', searchFields: (flight: T) => string[] = () => []): T[] {
  const search = query.trim().toLocaleLowerCase('zh-TW');
  return flights.filter(flight =>
    flight.date.slice(0, 7) === month
    && matchesHistoryFilter(flight, filter)
    && [flight.number, flight.airline, flight.origin, flight.destination, ...searchFields(flight)].join(' ').toLocaleLowerCase('zh-TW').includes(search),
  );
}

export function shiftMonth(month: string, offset: number): string {
  const [year, value] = month.split('-').map(Number);
  if (!Number.isInteger(year) || !Number.isInteger(value) || value < 1 || value > 12 || !Number.isInteger(offset)) {
    throw new Error('月份格式無效。');
  }
  const date = new Date(Date.UTC(year, value - 1 + offset, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function formatMonth(month: string, locale = 'zh-TW'): string {
  return new Intl.DateTimeFormat(locale, {year: 'numeric', month: 'long', timeZone: 'UTC'})
    .format(new Date(`${month}-01T00:00:00Z`));
}

