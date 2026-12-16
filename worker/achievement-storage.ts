import type {AirportInfo} from '../src/model';
import {
  calculateAchievementProgress,
} from '../src/achievement-progress';
import {readAchievementFlights} from './achievement-flights';

export type StoredAchievement = {
  achievement_id: string;
  level: number;
  unlocked_at: number;
  notified_at: number | null;
  source: 'earned' | 'legacy';
};

export async function readAchievementUnlocks(
  db: D1Database,
  userId: string
): Promise<StoredAchievement[]> {
  const result = await db.prepare(`
    SELECT achievement_id, level, unlocked_at, source, notified_at
    FROM achievement_unlocks
    WHERE user_id = ?
    ORDER BY achievement_id, level
  `).bind(userId).all<StoredAchievement>();

  return result.results;
}

export async function syncAchievementUnlocks(
  db: D1Database,
  userId: string,
  airports: Record<string, AirportInfo>,
  now = new Date(),
  allowRetained = false
): Promise<StoredAchievement[]> {
  const flights = await readAchievementFlights(db,userId,allowRetained,now.getTime());
  const progress = calculateAchievementProgress(
    flights,
    {airports, now}
  );

  const account = await db.prepare(`
    SELECT user_id
    FROM achievement_legacy_accounts
    WHERE user_id = ?
      AND migrated_at IS NULL
  `).bind(userId).first();

  const existing = await readAchievementUnlocks(db,userId);
  const known = new Set(
    existing.map(row =>
      JSON.stringify([row.achievement_id,row.level])
    )
  );

  const medals: {
    id:string;
    level:number;
    source:'earned'|'legacy';
  }[] = [];

  for(const item of progress){
    const legacy = !!account &&
      item.legacyEligible &&
      item.level === 0;

    const target = legacy ? 1 : item.level;

    for(let level=1;level<=target;level++){
      const id=item.definition.id;
      const key=JSON.stringify([id,level]);

      if(known.has(key))continue;

      medals.push({
        id,
        level,
        source:legacy?'legacy':'earned',
      });
    }
  }

  const statements:D1PreparedStatement[]=[];
  const timestamp=now.getTime();

  // Limit bound parameters and combine medal writes.
  for(let i=0;i<medals.length;i+=12){
    const group=medals.slice(i,i+12);

    const values=group.map(()=>`(
      ?,?,?,?,?,
      CASE WHEN ?='legacy' OR EXISTS (
        SELECT 1 FROM achievement_legacy_accounts
        WHERE user_id=? AND migrated_at IS NULL
      ) THEN ? ELSE NULL END
    )`).join(',');

    statements.push(db.prepare(`
      INSERT INTO achievement_unlocks (
        user_id,achievement_id,level,
        unlocked_at,source,notified_at
      )
      VALUES ${values}
      ON CONFLICT(user_id,achievement_id,level)
      DO NOTHING
    `).bind(...group.flatMap(medal=>[
      userId,
      medal.id,
      medal.level,
      timestamp,
      medal.source,
      medal.source,
      userId,
      timestamp,
    ])));
  }

  if(account){
    statements.push(db.prepare(`
      UPDATE achievement_legacy_accounts
      SET migrated_at=?
      WHERE user_id=? AND migrated_at IS NULL
    `).bind(timestamp,userId));
  }

  if(!statements.length)return existing;

  await db.batch(statements);

  return readAchievementUnlocks(db,userId);
}


export async function acknowledgeAchievementNotifications(
  db:D1Database,
  userId:string,
  medals:{achievement_id:string;level:number}[],
  now=Date.now()
):Promise<void>{
  const unique=new Map(
    medals.map(medal=>[
      JSON.stringify([medal.achievement_id,medal.level]),
      medal
    ])
  );

  const entries=[...unique.values()];
  const statements:D1PreparedStatement[]=[];

  for(let i=0;i<entries.length;i+=45){
    const group=entries.slice(i,i+45);

    const conditions=group.map(()=>
      '(achievement_id=? AND level=?)'
    ).join(' OR ');

    statements.push(db.prepare(`
      UPDATE achievement_unlocks
      SET notified_at=?
      WHERE user_id=?
        AND notified_at IS NULL
        AND source='earned'
        AND (${conditions})
    `).bind(
      now,
      userId,
      ...group.flatMap(medal=>[
        medal.achievement_id,
        medal.level,
      ])
    ));
  }

  if(statements.length)
    await db.batch(statements);
}
