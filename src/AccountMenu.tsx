import {type MouseEvent,useState} from 'react';
import {ChevronDown,LogOut,UserRound} from 'lucide-react';

type Props={name:string;isAdmin:boolean;onNavigate:(page:'Profile'|'Admin')=>void;onLogout:()=>Promise<void>};

export function AccountMenu({name,isAdmin,onNavigate,onLogout}:Props){
 const [logoutError,setLogoutError]=useState('');
 const initial=Array.from(name.trim())[0]||'';
 const close=(event:MouseEvent<HTMLButtonElement>)=>event.currentTarget.closest('details')?.removeAttribute('open');
 const navigate=(page:'Profile'|'Admin',event:MouseEvent<HTMLButtonElement>)=>{close(event);onNavigate(page)};
 const logout=async(event:MouseEvent<HTMLButtonElement>)=>{close(event);setLogoutError('');try{await onLogout()}catch(error){setLogoutError(error instanceof Error?error.message:'登出失敗，請稍後再試。')}};
 return <details className="account-menu">
  <summary aria-label="開啟帳戶選單"><span className="account-avatar" aria-hidden="true">{initial||<UserRound size={17}/>}</span><span className="account-menu-label">帳戶</span><ChevronDown size={15} aria-hidden="true"/></summary>
  <div className="account-menu-panel">
   <strong className="account-menu-name">{name}</strong>
   <button type="button" onClick={event=>navigate('Profile',event)}>個人設定</button>
   {isAdmin&&<button type="button" onClick={event=>navigate('Admin',event)}>管理存取權限</button>}
   <button type="button" className="account-logout" onClick={event=>void logout(event)}><LogOut size={15}/>登出</button>
   {logoutError&&<p role="alert">{logoutError}</p>}
  </div>
 </details>
}
