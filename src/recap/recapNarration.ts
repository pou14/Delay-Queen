import type {RecapData} from './recapData';
import type {SceneId} from './recapTimeline';
export type Intensity='mild'|'sarcastic'|'savage';
type Pair=[string,string];
const lines:Record<SceneId,Record<Intensity,Pair[]>>={
 intro:{mild:[['回憶準備登機。','Memories, ready for boarding.']],sarcastic:[['年度災情報告，登機。','Your turbulence report is boarding.']],savage:[['登機門，連載開始。','The terminal saga begins.']]},
 flights:{mild:[['每一趟都有故事。','Every flight has a story.']],sarcastic:[['樂觀，總是先登機。','Optimism boarded first.']],savage:[['機票已買，耐心另計。','Ticket purchased. Patience sold separately.']]},
 map:{mild:[['足跡，串起這一年。','A year connected.']],sarcastic:[['世界很大，登機門很會換。','Big world. Bigger gate changes.']],savage:[['耐心也跟著環遊世界。','Patience crossed borders too.']]},
 outcomes:{mild:[['每一種結果都有紀錄。','Every outcome counts.']],sarcastic:[['時刻表僅供參考。','Schedule subject to reality.']],savage:[['準時，是限量供應。','Punctuality: limited availability.']]},
 monthly:{mild:[['每一分鐘都有紀錄。','Every recorded minute counts.']],sarcastic:[['候機時間，也有季節性。','Waiting has seasons too.']],savage:[['航空公司的時間管理課。','The airline’s time-management class.']]},
 delay:{mild:[['每一分鐘都有紀錄。','Every minute accounted for.']],sarcastic:[['時間，由航空公司支配。','The airline borrowed your time.']],savage:[['候機室，第二個家。','The terminal: a second home.']]},
 rate:{mild:[['已知紀錄的結果。','The known records tell the story.']],sarcastic:[['準時，全靠機率。','Punctuality is a probability.']],savage:[['準時，限量供應。','Punctuality: a limited offer.']]},
 worst:{mild:[['這一班，令人難忘。','This one was memorable.']],sarcastic:[['登機門都認識你了。','The gate knew you by name.']],savage:[['機場深度旅遊，完成。','Terminal immersion: complete.']]},
 award:{mild:[['依你的紀錄頒獎。','Awarded from your records.']],sarcastic:[['感謝對等待的貢獻。','For services to waiting.']],savage:[['延誤方面，穩定發揮。','Consistently committed to delays.']]},
 achievements:{mild:[['每一枚勳章都是旅程的見證。','Every medal tells a story.']],sarcastic:[['終於有些回饋不是里程。','Finally, rewards that aren’t miles.']],savage:[['航空公司沒賠的，自己頒獎。','The airline didn’t compensate you. So you gave yourself medals.'],['有些人集點，你集成就。','Some collect miles. You collect plot twists.']]},
 journey:{mild:[['每一公里都是回憶。','Every kilometer is a memory.']],sarcastic:[['地球真的不小。','The planet is quite large.']],savage:[['你的第二個家在航廈。','Your second home has a boarding gate.']]},
 favorites:{mild:[['熟悉的地方，新的故事。','Familiar places, new stories.']],sarcastic:[['又見面了。','We meet again.']],savage:[['機場應該給你一把鑰匙。','The airport should give you a key.']]},
 recovery:{mild:[['旅途中找回時間。','Time recovered along the way.']],sarcastic:[['時刻表還有救。','The schedule still has hope.']],savage:[['航空公司終於把時間還你了。','The airline finally gave some time back.']]},
 luck:{mild:[['下一次會更好。','Better luck next time.']],sarcastic:[['出門前先看運勢。','Check your horoscope before boarding.']],savage:[['這不是預言，是你的黑歷史。','Not a prophecy. Just your personal history.']]},
 final:{mild:[['願下一程更順利。','Smoother journeys ahead.']],sarcastic:[['明年見，如果飛機有來。','See you at the gate. Plane permitting.']],savage:[['感謝素材，明年不用了。','Thanks for the material. Please stop.']]}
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
