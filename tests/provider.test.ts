import {expect,it} from 'vitest';
import {MockFlightProvider} from '../worker/provider';
it('returns multiple labeled mock matches only for the exact date',async()=>{const p=new MockFlightProvider();expect(await p.search('DQ123','2025-01-15')).toHaveLength(2);expect(await p.search('DQ123','2025-01-16')).toHaveLength(0)});
