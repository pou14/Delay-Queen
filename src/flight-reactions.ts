/** Departure captions need confirmed delay; early arrival needs actual arrival evidence. */
export function delayReaction(flight:{operational?:string;departure_delay:number|null;tracking?:{snapshot?:{scheduled_arrival?:string|null;actual_arrival?:string|null}|null}}):string|null {
 const minutes=flight.departure_delay;
 if(flight.operational!=='landed')return null;
 const s=flight.tracking?.snapshot,scheduled=s?.scheduled_arrival?Date.parse(s.scheduled_arrival):NaN,actual=s?.actual_arrival?Date.parse(s.actual_arrival):NaN;
 if((minutes===null||minutes===0)&&Number.isFinite(scheduled)&&Number.isFinite(actual)&&actual<scheduled)return '蛤？今天航空公司有良心？';
 if(minutes===null||!Number.isFinite(minutes)||minutes<0)return null;
 if(minutes===0)return '奇蹟！居然沒有抵累';
 if(minutes<30)return '相信我，一定快登機了';
 if(minutes<60)return '早就知道晚點來機場';
 if(minutes<120)return '算了，先去吃個飯';
 if(minutes<180)return '我到底為什麼要這麼早起';
 if(minutes<240)return '不然機場直接給我一間房？';
 if(minutes<360)return '今天的行程直接送給航空公司';
 if(minutes<720)return '我是來搭飛機還是來上班的？';
 return '在機場待到可以報戶口了';
}
