const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),http=require('node:http'),{execFileSync}=require('node:child_process'),{chromium,webkit}=require('playwright-core');
const root=path.dirname(__dirname),app=fs.readFileSync(path.join(root,'app.js'),'utf8').replace(/\r\n/g,'\n'),index=fs.readFileSync(path.join(root,'index.html'),'utf8'),css=fs.readFileSync(path.join(root,'app.css'),'utf8');
const modal=index.slice(index.indexOf('<dialog id="modal"'),index.indexOf('</dialog>',index.indexOf('<dialog id="modal"'))+9);
const extract=(a,b)=>app.slice(app.indexOf(a), app.indexOf(b,app.indexOf(a)+a.length));
const harness=`const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let role='console',db={objects:[],tasks:[],events:[]};function close(){$('#modal').close()}function normalizedContacts(o){return o.contacts||[]}
${extract('function modal(', 'function close()')}
${extract('function noteField(', 'function faultFields(')}
${extract('function screenshotPhoneKey(', 'function screenshotImportDialog(')}
${extract('function screenshotImportDialog(){', '\n}\n')+'\n}'}
window.openFixture=screenshotImportDialog;`;
const before=process.env.TEST_BASELINE==='1'?execFileSync('git',['show','15ee0ad:app.css'],{cwd:root,encoding:'utf8'}):null;
const server=http.createServer((req,res)=>{
 const u=new URL(req.url,'http://127.0.0.1');
 if(u.pathname==='/'){res.setHeader('content-type','text/html; charset=utf-8');return res.end('<!doctype html><html lang="ru" data-theme="light"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/fixture.css"><body><main>Безопасная тестовая страница</main>'+modal+'<script src="/fixture.js"></script></body></html>')}
 if(u.pathname==='/fixture.js'){res.setHeader('content-type','text/javascript; charset=utf-8');return res.end(harness)}
 if(u.pathname==='/fixture.css'){res.setHeader('content-type','text/css; charset=utf-8');return res.end(before||css)}
 if(!/^\/(assets\/(ocr|fonts)\/)/.test(u.pathname)){res.statusCode=404;return res.end()}
 const file=path.resolve(root,'.'+u.pathname);if(!file.startsWith(path.resolve(root,'assets')+path.sep)||!fs.existsSync(file)){res.statusCode=404;return res.end()}
 res.setHeader('content-type',file.endsWith('.js')?'text/javascript':file.endsWith('.ttf')?'font/ttf':'application/octet-stream');fs.createReadStream(file).pipe(res);
});
async function jpeg(page,width,height){
 const str=await page.evaluate(([w,h])=>{let c=document.createElement('canvas');c.width=w;c.height=h;let x=c.getContext('2d');x.fillStyle='white';x.fillRect(0,0,w,h);x.fillStyle='#eee';x.fillRect(0,0,w,54);x.fillStyle='black';x.font='bold 30px Arial';['ТЕСТОВАЯ КАРТОЧКА','Объект TEST123','Адрес Тестовая улица, 99','Название Учебный пример','Примечание Проверка импорта'].forEach((t,i)=>x.fillText(t,26,38+i*58));return c.toDataURL('image/jpeg',.9).split(',')[1]},[width,height]);
 return Buffer.from(str,'base64');
}
async function inspect(page,expectFailure=false){
 const r=await page.evaluate(()=>{let p=document.querySelector('#screenshot-image-preview'),i=p.querySelector('img'),t=p.querySelector('p'),b=document.querySelector('#screenshot-ocr-run'),m=document.querySelector('#body');let z=e=>e.getBoundingClientRect();return {image:z(i).toJSON(),preview:z(p).toJSON(),caption:z(t).toJSON(),button:z(b).toJSON(),body:z(m).toJSON(),scroll:m.scrollWidth,width:m.clientWidth,innerHeight:innerHeight,natural:[i.naturalWidth,i.naturalHeight],fit:getComputedStyle(i).objectFit}});
 const valid=r.image.width<=r.preview.width+1&&r.image.bottom<=r.preview.bottom+1&&r.caption.bottom<=r.preview.bottom+1&&r.button.top>=r.preview.bottom-1&&r.scroll<=r.width+1&&r.image.height<=Math.min(230,r.innerHeight*.32)+1&&r.fit==='contain';
 if(expectFailure){assert(!valid,'expected original broken preview');return}
 assert(valid,JSON.stringify(r));
}
(async()=>{await new Promise(r=>server.listen(0,'127.0.0.1',r));const url='http://127.0.0.1:'+server.address().port;try{
 const cases=[[chromium,{channel:'msedge'},[390,844]],[chromium,{channel:'msedge'},[1280,800]],[chromium,{channel:'msedge'},[320,570]],[chromium,{channel:'msedge'},[844,390]]];
 if(!before&&fs.existsSync(webkit.executablePath()))cases.push([webkit,{},[390,844]]);
 for(const [engine,opts,[w,h]] of cases){
  const browser=await engine.launch(opts);try{
   const page=await browser.newPage({viewport:{width:w,height:h},reducedMotion:'reduce'});await page.route('**/*',r=>r.request().url().startsWith(url)||r.request().url().startsWith('blob:')?r.continue():r.abort());
   await page.goto(url);await page.evaluate(()=>openFixture());
   for(const [iw,ih] of [[1280,780],[1280,709],[1000,2200]]){
    const buffer=await jpeg(page,iw,ih);
    await page.locator('#screenshot-image').setInputFiles({name:'test-'+('a'.repeat(100))+'.jpg',mimeType:'image/jpeg',buffer});
    await page.waitForFunction(()=>document.querySelector('#screenshot-image-preview img').naturalWidth>0);
    await inspect(page,Boolean(before));
    if(before){console.log('Original overlap reproduced');return}
   }
   await page.locator('#screenshot-image').setInputFiles({name:'wrong.txt',mimeType:'text/plain',buffer:Buffer.from('test')});
   assert(await page.locator('#screenshot-image-preview').isHidden());assert(await page.locator('#screenshot-ocr-run').isDisabled());
   await page.locator('#screenshot-image').setInputFiles({name:'fixture.jpg',mimeType:'image/jpeg',buffer:await jpeg(page,1280,780)});
   await page.waitForFunction(()=>document.querySelector('#screenshot-image-preview img').naturalWidth>0);
   // Actual local OCR in Edge mobile size, mocked results for remaining responsive cases.
   if(w===390&&engine===chromium){await page.locator('#screenshot-ocr-run').click();await page.locator('#screenshot-data-stage').waitFor({timeout:90000});assert((await page.locator('#screenshot-panel').inputValue()).includes('TEST123'),'real OCR panel number');assert((await page.locator('#screenshot-address').inputValue()).length>4,'real OCR address');}
   else{await page.evaluate(()=>{window.SmenaScreenshotImport={recognize:async()=>({panel:'TEST123',address:'Тестовая улица, 99',note:'Проверка',contacts:[{name:'Тест',position:'Тест',phone:''}],text:'Тест '+('x'.repeat(500)),confidence:99})}});await page.locator('#screenshot-ocr-run').click();await page.locator('#screenshot-data-stage').waitFor();}
   await inspect(page);await page.locator('#screenshot-raw-text').locator('..').locator('summary').click();await inspect(page);await page.locator('#screenshot-review').click();await page.locator('#screenshot-merge-stage').waitFor();await inspect(page);await page.locator('#screenshot-back').click();await page.locator('#screenshot-data-stage').waitFor();await page.locator('#screenshot-cancel').click();assert(await page.locator('#modal').isHidden());
   console.log(engine.name(),w,h,'PASS');
  }finally{await browser.close()}
 }
}finally{server.close()}})().catch(e=>{console.error(e);process.exitCode=1});

