import {expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FlightTimes} from '../src/FlightTimes';
import type {FlightSnapshot} from '../src/model';
it('distinguishes provider times from a conflicting independently recorded delay',()=>{const snapshot={airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:null,arrival_delay:0,scheduled_departure:'2026-01-01T10:00:00Z',actual_departure:'2026-01-01T10:30:00Z'} as FlightSnapshot;const html=renderToStaticMarkup(<FlightTimes snapshot={snapshot} recordedDepartureDelay={52}/>);expect(html).toContain('航班紀錄的延誤分鐘數與資料來源不同');expect(html).toContain('不能用來確認紀錄的延誤')});
