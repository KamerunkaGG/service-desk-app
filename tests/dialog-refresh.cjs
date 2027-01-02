const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {chromium,webkit}=require("playwright-core");
const origin="http://localhost:48117/", root=path.dirname(__dirname);
function fixture(){
 window.smenaCloud=(_url,_key,onChange)=>{
   let role="console",rev=1,base=0;
   const data={version:1,objects:[],tasks:[],events:[]};
   const date=i=>new Date(Date.UTC(2026,1,1,0,i)).toISOString();
   function add(i){
     const id="obj"+i,panel="P"+(1000-i),address="Улица "+(1000-i);
     data.objects.unshift({id,address,panel,contacts:[],aliases:[]});
     for(const kind of ["work","done","service","history"]){
       const task={id:kind+i,objectId:kind==="history"?"obj0":id,createdAt:date(i),status:kind==="work"?"work":"done",
         panelSnapshot:panel,addressSnapshot:address,urgent:false,fault:"Сбой "+i,contactsSnapshot:[]};
       if(kind==="work"&&i===5)task.extension={status:"pending",hours:2};
       if(task.status==="done"){task.completedAt=date(i);task.result="Готово"}
       if(kind==="service")task.serviceNeed="Работа "+i;
       data.tasks.unshift(task);
     }
     data.events.unshift({id:"e"+i,objectId:"obj0",at:date(i),text:"Событие "+i});
   }
   for(let i=0;i<42;i++)add(i);
   const view=()=>({profile:{role},next:{rev},data:structuredClone(data)});
   window.change=async remove=>{
     if(remove)data.tasks=data.tasks.filter(t=>t.id!==remove);
     else add(42+rev);
     rev++;
     await onChange();
     window.tick();
   };
   return {userId:"local",login:async()=>({view:view(),pending:null}),accept:v=>base=v.next.rev,
     changeRole:async r=>{role=r;return view()},resolve:async()=>null,snapshot:async()=>base===rev?null:view(),
     commit:async()=>{throw Error("Read-only test")}};
 };
}
async function check(browser,width,role){
 const mobile=width<600;
 const p=await browser.newPage({viewport:{width,height:mobile?700:800},serviceWorkers:"block",reducedMotion:"reduce",hasTouch:mobile,isMobile:mobile});
 p.setDefaultTimeout(3500);
 const errors=[];p.on("pageerror",e=>errors.push(e.message));
 await p.route("**/*",route=>{
   const url=route.request().url();
   if(!url.startsWith(origin))return route.abort();
   const file=new URL(url).pathname.slice(1)||"index.html";
   if(file==="cloud.js")return route.fulfill({contentType:"text/javascript",body:"("+fixture.toString()+")()"});
   const f=path.resolve(root,file);
   return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.abort();
 });
 await p.addInitScript(theme=>{
   localStorage["smena.theme.v1"]=theme;
   const interval=window.setInterval;
   window.setInterval=(fn,ms,...a)=>ms===30000?(window.tick=fn,0):interval(fn,ms,...a);
 },role==="tech"?"dark":"light");
 const click=s=>p.locator(s).first().click();
 const nav=n=>click('[data-page="'+n+'"]');
 const change=()=>p.evaluate(()=>window.change());
 const close=()=>click("#close");
 async function dialog(label,selector="#modal"){
   await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
   const box=await p.locator(selector).evaluate(el=>{
     const r=el.getBoundingClientRect(),v=visualViewport;
     return [r.left,r.top,v.width-r.right,v.height-r.bottom,parseFloat(getComputedStyle(el).borderRadius),el.scrollWidth-el.clientWidth];
   });
   const [l,t,r,b,radius,overflow]=box;
   assert(Math.min(l,t)>5 && Math.abs(l-r)<2 && Math.abs(t-b)<2 && radius>10 && overflow<2,label+" "+box);
   if(process.env.SHOTS && browser.browserType()===webkit && width===390 && ["finish","task","new"].includes(label))
     console.log("SHOT"+(await p.screenshot({type:"jpeg",quality:65})).toString("base64"));
 }
 async function stable(selector,n=14){
   const el=p.locator(selector).nth(n);
   await el.evaluate(e=>{e.scrollIntoView({block:"start"});scrollBy(0,-90);window.mark=e});
   const pos=()=>p.evaluate(()=>window.mark.getBoundingClientRect().top);
   const y=await pos();
   for(let i=0;i<2;i++){
     await change();
     assert(Math.abs(await pos()-y)<2,selector+" "+[y,await pos()]);
     assert(await p.evaluate(()=>window.mark.isConnected));
   }
 }
 try{
 await p.goto(origin);await click('[data-gate-role="'+role+'"]');
 await click('[data-task-filter="work"]');
 await p.fill("#search","Улица");
 await stable(".task-row");
 assert.equal(await p.inputValue("#search"),"Улица");
 assert.equal(await p.getAttribute('[data-task-filter="work"]',"aria-pressed"),"true");
 const first=await p.evaluate(()=>window.mark.dataset.id);
 await p.evaluate(id=>window.change(id),first);
 assert(await p.evaluate(()=>window.scrollY>200&&!window.mark.isConnected));
 await click(".task-row");await dialog("task");
 await p.focus("#close");
 assert.equal(await p.locator("#close").evaluate(el=>getComputedStyle(el).boxShadow),"none");
 await click(role==="console"?'[data-act="trash-task"]':'[data-act="extend"]');
 await dialog("secondary");await close();
 if(role==="console"){
   await click('[data-id="work5"]');await click('[data-act="review"]');await dialog("review");await close();
 }
 await click(".task-row");
 await click('[data-act="finish"]');await dialog("finish");
 await click('[name="service"]');
 assert.equal(await p.locator("#finishform .btn").innerText(),"Завершить и в ТО");
 await p.fill("#service-need","Не отправлять");
 await change();await change();
 assert.equal(await p.inputValue("#service-need"),"Не отправлять");
 assert.equal(await p.evaluate(()=>document.activeElement.id),"service-need");
 await p.setViewportSize({width,height:350});await dialog("short");
 assert(await p.locator("#service-need").evaluate(el=>{
   const r=el.getBoundingClientRect(),box=el.closest("dialog").getBoundingClientRect();
   return r.top>=box.top && r.bottom<=box.bottom;
 }));
 await p.setViewportSize({width,height:700});await close();
 if(role==="console"){await click('[data-act=new-task]');await dialog("new");await close()}
 await nav("archive");await p.selectOption("[data-archive-sort]","panel");await stable(".task-row");
 assert.equal(await p.inputValue("[data-archive-sort]"),"panel");
 await nav("service");await stable(".service-item");
 await nav("directory");await p.selectOption("[data-directory-sort]","address");await stable(".directory-row");
 assert.equal(await p.inputValue("[data-directory-sort]"),"address");
 if(role==="console"){
   await click('[data-act="new-object"]');await dialog("object");await close();
   await click('[data-act="import-screenshot"]');await dialog("import");await close();
 }
 await p.fill("#search","P1000");await click(".directory-row");
 await click("details.fold summary");await stable(".timeline-item");
 assert(await p.locator("#view details.fold").evaluate(el=>el.open));
 await stable(".history-task");
 await nav("settings");await stable(".setting-row",2);
 if(role==="console"){
   for(const action of ["open-trash","reset-all"]){
     await click('[data-act="'+action+'"]');await dialog(action);await close();
   }
   for(const mode of ["import","merge"]){
     await click('[data-act="backup"]');
     const picker=p.waitForEvent("filechooser");
     await click("#backup-"+mode);
     const settings=Object.fromEntries(["smena.role","smena.theme.v1","smena.uiScale.v1","smena.sidebar.v1"].map(k=>[k,null]));
     const backup={format:"smena.local-backup",version:1,data:{version:1,objects:[],tasks:[],events:[]},settings};
     await (await picker).setFiles({name:"local.json",mimeType:"application/json",buffer:Buffer.from(JSON.stringify(backup))});
     await p.waitForSelector(mode==="merge"?"#merge-confirm":"#backup-confirm");
     await dialog(mode);await close();
   }
 }
 await click('[data-act="backup"]');await dialog("backup");
 await click("#backup-export");await dialog("key","#key-dialog");
 await p.keyboard.press("Escape");await close();
 await click('[data-scale="up"]');await click('[data-act="backup"]');await dialog("scaled");
 assert.deepEqual(errors,[]);console.log("PASS",browser.browserType().name(),width,role);
 }catch(e){console.error(errors,await p.locator("body").innerText().then(s=>s.slice(-240)));throw e}finally{await p.close()}
}
module.exports={fixture};
if(require.main===module)(async()=>{
 for(const engine of [chromium,webkit]){
   if(engine===webkit&&!fs.existsSync(engine.executablePath())){console.log("WebKit unavailable");continue}
   const browser=await engine.launch(engine===chromium?{channel:"msedge"}:{});
   try{for(const width of [390,320,1280])for(const role of ["console","tech"])await check(browser,width,role)}
   finally{await browser.close()}
 }
})()