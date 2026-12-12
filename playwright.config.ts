import {defineConfig} from '@playwright/test';
import {existsSync} from 'node:fs';
const chrome='/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export default defineConfig({testDir:'./e2e',use:{baseURL:process.env.DQ_BASE_URL||'http://localhost:8787',launchOptions:existsSync(chrome)?{executablePath:chrome}:{}},projects:[{name:'mobile',use:{viewport:{width:390,height:844}}},{name:'tablet',use:{viewport:{width:768,height:1024}}},{name:'desktop',use:{viewport:{width:1440,height:900}}}]});
