import {isPastUnconfirmed} from './localization';
import {departureTier} from './punctuality';
export function delayReaction(flight:{date?:string;operational?:string;departure_delay:number|null;early_arrival_minutes?:number;tracking?:{snapshot?:{scheduled_arrival?:string|null;actual_arrival?:string|null;estimated_departure_delay?:number|null}|null}}):string|null {
 const s=flight.tracking?.snapshot, status=flight.operational;
 if(isPastUnconfirmed(flight))return '航班狀態待確認';
 if(status==='cancelled')return '等了半天，結果不用飛了：）';
 if(status==='diverted')return null;
 if(status==='departed'||status==='in_flight')return '謝天謝地，終於飛了';
 if(status==='unknown'||!status)return '航空公司還在跟我玩猜猜樂';
 if(status==='landed'){
  if(departureTier(flight.departure_delay)==='minor-delay')return '還好，只浪費了一點生命';
  const scheduled=s?.scheduled_arrival?Date.parse(s.scheduled_arrival):NaN,actual=s?.actual_arrival?Date.parse(s.actual_arrival):NaN;
  if((flight.departure_delay===null||flight.departure_delay<=30)&&(!!flight.early_arrival_minutes||(Number.isFinite(scheduled)&&Number.isFinite(actual)&&actual<scheduled)))return '蛤？航空公司今天有良心？';
  if(flight.departure_delay===null)return '謝天謝地，終於飛了';
  if(flight.departure_delay>0&&flight.departure_delay<=30)return '還好，這班算準時';
 }
 const waiting=status==='scheduled';
 const minutes=waiting?s?.estimated_departure_delay:flight.departure_delay;
 if(minutes===null||minutes===undefined||!Number.isFinite(minutes)||minutes<0)return waiting?'先祈禱這班不要抵累':null;
 const captions=waiting?['今天人品不錯喔','相信我，一定快登機了','早就知道晚點來機場','算了，先去吃個飯','我到底為什麼要這麼早起','不然機場直接給我一間房？','今天的行程直接送給航空公司','我是來搭飛機還是來上班的？','在機場待到可以報戶口了']:['奇蹟！居然沒有抵累','還好，只浪費了一點生命','早就知道那天晚點去機場','又少了兩集劇可以追','半天的行程就這樣沒了','那天根本是去機場度假的','謝謝航空公司浪費我半天人生','在機場上了一天班，還沒薪水','花錢買了一日機場住宿體驗'];
 return captions[minutes===0?0:minutes<30?1:minutes<60?2:minutes<120?3:minutes<180?4:minutes<240?5:minutes<360?6:minutes<720?7:8];
}
