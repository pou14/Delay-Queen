import i18n from 'i18next';
import {initReactI18next} from 'react-i18next';
import zhTW from './locales/zh-TW.json';
import en from './locales/en.json';
const storageKey = 'dq-language';
function initialLanguage(): 'zh-TW'|'en' {
  try { return localStorage.getItem(storageKey)==='en'?'en':'zh-TW'; }
  catch { return 'zh-TW'; }
}
void i18n.use(initReactI18next).init({resources:{'zh-TW':{translation:zhTW},en:{translation:en}},lng:initialLanguage(),fallbackLng:'zh-TW',supportedLngs:['zh-TW','en'],interpolation:{escapeValue:false}});
export async function setLanguage(language:'zh-TW'|'en') {
  await i18n.changeLanguage(language);
  try { localStorage.setItem(storageKey,language); } catch { /* Storage may be unavailable. */ }
}
export default i18n;
