import {withLiveSnapshot,type Flight} from '../src/model';
import {
  effectiveFields,
  readOwnerOverrides,
} from './field-overrides';

export async function readAchievementFlights(
  db: D1Database,
  userId: string,
  allowRetained = false,
  now = Date.now()
): Promise<Flight[]> {
  const rows = await db.prepare(`
    SELECT *
    FROM flights
    WHERE owner_id = ?
      AND development_seed IS NULL
    ORDER BY date DESC, created_at DESC, id ASC
  `).bind(userId).all<Record<string, unknown>>();

  
  const overrides = await readOwnerOverrides(db,userId);

  const retained = new Map<
    string,{minutes:number;estimated:number}
  >();

  if(allowRetained){
    const available = await db.prepare(
      "SELECT name FROM sqlite_master WHERE type='table' AND name='flightaware_departure_estimates'"
    ).first();

    if(available){
      const estimates = await db.prepare(`
        SELECT e.flight_id,e.minutes,e.estimated
        FROM flightaware_departure_estimates e
        JOIN flights f ON f.id=e.flight_id
        JOIN flight_provenance p ON p.flight_id=f.id
        WHERE f.owner_id=?
          AND p.source='flightaware'
          AND f.development_seed IS NULL
      `).bind(userId).all<{
        flight_id:string;
        minutes:number;
        estimated:number;
      }>();

      for(const estimate of estimates.results){
        if(Number.isFinite(estimate.minutes))
          retained.set(estimate.flight_id,estimate);
      }
    }
  }


  return rows.results.map(row => {
    const id = String(row.id);
    const fields = overrides.get(id) ?? {};

    const effective = effectiveFields(
      row,
      null,
      fields
    );

    return withLiveSnapshot({
      retained_departure_estimate:
        retained.get(id)?.minutes ?? null,
      retained_departure_is_estimated:
        retained.get(id)?.estimated !== 0,
      id,
      number: String(row.number),
      date: String(row.date),
      airline: String(effective.airline ?? ''),
      origin: String(effective.origin ?? ''),
      destination: String(effective.destination ?? ''),
      operational: String(effective.operational ?? 'unknown'),
      departure_delay:
        typeof effective.departure_delay === 'number'
          ? effective.departure_delay
          : null,
      arrival_delay:
        typeof effective.arrival_delay === 'number'
          ? effective.arrival_delay
          : null,
      notes: '',
      field_overrides:fields,
    },now);
  });
}
