import {expect,test} from '@playwright/test';
const flight={id:'one',number:'DQ1',date:'2025-03-01',airline:'Example',origin:'TPE',destination:'SFO',operational:'landed',departure_delay:31,arrival_delay:0,notes:'PRIVATE NOTE'};
async function setup(page:import('@playwright/test').Page,english=false,empty=false,rich=false,now='2026-12-15T12:00:00Z',reportYears?:string[]){
 await page.clock.setFixedTime(new Date(now));
 await page.addInitScript(lang=>localStorage.setItem('dq-language',lang),english?'en':'zh-TW');
 await page.route('**/api/**',route=>{const p=new URL(route.request().url()).pathname;const data=p==='/api/auth/me'?{id:'test-user',name:'Traveler',role:'admin'}:p==='/api/preferences'?{order:['metrics','recent','friends','summary'],hidden:[]}:p==='/api/flights'?(reportYears?reportYears.map(y=>({...flight,id:'flight-'+y,date:y+'-03-01'})):empty?[]:rich?[flight,{...flight,id:'two',number:'DQ2',date:'2025-05-12',airline:'Another Air',origin:'SFO',destination:'NRT',departure_delay:0},{...flight,id:'three',number:'DQ3',date:'2025-08-04',airline:'Example',origin:'NRT',destination:'TPE',departure_delay:20},{...flight,id:'four',number:'DQ4',date:'2025-10-01',origin:'TPE',destination:'HKG',operational:'cancelled',departure_delay:null},{...flight,id:'five',number:'DQ5',date:'2025-11-15',origin:'TPE',destination:'ICN',departure_delay:null}]:[flight]):p==='/api/profile'?{display_name:'Traveler',avatar:'',leaderboard:false,share_history:false}:p==='/api/leaderboard'?{entries:[]}:[];return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify(data)})});
 await page.goto('/');await page.getByRole('button',{name:english?'Stats':'統計',exact:true}).click();
 if(!empty&&!reportYears)await page.locator('.wrapped-heading select').selectOption('2025');
}
for(const size of [{width:390,height:844},{width:430,height:932}])test(`fullscreen mobile recap ${size.width}`,async({page})=>{
 await page.setViewportSize(size);await setup(page);await page.getByRole('button',{name:'播放年度回顧'}).click();
 const dialog=page.getByRole('dialog',{name:'年度飛行回顧'}),canvas=dialog.locator('canvas');
 await expect(dialog).toBeVisible();
 await expect(dialog.locator('.recap-card-controls')).toBeHidden();
 await expect(dialog.locator('.recap-mobile-play')).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'暫停',exact:true})).toHaveCount(0);
 await expect(dialog.getByRole('button',{name:'播放',exact:true})).toHaveCount(0);
 expect(await dialog.locator('.recap-story-count').evaluate(node=>node.getBoundingClientRect().width)).toBeLessThanOrEqual(1);
 await expect(dialog.locator('.recap-card-steps')).toBeVisible();
 expect(await dialog.locator('.recap-story-header').evaluate(node=>getComputedStyle(node).position)).toBe('absolute');
 const art=await dialog.locator('.recap-card-art').boundingBox(),header=await dialog.locator('.recap-story-header').boundingBox();
 expect(art?.height).toBeCloseTo(size.height);expect(art?.width).toBeCloseTo(size.width);
 expect(header!.y).toBeGreaterThanOrEqual(art!.y);expect(header!.y+header!.height).toBeLessThan(art!.y+art!.height);
 await expect(dialog.getByText('回顧設定',{exact:true})).toHaveCount(0);
 const bounds=await dialog.locator('.recap-player').boundingBox();expect(bounds?.width).toBeCloseTo(size.width);expect(bounds?.height).toBeCloseTo(size.height);
 await dialog.locator('[data-tap="next"]').click();await expect(canvas).toHaveAttribute('data-card-index','1');
 await dialog.locator('[data-tap="previous"]').click();await expect(canvas).toHaveAttribute('data-card-index','0');
 await dialog.getByRole('button',{name:'匯出',exact:true}).click();await expect(dialog.getByRole('region',{name:'匯出年度回顧'})).toBeVisible();
 await dialog.getByRole('button',{name:'關閉匯出'}).click();await expect(dialog.getByRole('region',{name:'匯出年度回顧'})).toHaveCount(0);
 // A mobile user has no play button, so dismissing export must resume an unfinished card.
 const bar=dialog.locator('.recap-card-steps button.current span');const before=await bar.evaluate(node=>parseFloat((node as HTMLElement).style.width));
 await expect.poll(()=>bar.evaluate(node=>parseFloat((node as HTMLElement).style.width))).toBeGreaterThan(before);
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await dialog.getByRole('button',{name:'關閉',exact:true}).click();await expect(dialog).toHaveCount(0);
 await expect(page.getByRole('button',{name:'儲存／分享圖片'})).toBeVisible();
});
test('English player allows cancellation of local export',async({page})=>{await setup(page,true);await page.getByRole('button',{name:'Download Recap'}).click();const dialog=page.getByRole('dialog',{name:'Annual flight recap'});await expect(dialog).toContainText('restricted provider data is excluded');await dialog.getByRole('button',{name:/Create recap video/}).click();await expect(dialog.getByRole('button',{name:'Cancel'})).toBeVisible();await dialog.getByRole('button',{name:'Cancel'}).click();await expect(dialog.getByRole('button',{name:/Create recap video/})).toBeEnabled();await dialog.getByRole('button',{name:'Close export'}).click();await dialog.getByRole('button',{name:'Close',exact:true}).click()});
test('empty recap can be recorded and downloaded locally',async({page})=>{test.setTimeout(45000);await setup(page,true,true);await page.getByRole('button',{name:'Download Recap'}).click();const dialog=page.getByRole('dialog',{name:'Annual flight recap'});await dialog.getByRole('button',{name:/Create recap video/}).click();const download=dialog.getByRole('button',{name:/Download (MP4|WebM)/});await expect(download).toBeVisible({timeout:30000});const pending=page.waitForEvent('download');await download.click();const file=await pending;expect(file.suggestedFilename()).toMatch(/\.((mp4)|(webm))$/)});
test('existing annual PNG export still downloads',async({page})=>{await setup(page);await page.evaluate(()=>{Object.defineProperty(navigator,'share',{value:undefined,configurable:true})});const pending=page.waitForEvent('download');await page.getByRole('button',{name:'儲存／分享圖片'}).click();const file=await pending;expect(file.suggestedFilename()).toBe('Delay-Queen-Wrapped-2025.png')});

