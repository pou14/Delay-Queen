import {afterAll,beforeAll,describe,expect,it} from 'vitest';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import type {Miniflare as MiniflareType} from 'miniflare';

describe.skipIf(process.env.DQ_D1_TEST!=='1')('native Worker provider fetch',()=>{
 let mf:MiniflareType;const outbound:string[]=[];
 beforeAll(async()=>{
  const {Miniflare,convertV4MiniflareOptions}=await import('miniflare');
  const require=createRequire(import.meta.url),wranglerRequire=createRequire(require.resolve('wrangler/package.json'));
  const {transform}=wranglerRequire('esbuild') as typeof import('esbuild');
  const source=(await transform(readFileSync('worker/provider.ts','utf8'),{loader:'ts',format:'esm'})).code;
  const script=`${source}
   export default {async fetch(request){
    const mode=new URL(request.url).searchParams.get('mode');
    if(mode==='original'){const holder={fetcher:fetch};try{await holder.fetcher('https://aeroapi.flightaware.com/aeroapi/flights/AA1');return Response.json({ok:true})}catch(e){return Response.json({name:e.name,message:e.message})}}
    try{const provider=mode==='aero'?new AeroDataBoxProvider('fixture-key'):new FlightAwareProvider('fixture-key');const ident=mode==='http'?'AA500':mode==='network'?'AA999':mode==='timeout'?'AA408':'AA1392';const value=await provider.search(ident,'2026-12-13');return Response.json({value})}catch(e){return Response.json({error:e.message})}
   }};`;
  mf=new Miniflare(convertV4MiniflareOptions({modules:true,script,outboundService:{node:(request,response)=>{
   const path=request.url??'',host=request.headers.host??'';outbound.push(host+path.split('?')[0]);
   if(!['aeroapi.flightaware.com','aerodatabox.p.rapidapi.com'].includes(host)){response.writeHead(403);response.end('blocked');return}
   if(path.includes('AA999')){response.destroy();return}
   if(path.includes('AA408')){setTimeout(()=>{if(!response.destroyed)response.end('{}')},11000);return}
   if(path.includes('AA500')){response.writeHead(503);response.end('private provider body');return}
   response.setHeader('Content-Type','application/json');
   if(host==='aerodatabox.p.rapidapi.com'){response.end(JSON.stringify([{status:'Expected',airline:{iata:'AA'},departure:{airport:{iata:'DFW'},scheduledTime:{utc:'2026-12-14T01:07:00Z',local:'2026-12-13T19:07:00'}},arrival:{airport:{iata:'IAH'},scheduledTime:{utc:'2026-12-14T02:25:00Z',local:'2026-12-13T20:25:00'}}}]));return}
   response.end(JSON.stringify({num_pages:1,flights:[{fa_flight_id:'fixture-id',operator_iata:'AA',origin:{code_iata:'DFW',timezone:'America/Chicago'},destination:{code_iata:'IAH'},scheduled_out:'2026-12-14T01:07:00Z',scheduled_in:'2026-12-14T02:25:00Z'}]}));
  }}
  }));
 });
 afterAll(async()=>{await mf?.dispose()});
 const call=async(mode:string)=>{const r=await mf.dispatchFetch('http://runtime.test/?mode='+mode);return await r.json() as {name?:string;message?:string;error?:string;value?:Array<{origin:string;destination:string;operational:string}>}};
 it('reproduces the original illegal invocation before transport',async()=>{const before=outbound.length,result=await call('original');expect(result.name).toBe('TypeError');expect(result.message).toContain('Illegal invocation');expect(outbound).toHaveLength(before)});
 it('uses native fetch through intercepted transport and parses FlightAware and AeroDataBox results',async()=>{const first=await call('flightaware'),second=await call('aero');expect(first.value?.[0]).toMatchObject({origin:'DFW',destination:'IAH',operational:'scheduled'});expect(second.value?.[0]).toMatchObject({origin:'DFW',destination:'IAH',operational:'scheduled'});expect(outbound.some(x=>x.startsWith('aeroapi.flightaware.com/'))).toBe(true);expect(outbound.some(x=>x.startsWith('aerodatabox.p.rapidapi.com/'))).toBe(true)});
 it('handles a transport failure and an upstream HTTP error without exposing bodies',async()=>{expect((await call('network')).error).toBe('Flight information is temporarily unavailable.');expect((await call('http')).error).toBe('Flight information is temporarily unavailable (HTTP 503).')});
 it('stops a slow outbound request at the native Worker timeout',async()=>{const start=Date.now();expect((await call('timeout')).error).toBe('Flight information is temporarily unavailable.');expect(Date.now()-start).toBeGreaterThanOrEqual(9000)},20000);
});
