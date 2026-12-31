import type {RecapData} from './recapData';
import type {SceneId} from './recapTimeline';
export type Intensity='mild'|'sarcastic'|'savage';
type Pair=[string,string];
const lines:Record<SceneId,Record<Intensity,Pair[]>>={
 intro:{mild:[['回憶準備登機。','Memories, ready for boarding.']],sarcastic:[['年度災情報告，登機。','Your turbulence report is boarding.']],savage:[['年度倒楣報告：機票自己買，人生交給航空公司。','Your annual bad-luck report: you bought the ticket, the airline took your time.']]},
 flights:{mild:[['每一趟都有故事。','Every flight has a story.']],sarcastic:[['樂觀，總是先登機。','Optimism boarded first.']],savage:[['買的是機票，附贈的卻是耐心訓練課程。','You paid for flights. Patience training was complimentary.']]},
 map:{mild:[['足跡，串起這一年。','A year connected.']],sarcastic:[['世界很大，登機門很會換。','Big world. Bigger gate changes.']],savage:[['別人環遊世界，你順便考察各國候機室。','Others travel the world. You conduct airport lounge field research.']]},
 outcomes:{mild:[['每一種結果都有紀錄。','Every outcome counts.']],sarcastic:[['時刻表僅供參考。','Schedule subject to reality.']],savage:[['時刻表印得很漂亮，可惜不是承諾。','Beautiful schedule. Shame it's not a promise.']]},
 monthly:{mild:[['每一分鐘都有紀錄。','Every recorded minute counts.']],sarcastic:[['候機時間，也有季節性。','Waiting has seasons too.']],savage:[['航空公司每月定期回收你的自由時間。','The airline's monthly subscription to your free time.']]},
 delay:{mild:[['每一分鐘都有紀錄。','Every minute accounted for.']],sarcastic:[['時間，由航空公司支配。','The airline borrowed your time.']],savage:[['人生不能重來，候機時間倒是可以一直加。','Life has no replay button. Waiting time has unlimited extensions.']]},
 rate:{mild:[['已知紀錄的結果。','The known records tell the story.']],sarcastic:[['準時，全靠機率。','Punctuality is a probability.']],savage:[['準時還是抵累？恭喜參加航空公司抽獎。','On time or delayed? Welcome to the airline lottery.']]},
 worst:{mild:[['這一班，令人難忘。','This one was memorable.']],sarcastic:[['登機門都認識你了。','The gate knew you by name.']],savage:[['恭喜解鎖機場深度遊，機票還是你付的。','Congratulations on your extended airport tour. You paid for it.']]},
 award:{mild:[['依你的紀錄頒獎。','Awarded from your records.']],sarcastic:[['感謝對等待的貢獻。','For services to waiting.']],savage:[['年度被雷冠軍，謝謝航空公司的穩定發揮。','Your delay champion. Finally, some consistency.']]},
 achievements:{mild:[['每一枚勳章都是旅程的見證。','Every medal tells a story.']],sarcastic:[['終於有些回饋不是里程。','Finally, rewards that aren’t miles.']],savage:[['航空公司沒賠的，自己頒獎。','The airline didn’t compensate you. So you gave yourself medals.'],['有些人集點，你集成就。','Some collect miles. You collect plot twists.']]},
 journey:{mild:[['每一公里都是回憶。','Every kilometer is a memory.']],sarcastic:[['地球真的不小。','The planet is quite large.']],savage:[['飛行里程越來越多，留給自己的時間越來越少。','Miles go up. Free time goes missing.']]},
 favorites:{mild:[['熟悉的地方，新的故事。','Familiar places, new stories.']],sarcastic:[['又見面了。','We meet again.']],savage:[['熟到機場應該直接發你員工證。','At this point the airport owes you a staff badge.']]},
 recovery:{mild:[['旅途中找回時間。','Time recovered along the way.']],sarcastic:[['時刻表還有救。','The schedule still has hope.']],savage:[['時間追回來了，還以為航空公司忘了這個功能。','Time recovered. Apparently the airline has that feature.']]},
 luck:{mild:[['下一次會更好。','Better luck next time.']],sarcastic:[['出門前先看運勢。','Check your horoscope before boarding.']],savage:[['不用算命了，你的航班紀錄比命盤還精彩。','Forget horoscopes. Your flight history has enough plot twists.']]},
 final:{mild:[['願下一程更順利。','Smoother journeys ahead.']],sarcastic:[['明年見，如果飛機有來。','See you at the gate. Plane permitting.']],savage:[['感謝航空公司提供年度素材，明年真的不用再贊助了。','Thanks, airlines, for sponsoring this recap. Please don't renew.']]}
};
function hash(s:string){let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0}
export function caption(data:RecapData,scene:SceneId,intensity:Intensity,english:boolean){
 if(scene==='achievements'&&!data.achievements?.levels)return english?'A fresh page for next year.':'明年再來解鎖新成就。';
 if(scene==='final'&&!data.stats.done&&!data.stats.cancelled)return english?'The runway is waiting.':'下一段旅程，等你出發。';
 if(scene==='final'&&data.known.length>0&&data.stats.delayed===0)return english?'No recorded delays. Please share your secret.':'沒有記錄到延誤。請問拜哪間廟？';
 if(data.known.length>0&&data.stats.delayed===0){
  if(scene==='monthly')return english?'No recorded delays this year.':'今年沒有記錄到延誤。';
  if(scene==='outcomes')return english?'Known departures were on time.':'已知航班都準時。';
  if(scene==='flights')return english?'A smooth year for departures.':'今年出發順順利利。';
  if(scene==='map')return english?'The journey came together.':'旅程，一路順風。';
 }
 if(scene==='rate'&&data.stats.rate===0)return english?'Zero delays. Showing off?':'零延誤？來炫耀的嗎？';
 if(scene==='rate'&&data.stats.rate===100&&data.known.length>1)return english?'A perfect score in waiting.':'全勤延誤，穩定發揮。';
 if(scene==='rate'&&data.known.length<3)return english?'Small sample, big suspense.':'樣本很少，懸念很大。';
 const key=JSON.stringify([data.year,data.records.map(f=>[f.id,f.date,f.operational,f.departure_delay,f.airline,f.origin,f.destination]),intensity,scene]);const choices=lines[scene][intensity];return choices[hash(key)%choices.length][english?1:0];
}