test('populated recap exports chase and chart scenes',async({page},testInfo)=>{
 test.setTimeout(120000);
 await page.setViewportSize({width:1100,height:900});
 await setup(page,true,false,true);
 await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'});
 await dialog.getByRole('button',{name:'Pause'}).click();
 const position=dialog.getByLabel('Playback position');
 const canvas=dialog.locator('canvas');
 await expect(canvas).toHaveAttribute('data-map-renderer','3d',{timeout:30000});
 const scenes: {id:string;start:number;duration:number}[]=JSON.parse((await canvas.getAttribute('data-recap-timeline'))!);
 const at=(id:string,fraction:number)=>{const s=scenes.find(x=>x.id===id)!;return s.start+s.duration*fraction};
 const shots:[string,number][]=[['chase',at('map',.3)],['network',at('map',.9)],['favorites',at('favorites',.5)],['recovery',at('recovery',.5)],['worst',at('worst',.5)],['airlines',at('award',.5)]];
 for(const [name,time] of shots){
  const i=scenes.findIndex(s=>time>=s.start&&time<s.start+s.duration);await dialog.locator(`[data-card-target="${i}"]`).click();await position.fill(String(time-scenes[i].start));await page.waitForTimeout(350);
  await canvas.screenshot({path:testInfo.outputPath(`${name}-playback.png`)});
 }
 await dialog.getByRole('button',{name:'Export',exact:true}).click();
 await dialog.getByRole('button',{name:/Create recap video/}).click();
 await expect(dialog.getByRole('button',{name:/Download (MP4|WebM)/})).toBeVisible({timeout:85000});
 const pending=page.waitForEvent('download');await dialog.getByRole('button',{name:/Download (MP4|WebM)/}).click();
 const download=await pending;const videoPath=testInfo.outputPath(download.suggestedFilename());await download.saveAs(videoPath);
 const fs=await import('node:fs/promises');expect((await fs.stat(videoPath)).size).toBeGreaterThan(100000);
 await page.route('**/__recap_video__',route=>route.fulfill({path:videoPath,contentType:videoPath.endsWith('.mp4')?'video/mp4':'video/webm'}));
 const frames=await page.evaluate(async(shots)=>{
  const response=await fetch('/__recap_video__');const url=URL.createObjectURL(await response.blob());const video=document.createElement('video');video.muted=true;video.src=url;
  await new Promise<void>((resolve,reject)=>{video.onloadeddata=()=>resolve();video.onerror=()=>reject(Error('Cannot decode exported video'))});
  const canvas=document.createElement('canvas');canvas.width=720;canvas.height=1280;const ctx=canvas.getContext('2d')!;const frames:Record<string,string>={};
  for(const [name,t] of shots){video.currentTime=t;await new Promise<void>((resolve,reject)=>{video.onseeked=()=>resolve();video.onerror=()=>reject(Error('Cannot seek exported video'))});ctx.drawImage(video,0,0,720,1280);frames[name]=canvas.toDataURL('image/png')}
  URL.revokeObjectURL(url);return frames;
 },shots);
 for(const [name,url] of Object.entries(frames))await fs.writeFile(testInfo.outputPath(`${name}-export.png`),Buffer.from(url.split(',')[1],'base64'));
});
test('Chinese visual scenes fit a portrait phone',async({page},testInfo)=>{
 test.setTimeout(90000);
 await page.setViewportSize({width:430,height:932});await setup(page,false,false,true);
 await page.getByRole('button',{name:'播放年度回顧'}).click();const dialog=page.getByRole('dialog',{name:'年度飛行回顧'}),canvas=dialog.locator('canvas');
 await expect(canvas).toHaveAttribute('data-map-renderer','3d',{timeout:30000});
 const scenes:{id:string;start:number;duration:number}[]=JSON.parse((await canvas.getAttribute('data-recap-timeline'))!);
 for(const [id,fraction,name] of [['map',.3,'chase-zh'],['map',.9,'network-zh'],['favorites',.5,'favorites-zh'],['recovery',.5,'recovery-zh']] as const){
  const i=scenes.findIndex(s=>s.id===id);
  if((await canvas.getAttribute('data-card-index'))===String(i)){
   await dialog.locator('[data-tap="previous"]').click();
  }
  await dialog.locator(`[data-card-target="${i}"]`).click();
  await page.waitForTimeout(Math.ceil(scenes[i].duration*fraction*1000)+350);
  await canvas.screenshot({path:testInfo.outputPath(`${name}.png`)});
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 }
});

