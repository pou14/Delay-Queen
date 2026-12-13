/** An override is separate from provider information; `cleared` is intentional. */
export type OverrideKind = 'legacy' | 'manual' | 'cleared';
export type FieldOverride<T> = {kind:'legacy';value:T | null} | {kind:'manual';value:T} | {kind:'cleared';value:null};
export type ResolvedField<T> = {value:T | null;source:'provider' | OverrideKind | 'missing'};

/** Resolve a field without copying temporary provider values into durable storage. */
export function resolveFlightField<T>(provider:T | null | undefined,override?:FieldOverride<T> | null):ResolvedField<T>{
 if(override?.kind==='cleared')return {value:null,source:'cleared'};
 if(override)return {value:override.value,source:override.kind};
 return provider===null||provider===undefined?{value:null,source:'missing'}:{value:provider,source:'provider'};
}
