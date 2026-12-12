import {expect,it} from 'vitest';
import {ranks} from '../src/Rankings';
import type {Flight} from '../src/model';
it('ranks only completed flights with known punctuality and displays sample sizes',()=>{const base={id:'1',number:'BR52',date:'2025-01-01',airline:'EVA',origin:'TPE',destination:'IAH',operational:'landed',departure_delay:20,arrival_delay:null,notes:''} as Flight;const out=ranks([base,{...base,departure_delay:0},{...base,departure_delay:null},{...base,operational:'cancelled',departure_delay:200}],f=>f.airline);expect(out).toEqual([{name:'EVA',known:2,delayed:1,minutes:20}])});
