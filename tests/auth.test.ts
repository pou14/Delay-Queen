import {afterEach,describe,expect,it,vi} from 'vitest';
import {verifyIdToken,googleFetch} from '../worker/auth';
const b64=(x:Uint8Array)=>Buffer.from(x).toString('base64url');
const part=(x:unknown)=>b64(new TextEncoder().encode(JSON.stringify(x)));
describe('Google identity verification',()=>{
 afterEach(()=>vi.unstubAllGlobals());
 it('accepts only a signed, unexpired token with matching audience and nonce',async()=>{
  const keys=await crypto.subtle.generateKey({name:'RSASSA-PKCS1-v1_5',modulusLength:2048,publicExponent:new Uint8Array([1,0,1]),hash:'SHA-256'},true,['sign','verify']);
  const publicKey={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'test-key'};
  vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify({keys:[publicKey]}),{status:200})));
  const issue=async(overrides:Record<string,unknown>={})=>{const h=part({alg:'RS256',kid:'test-key'}),p=part({iss:'https://accounts.google.com',aud:'client',exp:Math.floor(Date.now()/1000)+300,iat:Math.floor(Date.now()/1000),nonce:'once',sub:'123',email:'traveler@example.test',email_verified:true,...overrides});const signature=await crypto.subtle.sign('RSASSA-PKCS1-v1_5',keys.privateKey,new TextEncoder().encode(h+'.'+p));return h+'.'+p+'.'+b64(new Uint8Array(signature))};
  const env={GOOGLE_CLIENT_ID:'client'} as Parameters<typeof verifyIdToken>[1];expect((await verifyIdToken(await issue(),env,'once')).sub).toBe('123');
  await expect(verifyIdToken(await issue(),env,'wrong')).rejects.toThrow();await expect(verifyIdToken(await issue({exp:1}),env,'once')).rejects.toThrow();await expect(verifyIdToken(await issue({aud:'other'}),env,'once')).rejects.toThrow();await expect(verifyIdToken(await issue({email_verified:false}),env,'once')).rejects.toThrow();
 });
});

it('bounds Google requests and reports upstream failures',async()=>{try{const mock=vi.fn(async(_url:string,init:RequestInit)=>{expect(init.signal).toBeInstanceOf(AbortSignal);return new Response('',{status:503})});vi.stubGlobal('fetch',mock);await expect(googleFetch('https://example.test')).rejects.toThrow('temporarily unavailable');expect(mock).toHaveBeenCalledTimes(1)}finally{vi.unstubAllGlobals()}});