test('manual recap holds the completed card until Next is clicked',async({page})=>{
 await page.setViewportSize({width:1100,height:900});
 await setup(page,true,true);
 await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'}),canvas=dialog.locator('canvas');
 await expect(canvas).toHaveAttribute('data-card-index','0');
 await expect(dialog.getByRole('button',{name:'Replay',exact:true})).toBeVisible({timeout:10000});
 const still=await canvas.screenshot();
 await page.waitForTimeout(1200);
 expect(await canvas.screenshot()).toEqual(still);
 await expect(canvas).toHaveAttribute('data-card-index','0');
 await dialog.getByRole('button',{name:'Next scene'}).click();
 await expect(canvas).toHaveAttribute('data-card-index','1');
 await dialog.getByRole('button',{name:'Previous scene'}).click();
 await expect(canvas).toHaveAttribute('data-card-index','0');
});

test('current static card exports a complete 1080p PNG without recording',async({page})=>{
 await page.setViewportSize({width:390,height:844});await setup(page,true,true);
 await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'});
 await dialog.locator('[data-tap="next"]').click();
 await dialog.getByRole('button',{name:'Export',exact:true}).click();
 await dialog.getByRole('button',{name:/Save current card/}).click();
 const save=dialog.getByRole('button',{name:'Download PNG'});await expect(save).toBeVisible();
 const pending=page.waitForEvent('download');await save.click();const download=await pending;
 expect(download.suggestedFilename()).toMatch(/-02-flights\.png$/);
 const bytes=await (await import('node:fs/promises')).readFile((await download.path())!);
 expect(bytes.readUInt32BE(16)).toBe(1080);expect(bytes.readUInt32BE(20)).toBe(1920);
});
test('all static cards can be downloaded as one ZIP without MediaRecorder',async({page})=>{
 await page.addInitScript(()=>Object.defineProperty(window,'MediaRecorder',{value:undefined,configurable:true}));
 await setup(page,true,true);await page.getByRole('button',{name:'Download Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'});
 await dialog.getByRole('button',{name:/Export all cards/}).click();
 const save=dialog.getByRole('button',{name:'Download ZIP'});await expect(save).toBeVisible();
 const pending=page.waitForEvent('download');await save.click();const download=await pending;
 expect(download.suggestedFilename()).toMatch(/-cards\.zip$/);
 const bytes=await (await import('node:fs/promises')).readFile((await download.path())!);
 expect(bytes.readUInt32LE(0)).toBe(0x04034b50);expect(bytes.readUInt32LE(bytes.length-22)).toBe(0x06054b50);
 expect(bytes.readUInt16LE(bytes.length-12)).toBeGreaterThanOrEqual(3);
});

