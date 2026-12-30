import {expect,it} from 'vitest';
import worker from '../worker/index';
import type {Env} from '../worker/auth';

it('adds HSTS only on HTTPS and protects static responses',async()=>{
 const env={ASSETS:{fetch:async()=>new Response('asset',{headers:{'content-type':'text/html'}})}} as unknown as Env;
 for(const scheme of ['http','https']){
  const response=await worker.fetch(new Request(`${scheme}://example.test/`) as never,env);
  expect(await response.text()).toBe('asset');
  expect(response.headers.get('strict-transport-security')).toBe(scheme==='https'?'max-age=31536000':null);
  const csp=response.headers.get('content-security-policy')??'';
  expect(csp).toContain("frame-ancestors 'none'");
  const scripts=csp.split(';').find(d=>d.trim().startsWith('script-src '))?.trim();
  expect(scripts).toBe("script-src 'self' 'wasm-unsafe-eval'");
  expect(csp).toContain("worker-src 'self' blob:");
  expect(response.headers.get('x-frame-options')).toBe('DENY');
 }
});
