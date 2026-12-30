import {uiText} from './ui-text';
import {useEffect,useRef,useState} from 'react';
import {achievementTiers} from './achievement-levels';
import type {RecapUnlock} from './recap/recapAchievements';
import type {AchievementProgress} from './achievement-progress';

type Celebration = {
  id: string;
  name: string;
  icon: string;
  level: number;
  count: number;
};


export function useAchievements({
  currentProgress,
  persistentProgress,
  revision=0,
  userId,
  demo,
  enabled,
}:{
  currentProgress:AchievementProgress[];
  persistentProgress:AchievementProgress[];
  revision?:number;
  userId:string;
  demo:boolean;
  enabled:boolean;
}) {
  const [stored,setStored] = useState<{
    userId:string;
    levels:Record<string,number>;
    unlocks?:RecapUnlock[];
  }>({userId:'',levels:{}});

  const [celebrations,setCelebrations] =
    useState<Celebration[]>([]);

  const [celebrationOwner,setCelebrationOwner] =
    useState('');

  const pendingAck = useRef<{
    userId:string;
    medals:{achievement_id:string;level:number}[];
  }|null>(null);

  const activeDefinitions = useRef(currentProgress);
  activeDefinitions.current = currentProgress;

  useEffect(() => {
    pendingAck.current=null;
    setCelebrations([]);
    setCelebrationOwner(userId);
  },[userId,demo]);

  const [syncError,setSyncError] = useState(false);
  const [retry,setRetry] = useState(0);

  const progressKey = JSON.stringify(
    persistentProgress.map(item => [
      item.definition.id,
      item.progress,
    ])
  );

  useEffect(() => {
    if (demo || !enabled) return;

    const controller = new AbortController();
    setSyncError(false);

    fetch('/api/achievements',{
      method:'POST',
      credentials:'same-origin',
      signal:controller.signal,
    })
      .then(async response => {
        if (!response.ok)
          throw new Error('Achievement sync failed');

        return response.json() as Promise<{
          unlocks:{
            achievement_id:string;
            level:number;
            unlocked_at:number;
            source:'earned'|'legacy';
            notified_at:number|null;
          }[];
        }>;
      })
      .then(data => {
        if (controller.signal.aborted) return;

        const levels:Record<string,number> =
          Object.create(null);

        for (const row of data.unlocks) {
          if (
            Number.isInteger(row.level) &&
            row.level >= 1 &&
            row.level <= 5
          ) {
            levels[row.achievement_id] = Math.max(
              levels[row.achievement_id] ?? 0,
              row.level
            );
          }
        }

        setStored({userId,levels,unlocks:data.unlocks});

        const definitions = new Map(
          activeDefinitions.current.map(item=>[
            item.definition.id,item.definition
          ])
        );

        const fresh = new Map<string,Celebration>();
        const pending:{achievement_id:string;level:number}[]=[];

        for(const row of data.unlocks){
          if(row.source!=='earned' ||
             row.notified_at!==null ||
             !Number.isInteger(row.level) ||
             row.level<1 || row.level>5)
            continue;

          const definition=definitions.get(row.achievement_id);
          if(!definition) continue;

          const previous=fresh.get(row.achievement_id);

          fresh.set(row.achievement_id,{
            id:row.achievement_id,
            name:definition.name,
            icon:definition.icon,
            level:Math.max(previous?.level??0,row.level),
            count:(previous?.count??0)+1,
          });

          pending.push({
            achievement_id:row.achievement_id,
            level:row.level,
          });
        }

        if(fresh.size){
          setCelebrationOwner(userId);
          setCelebrations([...fresh.values()]);

          pendingAck.current={userId,medals:pending};
        }
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setSyncError(true);
      });

    return () => controller.abort();
  },[userId,demo,enabled,progressKey,retry,revision]);

  const activeCelebrations =
    enabled && !demo && celebrationOwner === userId
      ? celebrations : [];

  useEffect(() => {
    if(!enabled || demo ||
       celebrationOwner!==userId ||
       !celebrations.length)return;

    let firstFrame=0;
    let secondFrame=0;
    let timer:number|undefined;
    let started=false;

    function cancelFrames(){
      cancelAnimationFrame(firstFrame);
      cancelAnimationFrame(secondFrame);
    }

    function present(){
      cancelFrames();

      if(started || document.visibilityState!=='visible')
        return;

      firstFrame=requestAnimationFrame(()=>{
        secondFrame=requestAnimationFrame(()=>{
          if(document.visibilityState!=='visible')return;

          started=true;

          const pending=pendingAck.current;

          if(pending?.userId===userId){
            pendingAck.current=null;

            void fetch('/api/achievements',{
              method:'PATCH',
              credentials:'same-origin',
              headers:{'Content-Type':'application/json'},
              body:JSON.stringify({medals:pending.medals}),
            }).then(response=>{
              if(!response.ok)
                throw new Error('Acknowledgement failed');
            }).catch(()=>{
              // The server retains unacknowledged medals.
            });
          }

          timer=window.setTimeout(()=>{
            setCelebrations([]);
          },5400);
        });
      });
    }

    present();

    document.addEventListener('visibilitychange',present);

    return ()=>{
      cancelFrames();
      if(timer!==undefined)window.clearTimeout(timer);
      document.removeEventListener('visibilitychange',present);
    };
  },[celebrations,celebrationOwner,userId,demo,enabled]);

  const celebrationCount = activeCelebrations.reduce(
    (total,item) => total+item.count,0
  );

  const queenCelebration = activeCelebrations.some(
    item => item.level === 5
  );


  const notification = (
    <>
      {activeCelebrations.length > 0 && (
        <aside
          className={`ac-celebration ${queenCelebration?'ac-queen-celebration':''}`}
          aria-label={uiText("新成就通知")}
        >
          <div className="ac-celebration-header">
            <strong role="status">
              {queenCelebration?uiText(uiText("👑 女王誕生！")):uiText(uiText("✨ 新成就解鎖！"))}
            </strong>
            <button
              type="button"
              aria-label={uiText("關閉成就通知")}
              onClick={()=>setCelebrations([])}
            >
              <svg
                className="ac-countdown-ring"
                viewBox="0 0 44 44"
                aria-hidden="true"
              >
                <circle
                  className="ac-countdown-track"
                  cx="22" cy="22" r="19"
                />
                <circle
                  className="ac-countdown-progress"
                  cx="22" cy="22" r="19"
                  pathLength="100"
                />
              </svg>
              <svg width="18" height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                aria-hidden="true">
                <path d="M6 6L18 18M18 6L6 18"/>
              </svg>
            </button>
          </div>

          <div className="ac-celebration-list">
            {activeCelebrations.map(item=>(
              <div
                className="ac-celebration-item"
                key={item.id}
              >
                <span className="ac-celebration-icon">
                  {item.icon}
                </span>
                <div>
                  <strong>{uiText(item.name)}</strong>
                  <small>
                    {achievementTiers[item.level-1].icon}
                    {' Lv.'}{item.level}
                    {' '}{uiText(achievementTiers[item.level-1].name)}
                  </small>
                </div>
                <span>+{item.count}</span>
              </div>
            ))}
          </div>

          <p style={{
            textAlign:'center',
            fontSize:14,
            lineHeight:1.6,
            margin:'12px 0',
          }}>
            {queenCelebration
              ? uiText(uiText("別人是航空公司的常客，你是航空公司的受害者代表。👑"))
              : uiText(uiText("恭喜！你的不幸終於有了回報！"))}
          </p>

          <div className="ac-celebration-footer">
            {uiText("🎉 收藏進度 +")}{celebrationCount}
          </div>
        </aside>
      )}

    </>
  );

  return {
    stored,
    syncError,
    retrySync:()=>setRetry(value=>value+1),
    activeCelebrations,
    notification,
  };
}

export type AchievementState =
  ReturnType<typeof useAchievements>;