for(const width of [320,390,430])test(`mobile annual recap preview has compact stacked actions at ${width}px`,async({page})=>{
 await page.setViewportSize({width,height:844});await setup(page);
 const preview=page.locator('.recap-preview'),play=preview.getByRole('button',{name:'播放年度回顧'}),download=preview.getByRole('button',{name:'下載年度回顧'});
 await expect(preview).toBeVisible();
 const a=(await play.boundingBox())!,b=(await download.boundingBox())!,card=(await preview.boundingBox())!;
 expect(a.height).toBeGreaterThanOrEqual(44);expect(b.height).toBeGreaterThanOrEqual(44);
 expect(a.width).toBeCloseTo(b.width);expect(b.y).toBeGreaterThanOrEqual(a.y+a.height);
 expect(a.x).toBeGreaterThanOrEqual(card.x);expect(b.x+b.width).toBeLessThanOrEqual(card.x+card.width+.5);
 expect(await preview.locator('.recap-preview-art').evaluate(node=>getComputedStyle(node).opacity)).toBe('0.1');
 await expect(preview.locator('.recap-preview-art i')).toBeHidden();
 await play.click();await expect(page.getByRole('dialog',{name:'年度飛行回顧'})).toBeVisible();
});
test('desktop recap preview retains its original horizontal composition',async({page})=>{
 await page.setViewportSize({width:1280,height:900});await setup(page);
 const preview=page.locator('.recap-preview');await expect(preview).toBeVisible();
 expect(await preview.evaluate(node=>getComputedStyle(node).display)).toBe('flex');
 expect(await preview.locator('.recap-preview-copy>div').evaluate(node=>getComputedStyle(node).display)).toBe('flex');
 expect(await preview.locator('.recap-preview-art').evaluate(node=>getComputedStyle(node).position)).toBe('relative');
});

