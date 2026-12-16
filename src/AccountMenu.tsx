import {useTranslation} from 'react-i18next';
import i18n from './i18n';
import {type MouseEvent,useState} from 'react';
import {ChevronDown,LogOut,UserRound} from 'lucide-react';

type Props={name:string;isAdmin:boolean;onNavigate:(page:'Profile'|'Admin')=>void;onLogout:()=>Promise<void>};

export function AccountMenu({name,isAdmin,onNavigate,onLogout}:Props){
 useTranslation();
 const [logoutError,setLogoutError]=useState('');
 const initial=Array.from(name.trim())[0]||'';
 const close=(event:MouseEvent<HTMLButtonElement>)=>event.currentTarget.closest('details')?.removeAttribute('open');
 const navigate=(page:'Profile'|'Admin',event:MouseEvent<HTMLButtonElement>)=>{close(event);onNavigate(page)};
 const logout=async(event:MouseEvent<HTMLButtonElement>)=>{close(event);setLogoutError('');try{await onLogout()}catch(error){setLogoutError(error instanceof Error?error.message:i18n.t("shell.s15"))}};
 return <details className="account-menu">
  <summary aria-label={i18n.t("shell.s11")}><span className="account-avatar" aria-hidden="true">{initial||<UserRound size={17}/>}</span><span className="account-menu-label">{i18n.t("shell.s10")}</span><ChevronDown size={15} aria-hidden="true"/></summary>
  <div className="account-menu-panel">
   <strong className="account-menu-name">{name}</strong>
   <button type="button" onClick={event=>navigate('Profile',event)}>{i18n.t("shell.s12")}</button>
   {isAdmin&&<button type="button" onClick={event=>navigate('Admin',event)}>{i18n.t("shell.s13")}</button>}
   <button type="button" className="account-logout" onClick={event=>void logout(event)}><LogOut size={15}/>{i18n.t("shell.s14")}</button>
   {logoutError&&<p role="alert">{logoutError}</p>}
  </div>
 </details>
}
