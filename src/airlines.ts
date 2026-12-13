/** Locally curated passenger-airline identities. See docs/airline-data.md for sources and limits. */
export type Airline = {id:string;iata:string;icao:string;nameEn:string;nameZhTW:string;aliases:string[];iataFrom?:string};
type Row = [iata:string,icao:string,nameEn:string,nameZhTW:string,...aliases:string[]];
const rows:Row[] = [
// Taiwan
['BR','EVA','EVA Air','長榮航空','EVA Airways','長榮','长荣航空'],
['CI','CAL','China Airlines','中華航空','華航','中华航空'],
['JX','SJX','STARLUX Airlines','星宇航空','Starlux','星宇'],
['IT','TTW','Tigerair Taiwan','台灣虎航','台灣虎航航空','台湾虎航'],
['B7','UIA','UNI Air','立榮航空','立榮','立荣航空'],
['AE','MDA','Mandarin Airlines','華信航空','華信','华信航空'],
// North America
['AA','AAL','American Airlines','美國航空','American','美国航空'],
['UA','UAL','United Airlines','聯合航空','United','美国联合航空'],
['DL','DAL','Delta Air Lines','達美航空','Delta','Delta Airlines','达美航空'],
['WN','SWA','Southwest Airlines','西南航空','Southwest'],
['AS','ASA','Alaska Airlines','阿拉斯加航空','Alaska'],
['B6','JBU','JetBlue Airways','捷藍航空','JetBlue','JetBlue Airlines'],
['F9','FFT','Frontier Airlines','邊疆航空','Frontier'],
['NK','NKS','Spirit Airlines','精神航空','Spirit'],
['G4','AAY','Allegiant Air','忠實航空','Allegiant'],
['HA','HAL','Hawaiian Airlines','夏威夷航空','Hawaiian'],
['SY','SCX','Sun Country Airlines','太陽城航空','Sun Country'],
['AC','ACA','Air Canada','加拿大航空'],
['WS','WJA','WestJet','西捷航空','WestJet Airlines'],
['PD','POE','Porter Airlines','波特航空','Porter'],
['TS','TSC','Air Transat','越洋航空'],
// Japan and Korea
['NH','ANA','All Nippon Airways','全日空','All Nippon','全日本空輸','全日空航空'],
['JL','JAL','Japan Airlines','日本航空','JAL'],
['MM','APJ','Peach Aviation','樂桃航空','Peach','Peach Aviation Limited'],
['GK','JJP','Jetstar Japan','捷星日本航空'],
['BC','SKY','Skymark Airlines','天馬航空','Skymark'],
['7G','SFJ','StarFlyer','星悅航空','Star Flyer'],
['HD','ADO','AIRDO','AIRDO','Air Do'],
['ZG','TZP','ZIPAIR Tokyo','ZIPAIR','ZIPAIR'],
['KE','KAL','Korean Air','大韓航空','Korean Air Lines','대한항공'],
['OZ','AAR','Asiana Airlines','韓亞航空','Asiana','韩亚航空'],
['7C','JJA','Jeju Air','濟州航空','Jejuair'],
['LJ','JNA','Jin Air','真航空','Jinair'],
['TW','TWB',"T'way Air",'德威航空','Tway Air','T Way Air','泰瑞航空'],
['BX','ABL','Air Busan','釜山航空'],
['RS','ASV','Air Seoul','首爾航空','首尔航空'],
['ZE','ESR','Eastar Jet','易斯達航空','Eastar'],
// Hong Kong, Macau and mainland China
['CX','CPA','Cathay Pacific','國泰航空','Cathay Pacific Airways','國泰','国泰航空'],
['UO','HKE','HK Express','香港快運航空','Hong Kong Express','Hong Kong Express Airways','香港快運'],
['HX','CRK','Hong Kong Airlines','香港航空'],
['NX','AMU','Air Macau','澳門航空','澳门航空'],
['CA','CCA','Air China','中國國際航空','中國國航','中国国际航空'],
['MU','CES','China Eastern Airlines','中國東方航空','中國東航','中国东方航空'],
['CZ','CSN','China Southern Airlines','中國南方航空','中國南航','中国南方航空'],
['HU','CHH','Hainan Airlines','海南航空'],
['MF','CXA','Xiamen Airlines','廈門航空','厦门航空'],
['SC','CDG','Shandong Airlines','山東航空','山东航空'],
['ZH','CSZ','Shenzhen Airlines','深圳航空'],
['3U','CSC','Sichuan Airlines','四川航空'],
['FM','CSH','Shanghai Airlines','上海航空'],
['HO','DKH','Juneyao Air','吉祥航空','Juneyao Airlines'],
['9C','CQH','Spring Airlines','春秋航空'],
['GS','GCR','Tianjin Airlines','天津航空'],
// Southeast Asia
['SQ','SIA','Singapore Airlines','新加坡航空'],
['TR','TGW','Scoot','酷航','Scoot Tigerair'],
['TG','THA','Thai Airways','泰國航空','Thai Airways International','泰國國際航空'],
['FD','AIQ','Thai AirAsia','泰國亞洲航空','Thai Air Asia'],
['SL','TLM','Thai Lion Air','泰國獅子航空','Thai Lion','泰國獅航'],
['VZ','TVJ','Thai Vietjet Air','泰國越捷航空','Thai Vietjet'],
['PG','BKP','Bangkok Airways','曼谷航空'],
['MH','MAS','Malaysia Airlines','馬來西亞航空','Malaysian Airlines'],
['AK','AXM','AirAsia','亞洲航空','Air Asia','亚洲航空'],
['D7','XAX','AirAsia X','亞洲航空長程','Air Asia X','亞洲航空長途'],
['OD','MXD','Batik Air Malaysia','峇迪航空'],
['VN','HVN','Vietnam Airlines','越南航空'],
['VJ','VJC','VietJet Air','越捷航空','Vietjet','Vietjet Air'],
['QH','BAV','Bamboo Airways','竹子航空','越竹航空'],
['PR','PAL','Philippine Airlines','菲律賓航空'],
['5J','CEB','Cebu Pacific','宿霧太平洋航空','Cebu Pacific Air','宿霧航空'],
['GA','GIA','Garuda Indonesia','印尼鷹航','印尼航空'],
['JT','LNI','Lion Air','獅子航空','Lion Air Indonesia'],
['BI','RBA','Royal Brunei Airlines','汶萊皇家航空','汶萊航空'],
// Europe
['BA','BAW','British Airways','英國航空'],
['VS','VIR','Virgin Atlantic','維珍航空','Virgin Atlantic Airways'],
['LH','DLH','Lufthansa','德國漢莎航空','Lufthansa German Airlines','漢莎航空'],
['LX','SWR','Swiss International Air Lines','瑞士國際航空','SWISS','Swiss Air Lines'],
['OS','AUA','Austrian Airlines','奧地利航空'],
['AF','AFR','Air France','法國航空'],
['KL','KLM','KLM Royal Dutch Airlines','荷蘭皇家航空','KLM','KLM Royal Dutch'],
['AY','FIN','Finnair','芬蘭航空'],
['SK','SAS','Scandinavian Airlines','北歐航空','SAS'],
['IB','IBE','Iberia','西班牙國家航空','Iberia Airlines','西班牙航空'],
['AZ','ITY','ITA Airways','ITA 義大利航空','ITA'],
['TP','TAP','TAP Air Portugal','葡萄牙航空','TAP Portugal'],
['LO','LOT','LOT Polish Airlines','波蘭航空','LOT'],
['TK','THY','Turkish Airlines','土耳其航空'],
['FR','RYR','Ryanair','瑞安航空'],
['U2','EZY','easyJet','易捷航空','easyJet UK'],
['W6','WZZ','Wizz Air','威茲航空'],
['VY','VLG','Vueling','伏林航空','Vueling Airlines'],
['EI','EIN','Aer Lingus','愛爾蘭航空'],
['A3','AEE','Aegean Airlines','愛琴海航空','Aegean'],
['EW','EWG','Eurowings','歐洲之翼航空','歐洲之翼'],
// Middle East and South Asia
['EK','UAE','Emirates','阿聯酋航空','Emirates Airline'],
['QR','QTR','Qatar Airways','卡達航空','卡塔爾航空'],
['EY','ETD','Etihad Airways','阿提哈德航空','Etihad'],
['WY','OMA','Oman Air','阿曼航空'],
['GF','GFA','Gulf Air','海灣航空'],
['SV','SVA','Saudia','沙烏地阿拉伯航空','Saudi Arabian Airlines','Saudi Arabian'],
['FZ','FDB','flydubai','杜拜航空','Fly Dubai'],
['AI','AIC','Air India','印度航空'],
['6E','IGO','IndiGo','靛藍航空','Indigo Airlines'],
['UL','ALK','SriLankan Airlines','斯里蘭卡航空','Sri Lankan Airlines'],
// Australia, New Zealand and Pacific
['QF','QFA','Qantas','澳洲航空','Qantas Airways'],
['JQ','JST','Jetstar Airways','捷星航空','Jetstar'],
['VA','VOZ','Virgin Australia','維珍澳洲航空','VAU'],
['NZ','ANZ','Air New Zealand','紐西蘭航空'],
['FJ','FJI','Fiji Airways','斐濟航空'],
['TN','THT','Air Tahiti Nui','大溪地航空'],
// Central and South America
['AM','AMX','Aeromexico','墨西哥航空','Aeroméxico'],
['Y4','VOI','Volaris','沃拉里斯航空'],
['VB','VIV','Viva Aerobus','Viva Aerobus','VivaAerobus'],
['CM','CMP','Copa Airlines','巴拿馬航空','Copa'],
['AV','AVA','Avianca','哥倫比亞航空','Avianca Airlines'],
['LA','LAN','LATAM Airlines','LATAM 航空','LATAM','LATAM Airlines Group'],
['AR','ARG','Aerolíneas Argentinas','阿根廷航空','Aerolineas Argentinas'],
['G3','GLO','GOL Linhas Aéreas','高爾航空','GOL','GOL Airlines'],
['AD','AZU','Azul Brazilian Airlines','蔚藍巴西航空','Azul','Azul Linhas Aéreas'],
// Africa
['ET','ETH','Ethiopian Airlines','衣索比亞航空'],
['MS','MSR','EgyptAir','埃及航空','Egypt Air'],
['KQ','KQA','Kenya Airways','肯亞航空'],
['AT','RAM','Royal Air Maroc','摩洛哥皇家航空'],
['SA','SAA','South African Airways','南非航空'],
['WB','RWD','RwandAir','盧安達航空'],
];
export const airlines:Airline[]=rows.map(([iata,icao,nameEn,nameZhTW,...aliases])=>({id:`airline:${icao}`,iata,icao,nameEn,nameZhTW,aliases,...(iata==='AZ'?{iataFrom:'2021-10-15'}:{})}));
const codeStart:Record<string,string>={AZ:'2021-10-15',VA:'2011-05-04',VOZ:'2011-05-04',VAU:'2011-05-04',LA:'2017-01-01',LAN:'2017-01-01',OD:'2022-04-28',MXD:'2022-04-28'};
const normalize=(value:string)=>value.normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('en-US');
// Multiple owners of a normalized alias are ambiguous and deliberately do not resolve.
const aliases=new Map<string,Airline|null>();
for(const airline of airlines) for(const value of [airline.iata,airline.icao,airline.nameEn,airline.nameZhTW,...airline.aliases]){const key=normalize(value),prior=aliases.get(key);if(prior===undefined)aliases.set(key,airline);else if(prior&&prior.id!==airline.id)aliases.set(key,null)}
export function resolveAirline(value:string,date?:string):Airline|undefined {
 const key=normalize(value),airline=aliases.get(key);if(!airline)return undefined;
 // Reassigned two-character designators cannot safely identify an older undated flight.
 const start=codeStart[key.toUpperCase()];if(start&&(!date||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date<start))return undefined;
 return airline;
}
/** Display without mutating the source airline value. */
export function airlineIdentity(value:string,date?:string):string{return resolveAirline(value,date)?.nameZhTW??value.trim()}
/** All safe aliases for the same carrier, for local case-insensitive search. */
export function airlineSearchText(value:string,date?:string):string{const a=resolveAirline(value,date);return a?[a.iata,a.icao,a.nameEn,a.nameZhTW,...a.aliases].join(' '):value}

/** Stable grouping key; unknown and ambiguous values retain their original identity. */
export function airlineKey(value:string,date?:string):string{return resolveAirline(value,date)?.id??value.trim()}
export function airlineLabel(key:string):string{return airlines.find(a=>a.id===key)?.nameZhTW??key}
