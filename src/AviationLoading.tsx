import React from 'react';
import {auditText} from './ui-text';
import './aviation-loading.css';

export function AviationLoading({ready,failed=false,onRetry}:{
 ready:boolean;
 failed?:boolean;
 onRetry?:()=>void;
}){
 return <div className={`dq-loading${ready?" dq-loading-exit":""}`} aria-busy={!failed&&!ready}>
   <div className="dq-cloud dq-cloud-one"/>
   <div className="dq-cloud dq-cloud-two"/>
   <div className="dq-loading-content">
     <div className="dq-logo-orbit">
       <img src="/branding/logo-mark.png" alt="抵累Queen"/>
       <div className="dq-orbit" aria-hidden="true">
         <svg viewBox="0 0 48 48">
           <path fill="#76516f" d="M4 23 19 20 13 6 19 5 29 18 40 16 Q49 18 42 24 L30 28 22 43 16 42 20 30 8 33Z"/>
         </svg>
       </div>
     </div>
     <h1>抵累Queen</h1>
     <p role={failed?'alert':'status'}>
       {failed?auditText("航班資料載入失敗","Unable to load flight data"):auditText("正在準備起飛…","Preparing for takeoff…")}
     </p>
     {failed?<button onClick={onRetry}>{auditText("重新載入","Retry")}</button>:
       <div className="dq-loading-track"><span/></div>}
     <small>DELAY QUEEN AIRLINES</small>
   </div>
 </div>
}
