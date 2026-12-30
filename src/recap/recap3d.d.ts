import type {MontageRoute,MontageTimeline,MontageLocation} from '../../experiments/recap-3d-montage/itinerary.js';
export interface MontageRenderer {
 canvas:HTMLCanvasElement;
 render(time:number,caption?:string):void;
 resize(width:number):void;
 dispose():void;
}
export function createMontageRenderer(options:{routes:MontageRoute[];locations:Record<string,MontageLocation>;timeline:MontageTimeline;width?:number;year:string;english?:boolean;fictional?:boolean}):Promise<MontageRenderer>;