test('recap availability follows the selected year, including past and future years',async({page})=>{
 await setup(page,true,false,false,'2026-07-15T12:00:00Z',['2025','2026','2027']);
 const year=page.locator('.wrapped-heading select'),preview=page.locator('.recap-preview');
 await year.selectOption('2026');
 await expect(preview).toHaveCount(0);
 await expect(page.locator('.wrapped-metrics')).toBeVisible();
 await expect(page.getByRole('button',{name:'Save / Share image'})).toBeVisible();
 await year.selectOption('2025');
 await expect(preview).toBeVisible();
 await expect(page.getByRole('button',{name:'Download Recap'})).toBeVisible();
 await year.selectOption('2027');
 await expect(preview).toHaveCount(0);
});
test('December unlock persists across the new year without reloading',async({page})=>{
 await setup(page,true,false,false,'2026-11-30T15:59:59Z',['2025','2026','2027']);
 const year=page.locator('.wrapped-heading select');
 await year.selectOption('2026');
 await expect(page.locator('.recap-preview')).toHaveCount(0);
 await page.clock.setFixedTime(new Date('2026-11-30T16:00:00Z'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(page.locator('.recap-preview')).toBeVisible();
 await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'});
 await expect(dialog).toBeVisible();
 await page.clock.setFixedTime(new Date('2026-12-31T16:00:00Z'));
 await page.evaluate(()=>window.dispatchEvent(new Event('focus')));
 await expect(dialog).toBeVisible();
 await dialog.getByRole('button',{name:'Close',exact:true}).click();
 await expect(page.locator('.recap-preview')).toBeVisible();
 await year.selectOption('2027');
 await expect(page.locator('.recap-preview')).toHaveCount(0);
 await year.selectOption('2026');
 await expect(page.locator('.recap-preview')).toBeVisible();
});

test('current annual report is selected despite a future booking',async({page})=>{await setup(page,true,false,false,'2026-12-30T12:00:00Z',['2025','2026','2027']);await expect(page.locator('.wrapped-heading select')).toHaveValue('2026');await expect(page.locator('.recap-preview')).toBeVisible()});

test('Retina recap matches artwork and 3D renderer resolution',async({browser})=>{
 test.setTimeout(60000);
 const context=await browser.newContext({viewport:{width:430,height:932},deviceScaleFactor:3});
 try{
  const page=await context.newPage();await setup(page);await page.getByRole('button',{name:'播放年度回顧'}).click();
  const dialog=page.getByRole('dialog',{name:'年度飛行回顧'}),canvas=dialog.locator('canvas');
  await expect(canvas).toHaveAttribute('data-art-width','1296');
  expect(await canvas.evaluate(c=>({w:(c as HTMLCanvasElement).width,h:(c as HTMLCanvasElement).height}))).toEqual({w:1290,h:2796});
  await expect(canvas).toHaveAttribute('data-map-renderer','3d',{timeout:30000});
  const scenes=JSON.parse((await canvas.getAttribute('data-recap-timeline'))!) as {id:string}[];
  await dialog.locator(`[data-card-target="${scenes.findIndex(s=>s.id==='map')}"]`).click();
  await expect(canvas).toHaveAttribute('data-map-width','1296');
 }finally{await context.close()}
});
test('recap audio retries blocked playback and pauses for export and close',async({page})=>{
 await page.addInitScript(()=>{
  const w=window as Window & {soundEvents?:string[]};w.soundEvents=[];
  const original=HTMLMediaElement.prototype.play;let first=true;
  HTMLMediaElement.prototype.play=function(){if(!(this instanceof HTMLAudioElement))return original.call(this);w.soundEvents!.push('play');if(first){first=false;return Promise.reject(new DOMException('Gesture required','NotAllowedError'))}return original.call(this)};
  const pause=HTMLMediaElement.prototype.pause;
  HTMLMediaElement.prototype.pause=function(){if(this instanceof HTMLAudioElement)w.soundEvents!.push('pause');return pause.call(this)};
 });
 await setup(page,true,true);await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'}),speaker=dialog.locator('.recap-sound-toggle');
 await expect(speaker).toHaveAttribute('data-audio-state','blocked');await expect(speaker).toHaveAttribute('aria-pressed','false');
 await speaker.click();await expect(speaker).toHaveAttribute('data-audio-state','playing');
 await dialog.getByRole('button',{name:'Export',exact:true}).click();await expect(speaker).toHaveAttribute('data-audio-state','idle');
 await dialog.getByRole('button',{name:'Close export'}).click();await expect(speaker).toHaveAttribute('data-audio-state','playing');
 await speaker.click();await expect(speaker).toHaveAttribute('data-audio-state','idle');await speaker.click();await expect(speaker).toHaveAttribute('data-audio-state','playing');
 await dialog.getByRole('button',{name:'Close',exact:true}).click();await expect(dialog).toHaveCount(0);
 expect(await page.evaluate(()=>(window as Window & {soundEvents:string[]}).soundEvents.at(-1))).toBe('pause');
});

for(const mobile of [false,true])test(`finished globe supports exploration and reset (${mobile?'mobile':'desktop'})`,async({page})=>{
 test.setTimeout(90000);
 await page.setViewportSize(mobile?{width:390,height:844}:{width:1100,height:900});
 await page.emulateMedia({reducedMotion:'reduce'});
 await setup(page,true);
 await page.getByRole('button',{name:'Play Annual Recap'}).click();
 const dialog=page.getByRole('dialog',{name:'Annual flight recap'}),canvas=dialog.locator('canvas');
 await expect(canvas).toHaveAttribute('data-map-renderer','3d',{timeout:30000});
 const scenes:{id:string;duration:number}[]=JSON.parse((await canvas.getAttribute('data-recap-timeline'))!);
 const index=scenes.findIndex(s=>s.id==='map');
 await dialog.locator(`[data-card-target="${index}"]`).click();
 await expect(canvas).toHaveAttribute('data-globe-ready','true',{timeout:30000});
 const surface=dialog.locator('.recap-globe-surface');
 await expect(surface).toBeVisible();
 await page.waitForTimeout(400);
 const snapshot=()=>canvas.evaluate((el:HTMLCanvasElement)=>el.toDataURL());
 const original=await snapshot(),bounds=(await surface.boundingBox())!;
 if(mobile){
  // Two touch pointers drive the same handler as a native pinch.
  await surface.evaluate(el=>{
   const send=(type:string,id:number,x:number,y:number)=>el.dispatchEvent(new PointerEvent(type,{pointerId:id,pointerType:'touch',clientX:x,clientY:y,bubbles:true,cancelable:true}));
   send('pointerdown',1,120,400);send('pointerdown',2,220,400);send('pointermove',1,80,400);send('pointermove',2,260,400);send('pointerup',1,80,400);send('pointerup',2,260,400);
  });
 }else{
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height*.45);await page.mouse.down();await page.mouse.move(bounds.x+bounds.width*.8,bounds.y+bounds.height*.45,{steps:8});await page.mouse.up();
 }
 await expect.poll(snapshot).not.toBe(original);
 await expect(canvas).toHaveAttribute('data-card-id','map');
 const moved=await snapshot();
 await dialog.getByRole('button',{name:'Zoom in globe'}).click();
 await expect.poll(snapshot).not.toBe(moved);
 await dialog.getByRole('button',{name:'Reset view'}).click();
 await expect.poll(snapshot).toBe(original);
 await dialog.getByRole('button',{name:'Next scene'}).click();
 await expect(canvas).not.toHaveAttribute('data-card-id','map');
 await expect(surface).toHaveCount(0);
});
