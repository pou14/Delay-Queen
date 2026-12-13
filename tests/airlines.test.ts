import {expect,it} from 'vitest';
import {airlineIdentity,airlineSearchText} from '../src/airlines';
it('maps recognized IATA, ICAO, English and Chinese aliases without changing unknown airlines',()=>{for(const alias of ['BR','EVA','EVA Air','長榮航空'])expect(airlineIdentity(alias)).toBe('長榮航空');expect(airlineIdentity('AAL')).toBe('美國航空');expect(airlineIdentity('Unknown Air')).toBe('Unknown Air');expect(airlineSearchText('F9')).toContain('Frontier Airlines')});
