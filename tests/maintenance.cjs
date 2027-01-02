const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path");
const {chromium}=require("playwright-core");
const root=path.dirname(__dirname);
const origin="http://localhost:48116/";
function seed(){
 const objects=["a","b"].map(id=>({id,address:"Одинаковый адрес",panel:id,contacts:[{name:"Контакт",phone:"123",position:""}],aliases:[]}));
 const tasks=["a","a","b","b"].map((objectId,i)=>({objectId,id:"t"+i,fault:"Сбой "+i,status:"work",urgent:false,createdAt:new Date().toISOString(),panelSnapshot:objectId,addressSnapshot:objects[0].address,contactsSnapshot:objects[0].contacts}));
 return {version:1,objects,tasks,events:[]};
}
// Replace only the cloud boundary. Every request is fulfilled locally or aborted.
function fixture(){
 window.smenaCloud=()=>{
   let role="console",base;
   const view=()=>({profile:{role},next:{rev:Number(localStorage.rev||0)},data:JSON.parse(localStorage.fixture)});
   return {userId:"local",login:async()=>({view:view(),pending:null}),accept:v=>base=v.next.rev,
     changeRole:async r=>{role=r;return view()},resolve:async()=>null,snapshot:async()=>null,
     commit:async data=>{
       if(base!==Number(localStorage.rev||0)) throw Error("SMENA_CONFLICT");
       localStorage.rev=base+1;localStorage.fixture=JSON.stringify(data);return view();
     }};
 };
}
async function check(browser,width){
 const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:"block",reducedMotion:"reduce",hasTouch:width<600});
 await context.route("**/*",route=>{
   const url=route.request().url();
   if(!url.startsWith(origin))return route.abort();
   const file=new URL(url).pathname.slice(1)||"index.html";
   if(file==="cloud.js")return route.fulfill({contentType:"text/javascript",body:"("+fixture.toString()+")()"});
   if(file==="app.js"){
     const source=fs.readFileSync(path.join(root,file),"utf8");
     return route.fulfill({contentType:"text/javascript",body:source.replace("function makeBackup()", "window.testBackup={makeBackup,mergeBackup,validateBackup};function makeBackup()")});
   }
   const p=path.resolve(root,file);
   return p.startsWith(root+path.sep)&&fs.existsSync(p)?route.fulfill({path:p}):route.abort();
 });
 const p=await context.newPage(),errors=[];
 p.setDefaultTimeout(3000);
 p.on("pageerror",e=>errors.push(e.message));
 await p.addInitScript(data=>{if(!localStorage.fixture)localStorage.fixture=JSON.stringify(data);localStorage["smena.theme.v1"]=innerWidth<600?"dark":"light"},seed());
 const db=()=>p.evaluate(()=>JSON.parse(localStorage.fixture));
 const click=s=>p.locator(s).first().click();
 const nav=name=>click('[data-page="'+name+'"]');
 const enter=async role=>{await p.goto(origin);await click('[data-gate-role="'+role+'"]');await p.waitForSelector('[data-page="'+(role==="console"?"tasks":"board")+'"]')};
 const finish=async(id,need,tech=false)=>{
   await click('#view [data-id="'+id+'"][data-act="details"]');
   await click('#modal [data-act="finish"]');
   const result=p.locator("#finish-result");
   if(tech){
     assert((await result.innerText()).includes("Восстановилось"));
     await result.selectOption({label:"Восстановлено"});
   }else await result.selectOption({index:1});
   await p.fill("#finish-comment","Подробности");
   assert(!await p.isVisible("#service-need"));
   if(need){
     await click('[name="service"]');
     await click("#finishform .btn");assert(await p.isVisible("#service-need"));
     await p.fill("#service-need",need);
   }
   await click("#finishform .btn");await p.waitForSelector("#finishform",{state:"hidden"});
 };
 try{
   await enter("tech");
   assert.equal(await p.locator('[data-act="new-task"]').count(),0);
   await finish("t0","Первая\nстрока <1>",true);
   await finish("t1","Вторая",true);
   await enter("console");
   await finish("t2","Третья");
   await finish("t3",null);
   await nav("archive");assert.equal(await p.locator(".task-row").count(),1);
   await nav("service");
   assert.equal(await p.locator(".service-group").count(),2);
   assert.equal(await p.locator(".service-item").count(),3);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await p.locator('[data-act="service-create"][data-id="t0"]').evaluate(b=>{b.click();b.click()});
   let data=await db();assert.equal(data.tasks.length,5);
   const one=data.tasks[0];assert.equal(one.fault,"Первая\nстрока <1>");
   assert.equal(one.contactsSnapshot[0].phone,"123");
   await click('[data-id="'+one.id+'"]');await click('#modal [data-act="trash-task"]');await click('#trash-confirm');
   assert.equal(await p.locator("[data-act=service-create]").count(),3);
   await nav("settings");await click('[data-act="open-trash"]');await click('[data-act="trash-restore"]');await click('#close');
   await p.evaluate(()=>{
     const data=JSON.parse(localStorage.fixture);
     const o=data.objects[0];o.aliases=[{number:o.panel}];o.panel="A2";o.address="Новый адрес";o.contacts[0].phone="456";
     localStorage.fixture=JSON.stringify(data);
   });
   await enter("tech");await nav("service");
   await click('[data-act="service-create"][data-id="t1"]');
   const two=(await db()).tasks[0];assert.equal(two.serviceFor,"t1");
   assert.equal(two.panelSnapshot,"A2");assert.equal(two.addressSnapshot,"Новый адрес");assert.equal(two.contactsSnapshot[0].phone,"456");
   await click('[data-id="'+two.id+'"]');await click('[data-act="take"]');
   await finish(two.id,null,true);
   assert.equal(await p.locator(".service-item").count(),2);
   await enter("console");await nav("service");await finish(one.id,null);
   assert.equal(await p.locator(".service-item").count(),1);
   await nav("archive");assert.equal(await p.locator(".task-row").count(),5);
   await p.fill("#search","Первая");assert.equal(await p.locator(".task-row").count(),2);
   await p.fill("#search","");
   await nav("service");await click("[data-act=service-create]");
   await finish((await db()).tasks[0].id,"Следующая");
   await enter("tech");await nav("service");
   assert.equal(await p.locator(".service-item strong").innerText(),"Следующая");
   const result=await p.evaluate(()=>{
     const {makeBackup,mergeBackup,validateBackup}=window.testBackup;
     const copy=JSON.parse(JSON.stringify(makeBackup()));
     const merged=mergeBackup(copy);
     const job=copy.data.tasks.find(t=>t.serviceFor);
     copy.data.tasks.push({...job,id:"duplicate"});
     try{validateBackup(copy);return false}catch{}
     return merged.count.tasks===0 && merged.data.tasks.some(t=>t.serviceNeed==="Следующая");
   });
   assert(result);
   assert.deepEqual(errors,[]);console.log("PASS",width);
 }catch(e){console.error(errors,await p.locator("body").innerText().then(s=>s.slice(-400)));throw e}finally{await context.close()}
}
(async()=>{const browser=await chromium.launch({channel:"msedge"});try{for(const width of [390,1280,320])await check(browser,width)}finally{await browser.close()}})();
