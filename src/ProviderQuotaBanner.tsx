export type QuotaBannerInfo = {
 stopped?:boolean;
 level:number;
 remaining:number|null;
};

export type ProviderWarnings = {
 flightaware:number;
 aerodatabox:number;
 banners?:{
  flightaware:QuotaBannerInfo;
  aerodatabox:QuotaBannerInfo;
 };
};

export function ProviderQuotaBanner({
 provider,info
}:{
 provider:'flightaware'|'aerodatabox';
 info?:QuotaBannerInfo;
}){
 if(info?.stopped)return <div role="status" className="provider-quota-banner quota-level-100">
  <strong>🛑 女王暫停營業！</strong>
  <span>{provider==='flightaware'?'FlightAware':'AeroDataBox'} 查詢已由管理員暫停，仍可使用手動輸入。</span>
  {typeof info.remaining==='number'&&
   <span>本期預估剩餘 <b>{info.remaining}</b> 次查詢，目前暫停使用。</span>
  }
 </div>;
 if(!info||![75,90,95,100].includes(info.level))
  return null;

 const flightaware=provider==='flightaware';
 const level=info.level;

 const title=level===100
  ?'🪦 查詢額度已迫降。'
  :level===95
   ?'💸 女王的查詢基金快破產了！'
   :level===90
    ?flightaware
     ?'🚨 飛機還有油，女王快沒錢了！'
     :'🚨 航班還沒抵累，額度先撐不住了！'
    :flightaware
     ?'🪫 飛機還沒起飛，額度快飛走了！'
     :'🪫 抵累不限量，查詢有限量！';

 const detail=level===100
  ?'本期可用額度已耗盡，但抵累人生還能繼續。請使用手動輸入。'
  :flightaware
   ?level>=95
    ?'預估本期額度即將用完，建議使用手動輸入。'
    :'預估本期查詢額度所剩不多，省著點用啦。'
   :typeof info.remaining==='number'
    ?<>本期預估剩餘 <b>{info.remaining}</b> 次查詢，請珍惜每一次機會。</>
    :'本期查詢額度所剩不多，省著點用啦。';

 return <div
  role="status"
  className={`provider-quota-banner quota-level-${level}`}
 >
  <strong>{title}</strong>
  <span>{detail}</span>
 </div>;
}
