import type {Env} from './auth';
import type {AirportInfo} from '../src/model';
import {syncAchievementUnlocks} from './achievement-storage';


export async function initializeAchievementBaseline(
  env: Env,
  userId: string,
  now = Date.now()
): Promise<void> {
  const pending = await env.DB.prepare(`
    SELECT user_id
    FROM achievement_legacy_accounts
    WHERE user_id=? AND migrated_at IS NULL
  `).bind(userId).first();

  if (!pending) return;

  const response = await env.ASSETS.fetch(
    new Request('https://assets.internal/airports.json')
  );

  if (!response.ok)
    throw new Error('Achievement initialization unavailable.');

  const airports = await response.json() as Record<string, AirportInfo>;

  await syncAchievementUnlocks(
    env.DB,
    userId,
    airports,
    new Date(now),
    env.FLIGHTAWARE_SHARED_APPROVED === 'true' &&
    env.FLIGHTAWARE_HISTORY_APPROVED === 'true'
  );
}

export async function syncAffectedAchievements(
  env: Env,
  userIds: Iterable<string>,
  now = Date.now()
): Promise<void> {
  const owners = [...new Set(userIds)].filter(Boolean);

  if (!owners.length) return;

  try {
    const schema = await env.DB.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='achievement_unlocks'"
    ).first();

    if (!schema) return;

    const response = await env.ASSETS.fetch(
      new Request('https://assets.internal/airports.json')
    );

    if (!response.ok)
      throw new Error('Airport dataset unavailable.');

    const airports = (await response.json()) as Record<string, AirportInfo>;

    for (const owner of owners) {
      try {
        await syncAchievementUnlocks(
          env.DB, owner, airports, new Date(now),
          env.FLIGHTAWARE_SHARED_APPROVED === 'true' &&
          env.FLIGHTAWARE_HISTORY_APPROVED === 'true'
        );
      } catch {
        console.error('Achievement account synchronization failed.');
      }
    }
  } catch {
    console.error('Achievement synchronization unavailable.');
  }
}
