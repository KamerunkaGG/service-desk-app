const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {webkit,devices}=require("playwright-core");
const {fixture}=require("./dialog-refresh.cjs");
const root=path.dirname(__dirname),origin="http://localhost:48118/";

async function check(browser,width,role){
 const mobile=width<1000;
 const page=await browser.newPage({...(mobile?devices["iPhone 13"]:{}),
   viewport:{width,height:800},serviceWorkers:"block",reducedMotion:"reduce"});
 page.setDefaultTimeout(4000);
 await page.route("**/*",route=>{
   const url=route.request().url();
   if(!url.startsWith(origin))return route.abort();
   const file=new URL(url).pathname.slice(1)||"index.html";
   if(file==="cloud.js")return route.fulfill({contentType:"text/javascript",body:"("+fixture.toString()+")()"});
   const f=path.resolve(root,file);
   return f.startsWith(root+path.sep)&&fs.existsSync(f)?route.fulfill({path:f}):route.abort();
 });
 await page.addInitScript(theme=>{
   localStorage["smena.uiScale.v1"]=location.hash.slice(1);
   localStorage["smena.theme.v1"]=theme;
 },role==="tech"?"dark":"light");
 const click=s=>page.locator(s).first().click();
 const types=new Set();
 const scales=mobile?Array.from({length:16},(_,i)=>(i+5)/10):[.5,1,2];
 for(const scale of scales){
   await page.goto(origin+"?test="+scale+"#"+scale);
   await click('[data-gate-role="'+role+'"]');
   await page.waitForSelector('[data-page="'+(role==="tech"?"board":"tasks")+'"]');
   async function inspect(){
     const results=await page.evaluate(()=>{
       const fields=document.querySelectorAll("input:not([type=checkbox],[type=radio],[type=file],[type=hidden]),textarea,select,[contenteditable]");
       const zoom=Number(document.body.style.zoom),rows=[];
       for(const el of fields){
         const before=parseFloat(getComputedStyle(el).fontSize);
         if(el.getClientRects().length && !el.closest("[inert]") && !el.disabled) el.focus({preventScroll:true});
         const after=parseFloat(getComputedStyle(el).fontSize);
         rows.push([el.getAttribute("type")||el.type||el.tagName,el.id||el.name,before,after]);
       }
       return {zoom,rows,viewport:document.querySelector("meta[name=viewport]").content};
     });
     assert.equal(results.zoom,scale);
     assert(!/user-scalable|maximum-scale/.test(results.viewport));
     for(const [type,id,before,after] of results.rows){
       types.add(type);
       if(mobile)assert(Math.min(before,after)*Math.min(scale,1)>=15.999,
         JSON.stringify({width,role,scale,type,id,before,after}));
       else if(id==="search")assert.equal(before,13);
     }
   }
   await inspect();

   if(role==="console"){
     await click('[data-act=new-task]');await inspect();await click("#close");
     await click('[data-page=directory]');await click('[data-act=new-object]');await inspect();await click("#close");
     await click('[data-act=import-screenshot]');await inspect();await click("#close");
   }else{
     await click(".task-row");await click('[data-act=extend]');await inspect();await click("#close");
     await click(".task-row");await click('[data-act=finish]');await click('[name=service]');await inspect();await click("#close");
   }
   await click('[data-page=archive]');await page.selectOption("[data-archive-filter]","custom");await inspect();
 }
 for(const type of ["password","search","text","textarea","select-one","date"])assert(types.has(type),type);
 assert(types.has(role==="console"?"tel":"number"));
 console.log("PASS",width,role,scales.length,[...types].join(","));
 await page.close();
}
(async()=>{
 const browser=await webkit.launch();
 try{for(const width of [390,320,1280])await Promise.all(["console","tech"].map(role=>check(browser,width,role)))}
 finally{await browser.close()}
})();