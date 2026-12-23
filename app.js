
(()=>{"use strict";
const KEY="smena.dispatch.v1",UI_SCALE_KEY="smena.uiScale.v1",SHUNT_FAULT="Подрабатывает шлейф",faults=["НРТ","ПС в тревоге","Не могут сдать под охрану",SHUNT_FAULT,"Не работает КТС брелок"],faultSummaryDefaults=["НРТ","ПС в тревоге","Не могут сдать под охрану",SHUNT_FAULT,"КТС"],results=["Заменил датчик Astra 8","Заменил датчик КРС","Заменил считыватель ключа","Заменил комплект Astra R","Заменил датчик Astra 7","Заменил датчик Astra 621","Свой вариант"];
const MAX_CARD_COLUMNS=5,CARD_COLUMN_GAP=16,TRASH_TTL=30*24*60*60*1000,LOCAL_STORAGE_ESTIMATE=5*1024*1024; let db={version:1,objects:[],tasks:[],events:[]},secureKey=null,persistenceBusy=0,appUnlocked=false,uiScale=readScale(),role="console",page=role==="console"?"tasks":"board",picked=null,fromPage="directory",q="",toastTimer,resizeTimer,taskFilter="all",archiveFilter="all",archiveSort="recent",archiveFrom="",archiveTo="",taskCountsByObject=new Map(),objectById=new Map(),selectedTaskId=null,registryPage=0,objectHistoryPage=0,historyObjectId=null;
const $=s=>document.querySelector(s),esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),id=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2),now=()=>new Date().toISOString();
function normalizedContacts(o){let rows;if(Array.isArray(o.contacts))rows=o.contacts;else{rows=[];if(o.phone||o.contact)rows.push({phone:o.phone||"",name:o.contact||"",position:""});if(o.owner)rows.push({phone:"",name:o.owner,position:"Хозяйственное лицо"})}return rows.filter(c=>c&&typeof c==="object").map(c=>({phone:String(c.phone||""),name:String(c.name||c.contact||""),position:String(c.position||"")})).filter(c=>c.phone||c.name||c.position).sort((a,b)=>Number(b.position.trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо")-Number(a.position.trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо"))}
function load(raw){if(arguments.length===0)return JSON.parse(JSON.stringify(db));if(raw===null||raw===undefined)return{version:1,objects:[],tasks:[],events:[]};let x=typeof raw==="string"?JSON.parse(raw):JSON.parse(JSON.stringify(raw));if(!x||x.version!==1)throw new Error("Формат локальной базы не поддерживается.");x.objects=x.objects||[];x.tasks=x.tasks||[];x.events=x.events||[];x.objects.forEach(o=>{o.contacts=normalizedContacts(o);o.aliases=o.aliases||[]});const objectIndex=new Map(x.objects.map(o=>[o.id,o]));x.tasks.forEach(t=>{if(!Array.isArray(t.contactsSnapshot)){let o=objectIndex.get(t.objectId);t.contactsSnapshot=o?normalizedContacts(o):((t.phoneSnapshot||"")?[{phone:t.phoneSnapshot,name:"",position:""}]:[])}});return x}

document.addEventListener("click",e=>{if(persistenceBusy){e.preventDefault();e.stopImmediatePropagation()}},true);
document.addEventListener("keydown",e=>{if(persistenceBusy&&e.key!=="Tab"){e.preventDefault();e.stopImmediatePropagation()}},true);
function readScale(){let n=Number(localStorage.getItem(UI_SCALE_KEY));return Number.isFinite(n)&&n>0?Math.round(Math.min(2,Math.max(.5,n))*10)/10:1}
function applyScale(){let root=document.documentElement,body=document.body;root.style.zoom="";root.style.width="";body.style.zoom=String(uiScale);body.style.width="";body.style.setProperty("--sidebar-viewport-height",`${100/uiScale}dvh`);root.dataset.uiScaleReduced=uiScale<1?"true":"false"}
function changeScale(direction){uiScale=direction==="reset"?1:Math.max(.5,Math.min(2,uiScale+(direction==="up"?0.1:-0.1)));uiScale=Math.round(uiScale*10)/10;localStorage.setItem(UI_SCALE_KEY,String(uiScale));applyScale();render()}
function fmt(d){if(!d)return "";let date=new Date(d);return Number.isFinite(date.getTime())?new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short"}).format(date):"Дата не указана"}
function hrs(h){return h+" "+(h%10===1&&h%100!==11?"час":h%10>=2&&h%10<=4&&!(h%100>=12&&h%100<=14)?"часа":"часов")}
function remaining(t){if(!t.dueAt)return"Без срока";let d=new Date(t.dueAt)-Date.now();if(d<=0){d=-d;let h=Math.floor(d/36e5),m=Math.floor(d%36e5/6e4);return"Просрочена · "+(h?hrs(h):"")+(!h||m?" "+m+" мин":"")}let h=Math.floor(d/36e5),m=Math.floor(d%36e5/6e4);return"Осталось · "+(h?hrs(h):"")+(!h||m?" "+m+" мин":"")}
function late(t){return t.status!=="done"&&t.dueAt&&Date.now()>new Date(t.dueAt)}
function obj(t){return objectById.get(t.objectId)}
function rebuildTaskCountsByObject(){objectById=new Map(db.objects.map(o=>[o.id,o]));let counts=new Map();for(let t of db.tasks)if(!t.deletedAt)counts.set(t.objectId,(counts.get(t.objectId)||0)+1);taskCountsByObject=counts}
function taskCountForObject(objectId){return taskCountsByObject.get(objectId)||0}
function taskCountLabel(count){let ones=count%10,hundreds=count%100;return count+" "+(ones===1&&hundreds!==11?"задача":ones>=2&&ones<=4&&!(hundreds>=12&&hundreds<=14)?"задачи":"задач")}
function numberIs(o,n){return o.panel===n||(o.aliases||[]).some(a=>a.number===n)}
function findNumber(n){return db.objects.find(o=>numberIs(o,n))}
function event(oid,text,tid){db.events.unshift({id:id(),objectId:oid,text,taskId:tid||null,at:now()})}function contactText(c){return [c.name,c.position,c.phone].filter(Boolean).join(" · ")||"Контакт без данных"}function recordContactChanges(oid,before,after){let oldRows=normalizedContacts({contacts:before}),newRows=normalizedContacts({contacts:after}),oldSet=new Set(oldRows.map(c=>JSON.stringify(c))),newSet=new Set(newRows.map(c=>JSON.stringify(c)));for(const c of oldRows)if(!newSet.has(JSON.stringify(c)))event(oid,"Контакт удалён: "+contactText(c));for(const c of newRows)if(!oldSet.has(JSON.stringify(c)))event(oid,"Контакт добавлен: "+contactText(c))}
function taskPanelState(t,o){
 const current=String(o&&o.panel||t.panelSnapshot||"").trim(),created=Date.parse(t.createdAt),existing=Array.isArray(t.panelHistory)?t.panelHistory.map(x=>String(x||"").trim()).filter(Boolean):[];
 let history=existing,transitions=[];
 if(!history.length){const first=String(t.panelSnapshot||current).trim();history=first?[first]:[]}
 const aliases=(o&&Array.isArray(o.aliases)?o.aliases:[]).map((a,index)=>({number:String(a.number||"").trim(),at:Date.parse(a.to||a.from),index})).filter(a=>a.number).sort((a,b)=>(a.at-b.at)||(b.index-a.index));
 if(Number.isFinite(created))for(let i=0;i<aliases.length;i++){
  const change=aliases[i],next=aliases[i+1]?.number||current;
  if(change.at>created&&next&&history[history.length-1]===change.number&&history[history.length-1]!==next){history.push(next);transitions.push({from:change.number,to:next,at:Number.isFinite(change.at)?new Date(change.at).toISOString():now()})}
 }
 if(!history.length&&current)history=[current];
 if(current&&history[history.length-1]!==current){const from=history[history.length-1]||String(t.panelSnapshot||"").trim();history.push(current);if(from&&from!==current)transitions.push({from,to:current,at:now()})}
 return{history,transitions}
}
function recordPanelTransitions(t,transitions,events=db.events){if(events)for(const transition of transitions)events.unshift({id:id(),objectId:t.objectId,text:"Пультовый номер изменён: "+transition.from+" → "+transition.to,taskId:t.id,at:transition.at||now()})}
function syncTaskToObject(t,o,events=db.events){
 if(!o)return[];
 const state=taskPanelState(t,o);t.panelHistory=state.history;t.panelSnapshot=String(o.panel||t.panelSnapshot||"");t.addressSnapshot=String(o.address||t.addressSnapshot||"");t.contactsSnapshot=normalizedContacts(o).map(c=>({...c}));
 recordPanelTransitions(t,state.transitions,events);
 return state.transitions
}
function syncObjectTasks(o){for(const t of db.tasks)if(t.objectId===o.id)syncTaskToObject(t,o)}
function syncAllTasksToObjects(data=db){const objects=new Map(data.objects.map(o=>[o.id,o]));for(const t of data.tasks){const o=objects.get(t.objectId);if(o)syncTaskToObject(t,o,data.events)}}
function notify(s){let x=$("#toast");x.textContent=s;x.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.classList.remove("show"),2700)}
function icon(name){let paths={tasks:'<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M8 8h8M8 12h8M8 16h5"/>',board:'<rect x="3.5" y="4" width="17" height="16" rx="1"/><path d="M9 4v16M15 4v16"/>',archive:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',directory:'<path d="M4 20V5h16v15M8 9h2M14 9h2M8 13h2M14 13h2M10 20v-3h4v3"/>',settings:'<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',search:'<circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4 4"/>',phone:'<path d="M7 3.8 4.7 5c-.9.5-.9 1.8-.6 2.8 1.5 5.2 5.6 9.3 10.8 10.8 1 .3 2.3.3 2.8-.6l1.2-2.3-4-2.1-1.6 1.8a13 13 0 0 1-4.8-4.8l1.8-1.6-2.1-4z"/>',plus:'<path d="M12 5v14M5 12h14"/>',list:'<path d="M6 4h9l3 3v13H6zM15 4v4h4M9 12h6M9 16h6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',brand:'<path d="M4 7h16M4 12h11M4 17h16"/>',back:'<path d="m14 5-7 7 7 7M7 12h13"/>'};return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||'')+'</svg>'}
function nav(){let items=role==="console"?[["tasks","tasks","Задачи"],["archive","archive","Архив"],["directory","directory","Справочник"],["settings","settings","Настройки"]]:[["board","board","Задачи"],["archive","archive","Архив"],["directory","directory","Справочник"],["settings","settings","Настройки"]],active=page==="object"?"directory":page,pending=db.tasks.filter(t=>!t.deletedAt&&t.status!=="done"&&t.extension&&t.extension.status==="pending").length;$("#nav").innerHTML=items.map(x=>'<button class="nav '+(active===x[0]?"active":"")+'" '+(active===x[0]?'aria-current="page" ':'')+'data-page="'+x[0]+'">'+icon(x[1])+'<span class="navlabel">'+x[2]+'</span>'+(x[0]==="tasks"&&pending?'<span class="count pending">'+pending+"</span>":"")+"</button>").join("")}function matches(t){if(!q)return true;let o=obj(t),xs=[t.panelSnapshot,t.addressSnapshot,t.fault,t.result,t.comment,...(t.contactsSnapshot||[]).flatMap(c=>[c.phone,c.name,c.position]),o&&o.panel,o&&o.address,...(o&&o.aliases||[]).map(a=>a.number),...(o?normalizedContacts(o).flatMap(c=>[c.phone,c.name,c.position]):[])];return xs.some(x=>directoryContains(x,q))}
function currentNavigation(){return {smenaNavigation:true,page,picked,fromPage,q,taskFilter,archiveFilter,archiveFrom,archiveTo,scrollY:window.scrollY}}
function saveNavigation(){try{history.replaceState(currentNavigation(),"")}catch{}}
function pushNavigation(){try{history.pushState(currentNavigation(),"")}catch{}}
window.addEventListener("popstate",e=>{let state=e.state;if(!appUnlocked||!state||!state.smenaNavigation)return;page=state.page==="tasks"||state.page==="board"?(role==="console"?"tasks":"board"):state.page;picked=state.picked||null;fromPage=state.fromPage||"directory";q=state.q||"";taskFilter=state.taskFilter||"all";archiveFilter=state.archiveFilter||"all";archiveFrom=state.archiveFrom||"";archiveTo=state.archiveTo||"";selectedTaskId=null;registryPage=0;$("#search").value=q;render();window.scrollTo(0,state.scrollY||0)});
function rangeFor(filter){let nowDate=new Date(),start,end;if(filter==="day"){end=new Date(nowDate);end.setSeconds(0,0);start=new Date(end.getTime()-24*36e5);return{start,end:new Date(end.getTime()+1)}}let weekStart=new Date(nowDate),days=(weekStart.getDay()+6)%7;weekStart.setDate(weekStart.getDate()-days);weekStart.setHours(0,0,0,0);if(filter==="week"){start=weekStart;end=new Date(weekStart);end.setDate(end.getDate()+7);end.setHours(0,0,0,0)}else if(filter==="prevWeek"){end=new Date(weekStart);end.setHours(0,0,0,0);start=new Date(end);start.setDate(start.getDate()-7);start.setMinutes(0)}else if(filter==="month"){start=new Date(nowDate.getFullYear(),nowDate.getMonth(),1,0,0,0,0);end=new Date(nowDate.getFullYear(),nowDate.getMonth()+1,1,0,0,0,0)}else if(filter==="prevMonth"){start=new Date(nowDate.getFullYear(),nowDate.getMonth()-1,1,0,0,0,0);end=new Date(nowDate.getFullYear(),nowDate.getMonth(),1,0,0,0,0)}return{start,end}}
function customArchiveRange(){if(!archiveFrom||!archiveTo||archiveFrom>archiveTo)return null;let start=new Date(archiveFrom+"T00:00:00"),end=new Date(archiveTo+"T00:00:00");if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime()))return null;end.setDate(end.getDate()+1);return{start,end}}
function archiveRangeMessage(){if(archiveFilter!=="custom")return"";if(!archiveFrom||!archiveTo)return"Укажите начало и конец периода.";if(archiveFrom>archiveTo)return"Начало периода позже окончания.";return""}
function visible(done){let ts=db.tasks.filter(t=>!t.deletedAt&&(t.status==="done")===done&&matches(t));if(done&&archiveFilter!=="all"){let range=archiveFilter==="custom"?customArchiveRange():rangeFor(archiveFilter);ts=range?ts.filter(t=>{let at=t.completedAt?new Date(t.completedAt):null;return at&&at>=range.start&&at<range.end}):[]}if(!done){if(taskFilter==="work")ts=ts.filter(t=>t.status==="work");else if(taskFilter==="overdue")ts=ts.filter(late);else if(taskFilter==="urgent")ts=ts.filter(t=>t.urgent)}return ts.sort((a,b)=>done?(archiveSort==="panel"?String(obj(a)?.panel||a.panelSnapshot||"").localeCompare(String(obj(b)?.panel||b.panelSnapshot||""),"ru",{numeric:true}):(archiveSort==="oldest"?1:-1)*(new Date(a.completedAt||a.createdAt)-new Date(b.completedAt||b.createdAt))):(b.urgent-a.urgent)||new Date(b.createdAt)-new Date(a.createdAt))}
function pill(s,c){return'<span class="pill '+(c||"")+'">'+esc(s)+"</span>"}
function contactRowsHtml(rows){rows=(rows||[]).slice().sort((a,b)=>Number((b.position||"").trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо")-Number((a.position||"").trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо"));return rows.map(c=>{let phone=String(c.phone||""),dial=phone.replace(/[^0-9+*#,;]/g,"");return [phone?'<a class="phone-link" href="tel:'+esc(dial)+'">'+esc(phone)+'</a>':"",esc(c.name||""),esc(c.position||"")].filter(Boolean).join(" · ")}).filter(Boolean).join("<br>")||"Контакты не указаны"}
function primaryContact(rows){rows=(rows||[]).slice().sort((a,b)=>((b.position||"").trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо")-((a.position||"").trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо"));return rows.find(c=>c.phone||c.name||c.position)}
function faultFormValue(value){value=String(value||"").trim();return value==="ОС"?"Не могут сдать под охрану":value==="ПС"?"ПС в тревоге":value}
function faultSummaryCategory(value){value=String(value||"").trim();if(value.toLocaleUpperCase("ru-RU").includes("КТС"))return"КТС";if(value==="ОС")return"Не могут сдать под охрану";if(value==="ПС")return"ПС в тревоге";if(value.toLocaleLowerCase("ru-RU").startsWith(SHUNT_FAULT.toLocaleLowerCase("ru-RU")))return SHUNT_FAULT;return value}
function knownFault(value){const normalized=faultFormValue(value);return faults.includes(normalized)||faultSummaryCategory(value)==="КТС"||faultSummaryCategory(value)===SHUNT_FAULT}
function shuntFaultDetail(value){const normalized=faultFormValue(value);if(!normalized.startsWith(SHUNT_FAULT))return"";return normalized.slice(SHUNT_FAULT.length).replace(/^\s*(?:[·:№#-]\s*)?/,"").trim()}
function card(t){
 let l=late(t),o=obj(t),a=o&&o.address||t.addressSnapshot||"Адрес не указан",panel=o&&o.panel||t.panelSnapshot,contacts=o?normalizedContacts(o):t.contactsSnapshot||[],taskCount=taskCountForObject(t.objectId),panelHistory=Array.isArray(t.panelHistory)?t.panelHistory:[t.panelSnapshot],recentPanels=panelHistory.slice(-3),panelTrail=panelHistory.length>1?'<span class="panel-history" aria-label="Последние пультовые номера">'+recentPanels.map(esc).join(" → ")+'</span>':"";
 let tags=pill(t.fault,knownFault(t.fault)?"":"custom-fault-pill")+(t.urgent&&t.status!=="done"?pill("Срочно","urgentpill"):"")+(t.status==="work"?pill("В работе","workpill"):"")+(l?pill("Просрочена","latepill"):"")+(t.status==="done"?pill("Завершена","donepill"):""),acts="";
 if(t.status==="done")acts='<button class="btn small secondary" data-act="details" data-id="'+t.id+'">Подробнее</button>'+(page==="archive"?'<button class="btn small secondary" data-act="object-history" data-id="'+t.id+'">История адреса</button>':"");
 else if(role==="tech")acts+=(t.status==="new"?'<button class="btn small" data-act="take" data-id="'+t.id+'">Взять в работу</button>':'<button class="btn small" data-act="finish" data-id="'+t.id+'">Завершить</button><button class="btn small secondary" data-act="extend" data-id="'+t.id+'">Запросить продление</button><button class="btn small text" data-act="undo-take" data-id="'+t.id+'">Отменить взятие</button>')+'<button class="btn small text" data-act="details" data-id="'+t.id+'">Подробнее</button>';
  else acts+='<button class="btn small secondary" data-act="details" data-id="'+t.id+'">Подробнее</button><button class="btn small secondary" data-act="finish" data-id="'+t.id+'">Завершить с пульта</button>';
 if(role==="console")acts+=deleteTaskButton(t,true);
 let req=role==="console"&&t.extension&&t.extension.status==="pending"?'<div class="request">Техник просит '+(t.extension.hours?"+"+hrs(t.extension.hours):"срок без срока")+'</div>':"",time='<div class="time '+(l?"late":"")+'">'+esc(t.status==="done"?"Завершена · "+fmt(t.completedAt):remaining(t))+'</div>',doneMeta=t.status==="done"?'<div class="meta"><span>Результат: '+esc(t.result||"—")+'</span><span>Закрыта: '+esc(fmt(t.completedAt))+'</span></div>':"";
  return '<article class="task '+(t.status==="work"?"work ":"")+(t.urgent&&t.status!=="done"?"urgent ":"")+(l?"overdue":"")+'"><div><div class="tasktop"><span class="panel">'+esc(panel)+'</span>'+tags+'</div>'+panelTrail+'<p class="address">'+esc(a)+'</p><div class="meta"><span>'+contactRowsHtml(contacts)+'</span><span>Создана: '+esc(fmt(t.createdAt))+'</span><span>По объекту: '+taskCountLabel(taskCount)+'</span></div>'+doneMeta+'</div><div class="taskaside">'+req+time+'<div class="actions">'+acts+'</div></div></article>'
}function heading(t,desc,btn){return '<div class="heading"><div><h1>'+t+'</h1><p>'+desc+'</p></div>'+(btn||"")+'</div>'}
function empty(title,desc,btn){return '<div class="empty"><div class="empty-mark">'+icon("list")+'</div><h3>'+title+'</h3><p>'+desc+'</p>'+(btn||"")+'</div>'}function stat(label,n,key){return '<button type="button" class="stat filter-stat '+(taskFilter===key?"selected":"")+'" data-task-filter="'+key+'" aria-pressed="'+(taskFilter===key)+'"><span class="stat-label">'+label+'</span><span class="stat-value">'+n+'</span></button>'}
function archiveFilters(){let labels=[["all","Все"],["day","За сутки"],["week","Текущая неделя"],["prevWeek","Прошлая неделя"],["month","Текущий месяц"],["prevMonth","Прошлый месяц"]];return'<div class="filterbar" role="group" aria-label="Период архива">'+labels.map(x=>'<button type="button" class="btn small secondary filter-chip '+(archiveFilter===x[0]?"selected":"")+'" data-archive-filter="'+x[0]+'" aria-pressed="'+(archiveFilter===x[0])+'">'+x[1]+'</button>').join("")+'<label class="archive-date"><span>С</span><input type="date" data-archive-date="from" aria-label="Начало периода" value="'+esc(archiveFrom)+'"></label><label class="archive-date"><span>По</span><input type="date" data-archive-date="to" aria-label="Конец периода" value="'+esc(archiveTo)+'"></label></div>'}function foot(){return ""}
function cardColumnCount(minWidth,itemCount){if(itemCount<2)return Math.max(1,itemCount);let view=$("#view"),style=getComputedStyle(view),available=view.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),effectiveMin=uiScale<1?minWidth*(.5+.5*uiScale)/uiScale:minWidth,count=Math.floor((available+CARD_COLUMN_GAP)/(effectiveMin+CARD_COLUMN_GAP));return Math.max(1,Math.min(MAX_CARD_COLUMNS,itemCount,count))}
function taskCards(ts,count=cardColumnCount(440,ts.length)){if(count<2)return ts.map(card).join("");let columns=Array.from({length:count},()=>[]);ts.forEach((t,index)=>columns[index%count].push(card(t)));return columns.map(items=>'<div class="task-column">'+items.join("")+'</div>').join("")}
function registryRow(t,done){
 let o=obj(t),panel=o&&o.panel||t.panelSnapshot||"—",address=o&&o.address||t.addressSnapshot||"Адрес не указан",request=t.extension&&t.extension.status==="pending";
 return '<button type="button" class="registry-row '+(selectedTaskId===t.id?'selected':'')+'" data-registry-task="'+esc(t.id)+'" aria-pressed="'+(selectedTaskId===t.id)+'"><span class="registry-panel">'+esc(panel)+'</span><span class="registry-main"><strong>'+esc(address)+'</strong><span>'+esc(t.fault||"Неисправность не указана")+'</span>'+(done?'<span>Результат: '+esc(t.result||"Не указан")+'</span>':'')+'</span><span class="registry-state">'+(done?esc(fmt(t.completedAt))+'<br>'+esc(t.closedBy==="console"?"Пульт":"Техник"):esc(t.status==="work"?"В работе":"Новая")+(t.urgent?' · Срочно':'')+(late(t)?' · Просрочена':'')+(request?' · Запрос продления':'')+(t.dueAt?'<br>'+esc(fmt(t.dueAt)):'') )+'</span></button>'
}
function registry(ts,done){
 const size=50,max=Math.max(0,Math.ceil(ts.length/size)-1);registryPage=Math.min(registryPage,max);let rows=ts.slice(registryPage*size,(registryPage+1)*size);
 return '<div class="registry-layout"><div class="registry-list">'+(rows.length?rows.map(t=>registryRow(t,done)).join(''):empty("Нет записей",q?"Измените поисковый запрос.":"Записи появятся здесь."))+(ts.length>size?'<div class="registry-pagination"><button type="button" class="btn small secondary" data-registry-page="prev" '+(!registryPage?'disabled':'')+'>Назад</button><span>Страница '+(registryPage+1)+' из '+(max+1)+'</span><button type="button" class="btn small secondary" data-registry-page="next" '+(registryPage===max?'disabled':'')+'>Далее</button></div>':'')+'</div><aside class="registry-detail" id="registry-detail" aria-label="Подробности задачи"><p>Выберите задачу для просмотра подробностей.</p></aside></div>'
}
function tasksPage(){
 let all=db.tasks.filter(t=>!t.deletedAt&&t.status!=="done"&&matches(t));
 let filters=[["all","Все активные",all.length],["new","Новые",all.filter(t=>t.status==="new").length],["work","В работе",all.filter(t=>t.status==="work").length],["urgent","Срочные",all.filter(t=>t.urgent).length],["overdue","Просроченные",all.filter(late).length],["extension","Продления",all.filter(t=>t.extension&&t.extension.status==="pending").length]];
 let ts=all.filter(t=>taskFilter==="all"||taskFilter==="new"&&t.status==="new"||taskFilter==="work"&&t.status==="work"||taskFilter==="urgent"&&t.urgent||taskFilter==="overdue"&&late(t)||taskFilter==="extension"&&t.extension&&t.extension.status==="pending").sort((a,b)=>Number(!!late(b))-Number(!!late(a))||Number(!!b.urgent)-Number(!!a.urgent)||new Date(b.createdAt)-new Date(a.createdAt));
 return heading("Задачи",role==="console"?"Контроль активных задач":"Доступные задачи и задачи в работе",role==="console"?'<button class="btn" data-act="new-task">Создать задачу</button>':"")+'<div class="registry-filters" role="group" aria-label="Фильтры задач">'+filters.map(x=>'<button type="button" class="btn small secondary '+(taskFilter===x[0]?'selected':'')+'" data-task-filter="'+x[0]+'" aria-pressed="'+(taskFilter===x[0])+'">'+x[1]+' <strong>'+x[2]+'</strong></button>').join('')+'</div>'+registry(ts,false)
}
function archivePage(){let ts=visible(true),message=archiveRangeMessage();return heading("Архив","Завершённые задачи")+archiveFilters()+'<label class="archive-sort">Сортировка <select data-archive-sort><option value="recent" '+(archiveSort==="recent"?'selected':'')+'>Сначала новые</option><option value="oldest" '+(archiveSort==="oldest"?'selected':'')+'>Сначала старые</option><option value="panel" '+(archiveSort==="panel"?'selected':'')+'>По номеру</option></select></label>'+(message?'<p role="status">'+esc(message)+'</p>':'')+'<div class="section"><h2>Завершённые задачи</h2><span>'+ts.length+'</span></div>'+registry(ts,true)}
// Directory registry: bounded DOM, stable sorting and format-tolerant search.
let directoryOffset=0,directoryQuery="",directorySort="panel";
function directoryNormalize(value){return String(value||"").toLocaleLowerCase("ru-RU").replace(/ё/g,"е").trim().replace(/\s+/g," ")}
function directoryContains(value,query){let text=directoryNormalize(value),needle=directoryNormalize(query);if(text.includes(needle))return true;let digits=needle.replace(/\D/g,"");if(digits.length<4||!/^\+?[\d\s()\-]+$/.test(needle))return false;let normalize=x=>{let d=x.replace(/\D/g,"");return d.length===11&&d[0]==="8"?"7"+d.slice(1):d.length===10?"7"+d:d};return normalize(text).includes(normalize(needle))}
function directoryPage(){
 if(directoryQuery!==q){directoryQuery=q;directoryOffset=0}
 let os=db.objects.filter(o=>!q||[o.panel,o.address,o.name,o.note,...(o.aliases||[]).map(a=>a.number),...normalizedContacts(o).flatMap(c=>[c.phone,c.name,c.position])].some(x=>directoryContains(x,q)));
 os.sort((a,b)=>Number(!!a.deleted)-Number(!!b.deleted)||String(directorySort==="address"?a.address||"":a.panel||"").localeCompare(String(directorySort==="address"?b.address||"":b.panel||""),"ru",{numeric:true}));
 let size=50;directoryOffset=Math.min(directoryOffset,Math.max(0,Math.floor((os.length-1)/size)*size));let rows=os.slice(directoryOffset,directoryOffset+size);
 let row=o=>'<button type="button" class="directory-row" data-object="'+esc(o.id)+'"><span class="directory-panel">'+esc(o.panel||"—")+(o.deleted?' <span class="directory-deleted">Удалён</span>':'')+'</span><span class="directory-address">'+esc(o.address||o.name||"Адрес не указан")+'</span><span class="directory-contact">'+esc((primaryContact(normalizedContacts(o))||{}).phone||"—")+'</span><span class="directory-count">'+taskCountForObject(o.id)+'</span></button>';
 return heading("Справочник","Объекты, контакты и история обслуживания.",role==="console"?'<div class="heading-actions"><button class="btn" data-act="new-object">Добавить объект</button><button class="btn secondary" data-act="import-screenshot">Импорт из скриншота</button></div>':"")+'<div class="directory-toolbar"><span>Найдено: '+os.length+'</span><label>Сортировка <select data-directory-sort aria-label="Сортировка объектов"><option value="panel" '+(directorySort==="panel"?"selected":"")+'>По номеру</option><option value="address" '+(directorySort==="address"?"selected":"")+'>По адресу</option></select></label></div>'+(rows.length?'<div class="directory-registry"><div class="directory-head" aria-hidden="true"><span>Пультовый №</span><span>Адрес</span><span>Телефон</span><span>Задач</span></div>'+rows.map(row).join("")+'</div>':empty(q?"Ничего не найдено":"Справочник пуст","Попробуйте найти объект по номеру, адресу или контакту."))+(os.length>size?'<div class="directory-pagination"><button type="button" class="btn secondary small" data-directory-page="prev" '+(!directoryOffset?"disabled":"")+'>Назад</button><span>'+(directoryOffset+1)+'–'+Math.min(directoryOffset+size,os.length)+' из '+os.length+'</span><button type="button" class="btn secondary small" data-directory-page="next" '+(directoryOffset+size>=os.length?"disabled":"")+'>Далее</button></div>':'')+foot()
}
document.addEventListener("click",e=>{let b=e.target.closest("[data-object-history-page]");if(!b)return;objectHistoryPage=Math.max(0,objectHistoryPage+(b.dataset.objectHistoryPage==="next"?1:-1));render()});
document.addEventListener("change",e=>{if(e.target.matches("[data-directory-sort]")){directorySort=e.target.value;directoryOffset=0;render()}});
document.addEventListener("click",e=>{let b=e.target.closest("[data-directory-page]");if(!b)return;directoryOffset=Math.max(0,directoryOffset+(b.dataset.directoryPage==="next"?50:-50));render()});
function eventHtml(e){let o=db.objects.find(x=>x.id===e.objectId);return '<div class="event"><div class="track"><i class="dot"></i></div><div class="eventcopy">'+esc(e.text)+'<time>'+esc(o?(o.address+" · "+fmt(e.at)):fmt(e.at))+'</time></div></div>'}
function taskEventRow(e){return '<div class="event"><div class="track"><i class="dot"></i></div><div class="eventcopy">'+esc(e.text)+'<time>'+esc(fmt(e.at))+'</time></div></div>'}
function objectTaskHtml(t){let status=t.status==="done"?"Завершена":"В работе",cls=t.status==="done"?"donepill":"workpill",o=obj(t),history=t.panelHistory||[t.panelSnapshot],panel=o&&o.panel||t.panelSnapshot;return '<article class="history-task"><div class="history-head"><div><h3>'+esc(t.fault)+(t.urgent&&t.status!=="done"?" · Срочно":"")+'</h3></div>'+((t.status==="new")?"":pill(status,cls))+'</div><div class="history-meta"><span>Пультовый № '+esc(panel)+'</span>'+(history.length>1?'<span>Номера задачи '+history.map(esc).join(" → ")+'</span>':"")+'<span>Создана '+esc(fmt(t.createdAt))+'</span>'+(t.completedAt?'<span>Завершена '+esc(fmt(t.completedAt))+'</span>':"")+'</div>'+(t.status==="done"?'<div class="history-result"><strong>Выполнено:</strong> '+esc(t.result||"Не указано")+(t.comment?'<div class="history-comment">'+esc(t.comment)+'</div>':"")+'</div>':"")+'<div class="history-action"><button class="btn small secondary" data-act="details" data-id="'+t.id+'">Подробнее о задаче</button></div></article>'}
function detail(label,value){return '<div class="detail"><div class="dlabel">'+label+'</div><div class="dvalue">'+esc(value)+'</div></div>'}function contactDetail(label,rows){return '<div class="detail"><div class="dlabel">'+label+'</div><div class="dvalue">'+(rows&&rows.length?contactRowsHtml(rows):"Не указаны")+'</div></div>'}
function objectPage(){let o=db.objects.find(x=>x.id===picked);if(!o){page="directory";return directoryPage()}if(historyObjectId!==o.id){historyObjectId=o.id;objectHistoryPage=0}let ts=db.tasks.filter(t=>t.objectId===o.id&&!t.deletedAt).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt)),changes=db.events.filter(e=>e.objectId===o.id&&!e.taskId).sort((a,b)=>new Date(a.at)-new Date(b.at)),nums=[o.panel,...(o.aliases||[]).map(a=>a.number)],done=ts.filter(t=>t.status==="done"),contacts=normalizedContacts(o),faultCounts=new Map();for(const t of ts){let f=faultSummaryCategory(t.fault);if(f)faultCounts.set(f,(faultCounts.get(f)||0)+1)}objectHistoryPage=Math.min(objectHistoryPage,Math.max(0,Math.ceil(ts.length/50)-1));return '<button class="btn secondary back-action" data-act="back">'+icon("back")+'Назад</button>'+heading("Карточка объекта",esc(o.address||"Адрес не указан"),role==="console"?'<button class="btn secondary" data-act="edit-object" data-id="'+o.id+'">Редактировать</button>':"")+(o.deleted?'<div class="notice">Запись удалена из справочника; история сохранена.</div>':"")+'<div class="summary"><div><strong>'+esc(o.panel)+'</strong><span>Текущий номер</span></div><div><strong>'+contacts.length+'</strong><span>Контактов</span></div><div><strong>'+done.length+'</strong><span>Завершённых задач</span></div></div><div class="notice">Текущий и прежние номера: '+nums.map(esc).join(" · ")+'</div>'+contactDetail("Контакты",contacts)+detail("Примечание",o.note||"Не указано")+'<div class="section"><h2>Сводка неисправностей</h2><span>По всем номерам</span></div><div class="summary">'+[...new Set([...faultSummaryDefaults,...faultCounts.keys()])].map(f=>'<div><strong>'+(faultCounts.get(f)||0)+'</strong><span class="fault-summary-label">'+esc(f)+'</span></div>').join("")+'</div><div class="section"><h2>Хронология по адресу</h2><span>'+ts.length+' задач</span></div>'+(ts.length?'<div class="history-list">'+ts.slice(objectHistoryPage*50,objectHistoryPage*50+50).map(objectTaskHtml).join("")+'</div>'+(ts.length>50?'<div class="directory-pagination"><button class="btn small secondary" data-object-history-page="prev" '+(objectHistoryPage===0?'disabled':'')+'>Назад</button><span>Страница '+(objectHistoryPage+1)+' из '+Math.ceil(ts.length/50)+'</span><button class="btn small secondary" data-object-history-page="next" '+((objectHistoryPage+1)*50>=ts.length?'disabled':'')+'>Далее</button></div>':''):empty("История пока пуста","Создание и выполнение задач появятся здесь."))+(changes.length?'<details class="fold"><summary>Изменения карточки объекта · '+changes.length+'</summary><div class="timeline">'+changes.map(eventHtml).join("")+'</div></details>':"")+foot()}// Full local backup. Only keys belonging to this application are transferred.
const BACKUP_FORMAT="smena.local-backup",BACKUP_VERSION=1;
const ANIMATION_KEY="smena.animations.v1",URGENT_TASKS_KEY="smena.urgentTasks.v1",DEADLINES_KEY="smena.deadlines.v1";const OPTIONAL_BACKUP_SETTINGS=new Set([ANIMATION_KEY,URGENT_TASKS_KEY,DEADLINES_KEY]);const BACKUP_SETTINGS=["smena.role","smena.theme.v1",UI_SCALE_KEY,"smena.sidebar.v1",ANIMATION_KEY,URGENT_TASKS_KEY,DEADLINES_KEY];
const BACKUP_LIMIT=128*1024*1024;
function backupError(message){throw new Error(message)}
function validateBackup(value){
  const record=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
  const str=x=>typeof x==="string", validId=x=>str(x)&&/^[A-Za-z0-9_-]+$/.test(x);
  const date=x=>str(x)&&Number.isFinite(Date.parse(x));
  const optionalDate=x=>x==null||x===""||date(x);
  const optionalString=x=>x==null||str(x);
  const contact=x=>record(x)&&[x.phone,x.name,x.position,x.contact].every(optionalString);
  const contacts=x=>Array.isArray(x)&&x.every(contact);
  const uniqueIds=rows=>new Set(rows.map(x=>x.id)).size===rows.length;
  if(!record(value)||value.format!==BACKUP_FORMAT||value.version!==BACKUP_VERSION)
    backupError("Неизвестный формат или версия резервной копии «Смена».");
  const data=value.data,settings=value.settings;
  if(!record(data)||data.version!==1||![data.objects,data.tasks,data.events].every(Array.isArray)||!record(settings))
    backupError("В копии отсутствуют обязательные разделы данных или настроек.");
  if(!data.objects.every(o=>record(o)&&validId(o.id)&&str(o.panel)&&str(o.address)&&
      [o.phone,o.contact,o.owner,o.note].every(optionalString)&&(o.contacts==null||contacts(o.contacts))&&(o.aliases==null||Array.isArray(o.aliases)&&o.aliases.every(a=>record(a)&&str(a.number)))&&
      (o.deleted==null||typeof o.deleted==="boolean")&&optionalDate(o.deletedAt))||!uniqueIds(data.objects))
    backupError("Повреждён справочник объектов или обнаружены повторяющиеся идентификаторы.");
  const objectIds=new Set(data.objects.map(o=>o.id));
  const extension=x=>x==null||record(x)&&["pending","approved","declined"].includes(x.status)&&
    typeof x.hours==="number"&&Number.isFinite(x.hours)&&x.hours>=0&&optionalString(x.comment)&&
    optionalDate(x.askedAt)&&optionalDate(x.decidedAt)&&(x.approvedHours==null||typeof x.approvedHours==="number"&&Number.isFinite(x.approvedHours)&&x.approvedHours>=0);
  if(!data.tasks.every(t=>record(t)&&optionalDate(t.deletedAt)&&validId(t.id)&&objectIds.has(t.objectId)&&str(t.panelSnapshot)&&str(t.addressSnapshot)&&
      str(t.fault)&&!!t.fault.trim()&&["new","work","done"].includes(t.status)&&typeof t.urgent==="boolean"&&date(t.createdAt)&&
      [t.dueAt,t.takenAt,t.completedAt].every(optionalDate)&&(t.status!=="done"||date(t.completedAt))&&
      (t.contactsSnapshot==null||contacts(t.contactsSnapshot))&&(t.panelHistory==null||Array.isArray(t.panelHistory)&&t.panelHistory.every(x=>str(x)&&!!x.trim()))&&optionalString(t.phoneSnapshot)&&extension(t.extension)&&[t.result,t.comment].every(optionalString))||!uniqueIds(data.tasks))
    backupError("Повреждены задачи, сроки, контакты или связи с объектами.");
  const taskObjects=new Map(data.tasks.map(t=>[t.id,t.objectId]));
  if(!data.events.every(e=>record(e)&&validId(e.id)&&objectIds.has(e.objectId)&&str(e.text)&&date(e.at)&&
      (e.taskId==null||taskObjects.get(e.taskId)===e.objectId))||!uniqueIds(data.events))
    backupError("Повреждена история событий или связи с задачами.");
  const allowed={"smena.role":["console","tech"],"smena.theme.v1":["light","dark"],"smena.sidebar.v1":["compact","full"],"smena.animations.v1":["on","off"],"smena.urgentTasks.v1":["on","off"],"smena.deadlines.v1":["on","off"]};
  for(const key of BACKUP_SETTINGS){
    if(!Object.prototype.hasOwnProperty.call(settings,key)&&!OPTIONAL_BACKUP_SETTINGS.has(key))backupError("В копии отсутствует часть настроек.");
    if(!Object.prototype.hasOwnProperty.call(settings,key))continue;
    const v=settings[key];
    if(v===null)continue;
    if(key===UI_SCALE_KEY){if(!str(v)||!Number.isFinite(Number(v))||Number(v)<.5||Number(v)>2)backupError("Некорректный масштаб интерфейса.");}
    else if(!allowed[key].includes(v))backupError("Некорректные настройки интерфейса.");
  }
  return value;
}
function makeBackup(){
  return validateBackup({format:BACKUP_FORMAT,version:BACKUP_VERSION,exportedAt:now(),
    data:JSON.parse(JSON.stringify(db)),settings:Object.fromEntries(BACKUP_SETTINGS.map(k=>[k,k===URGENT_TASKS_KEY||k===DEADLINES_KEY?(featureEnabled(k)?"on":"off"):k==="smena.role"?role:localStorage.getItem(k)]))});
}
async function exportBackup(){
  const sessionKey=secureKey;try{
    const value=makeBackup(),password=await backupPassword(true);if(password.length<10)throw Error("Для новой копии нужно не менее 10 символов."); const protectedValue=await SmenaSecureStore.encryptBackup(value,(await SmenaSecureStore.deriveKey(password)).key);if(!appUnlocked||secureKey!==sessionKey)return;
    const blob=new Blob(["\uFEFF"+JSON.stringify(protectedValue,null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="smena-backup-"+value.exportedAt.replace(/[:.]/g,"-")+".json";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    notify("Зашифрованная резервная копия подготовлена.");
  }catch(e){notify("Не удалось экспортировать данные: "+e.message);}
}

function backupDialog(){
  modal("Импорт и экспорт","ОБЩИЕ ДАННЫЕ",'<div class="backup-dialog"><p class="backup-copy">Резервная копия шифруется отдельным паролем копии и подходит для переноса на другое устройство.</p><div class="backup-actions"><button type="button" class="btn" id="backup-export">Экспортировать данные</button><button type="button" class="btn secondary" id="backup-import">Заменить данные из копии</button><button type="button" class="btn secondary" id="backup-merge">Объединить с текущими</button></div><input type="file" id="backup-file" accept=".json,application/json" hidden><p class="hint">Файл может содержать адреса и телефоны. Храните его в безопасном месте.</p><p id="backup-error" class="backup-error" role="alert" hidden></p></div>');
  const input=$("#backup-file"),error=$("#backup-error"),pick=$("#backup-import"),mergePick=$("#backup-merge");
  $("#backup-export").onclick=()=>exportBackup();if(role!=="console"){pick.hidden=true;mergePick.hidden=true}
  pick.onclick=()=>{input.value="";input.dataset.mode="replace";error.hidden=true;input.click();};mergePick.onclick=()=>{input.value="";input.dataset.mode="merge";error.hidden=true;input.click();};
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    error.hidden=true;pick.disabled=true;
    try{
      if(file.size>BACKUP_LIMIT)backupError("Файл слишком большой (максимум 128 МБ).");
      let parsed;try{parsed=JSON.parse((await file.text()).replace(/^\uFEFF/,""));}catch{backupError("Файл не является корректным JSON.");}
const value=await decodeCopy(parsed);
      validateBackup(value);
      if(input.isConnected&&$("#modal").open){if(input.dataset.mode==="merge")confirmMerge(value,file.name);else confirmBackup(value,file.name);}
    }catch(e){error.textContent=e.message;error.hidden=false;}
    finally{pick.disabled=false;}
  };
}
function backupCounts(data){return '<div class="summary backup-summary"><div><strong>'+data.objects.length+'</strong><span>Объекты</span></div><div><strong>'+data.tasks.filter(t=>t.status!=="done").length+'</strong><span>Активные</span></div><div><strong>'+data.tasks.filter(t=>t.status==="done").length+'</strong><span>Архив</span></div><div><strong>'+data.events.length+'</strong><span>События</span></div></div>';}
function confirmBackup(value,filename){
  modal("Восстановление данных","ПРОВЕРКА КОПИИ",'<div class="backup-dialog"><p class="backup-copy backup-filename">Файл: <strong>'+esc(filename)+'</strong></p>'+backupCounts(value.data)+'<div class="notice backup-warning">Импорт заменит текущие задачи, справочник, историю и настройки. Для сохранения текущих записей закройте окно и выберите «Объединить с текущими». Закройте другие вкладки приложения и при необходимости сначала сохраните текущую копию.</div><button type="button" class="btn secondary" id="backup-current">Сохранить текущую копию</button><p id="backup-error" class="backup-error" role="alert" hidden></p><div class="formactions"><button type="button" class="btn secondary" id="backup-cancel">Отмена</button><button type="button" class="btn" id="backup-confirm">Заменить данные</button></div></div>');
  $("#backup-current").onclick=exportBackup;
  $("#backup-cancel").onclick=backupDialog;
  $("#backup-confirm").onclick=async()=>{
    const button=$("#backup-confirm"),error=$("#backup-error");button.disabled=true;
    try{await restoreBackup(value);}catch(e){error.textContent=e.message;error.hidden=false;button.disabled=false;return;}
    // Reload applies imported role, theme, scale and sidebar consistently.
    // A one-time fragment shows confirmation after the reload without persisting another key.
    history.replaceState(null,"",location.pathname+location.search+"#backup-restored");location.reload();
  };
}

function confirmMerge(value,filename){
  let result;try{result=mergeBackup(value)}catch(e){backupDialog();let error=$("#backup-error");error.textContent=e.message;error.hidden=false;return}
  const c=result.count;
  modal("Объединить резервную копию?","ПРЕДВАРИТЕЛЬНЫЙ ПРОСМОТР",'<div class="backup-dialog"><p class="backup-copy backup-filename">Файл: <strong>'+esc(filename)+'</strong></p>'+mergeCountsHtml(c)+'<div class="notice backup-warning">Текущие записи сохранятся. Новые задачи и события добавятся. Повторяющиеся записи с одинаковым содержимым будут пропущены. Совпавшие объекты объединятся по пультовому номеру и прежним номерам. При несовместимых изменениях импорт остановится. Проверьте копию перед объединением.</div><p id="merge-error" class="backup-error" role="alert" hidden></p><div class="formactions"><button type="button" class="btn secondary" id="merge-cancel">Отмена</button><button type="button" class="btn" id="merge-confirm">Объединить данные</button></div></div>');
  $("#merge-cancel").onclick=backupDialog;
  $("#merge-confirm").onclick=async()=>{let b=$("#merge-confirm"),e=$("#merge-error");b.disabled=true;try{await applyMergedBackup(value);history.replaceState(null,"",location.pathname+location.search+"#backup-merged");location.reload();}catch(err){e.textContent=err.message;b.disabled=false}}
}function deleteTaskButton(t,small=false){return '<button type="button" class="btn '+(small?'small ':'')+'danger" data-act="trash-task" data-id="'+esc(t.id)+'">В корзину</button>'}
 function deleteTaskDialog(t){if(role!=="console")return;modal("Переместить задачу в корзину?","СРОК ХРАНЕНИЯ · 30 ДНЕЙ",'<div class="backup-dialog">'+detail("Пультовый номер",t.panelSnapshot)+detail("Адрес",t.addressSnapshot)+detail("Неисправность",t.fault)+'<div class="notice backup-warning">Задача и её история будут сохранены в корзине на 30 дней. За это время её можно восстановить. После срока данные удалятся автоматически.</div><div class="formactions"><button type="button" class="btn secondary" id="trash-cancel">Отмена</button><button type="button" class="btn danger" id="trash-confirm">Переместить в корзину</button></div></div>');$("#trash-cancel").onclick=close;$("#trash-confirm").onclick=async()=>{let sessionKey=secureKey,latest=load(),target=latest.tasks.find(x=>x.id===t.id);if(!target||target.deletedAt){db=latest;close();render();notify("Задача уже отсутствует в активном списке.");return}let deletedAt=target.deletedAt,events=latest.events.slice();target.deletedAt=now();db=latest;event(target.objectId,"Задача перемещена в корзину на 30 дней",target.id);try{await save();if(!appUnlocked||secureKey!==sessionKey)return}catch{if(!appUnlocked||secureKey!==sessionKey)return;if(deletedAt===undefined)delete target.deletedAt;else target.deletedAt=deletedAt;latest.events=events;db=latest;notify("Не удалось сохранить изменение. Проверьте соединение.");return}close();render();notify("Задача перемещена в корзину на 30 дней.")}}

function resetDialog(){
  if(role!=="console")return;
modal("Сброс на устройстве","ЛИЧНЫЕ НАСТРОЙКИ",'<p class="backup-copy">Сбросятся тема, масштаб, анимация и боковое меню. Сеанс завершится. Общая база и старое хранилище сохранятся.</p><p id="reset-error" hidden></p><div class="formactions"><button class="btn secondary" id="reset-backup">Сохранить резервную копию</button><button class="btn secondary" id="reset-cancel">Отмена</button><button class="btn danger" id="reset-confirm">Сбросить</button></div>');
  $("#reset-backup").onclick=exportBackup;
  $("#reset-cancel").onclick=close;
  $("#reset-confirm").onclick=async()=>{
    if(role!=="console"){close();return;}
    const button=$("#reset-confirm"),error=$("#reset-error");button.disabled=true;
    try{await resetLocalData();}catch(e){error.textContent=e.message;error.hidden=false;button.disabled=false;return;}
    location.reload();
  };
}
function allTrash(){return db.tasks.filter(t=>t.deletedAt).sort((a,b)=>Date.parse(b.deletedAt)-Date.parse(a.deletedAt))}
 let purgeFailed=false;
 function purgeExpiredTrash(){if(role!=="console"||$("#modal").open||persistenceBusy||purgeFailed)return 0;let expired=new Set(db.tasks.filter(t=>t.deletedAt&&Date.now()-Date.parse(t.deletedAt)>=TRASH_TTL).map(t=>t.id));if(!expired.size)return 0;let before=db,sessionKey=secureKey;db={...db,tasks:db.tasks.filter(t=>!expired.has(t.id)),events:db.events.filter(e=>!expired.has(e.taskId))};save().catch(()=>{if(appUnlocked&&secureKey===sessionKey){db=before;purgeFailed=true;render();notify("Не удалось очистить корзину. Данные сохранены.")}});return expired.size}
 function restoreTrashTask(taskId){if(role!=="console")return;let sessionKey=secureKey,latest=load(),target=latest.tasks.find(x=>x.id===taskId&&x.deletedAt);if(!target)return;let deletedAt=target.deletedAt,events=latest.events.slice();target.deletedAt=null;db=latest;event(target.objectId,"Задача восстановлена из корзины",target.id);save().then(()=>{if(!appUnlocked||secureKey!==sessionKey)return;render();trashDialog();notify("Задача восстановлена.")}).catch(()=>{if(!appUnlocked||secureKey!==sessionKey)return;target.deletedAt=deletedAt;latest.events=events;db=latest;notify("Не удалось сохранить изменение. Проверьте соединение.")})}
 function permanentDeleteTrashTask(taskId){if(role!=="console")return;let sessionKey=secureKey,latest=load(),target=latest.tasks.find(x=>x.id===taskId&&x.deletedAt);if(!target)return;if(!confirm("Удалить задачу и всю её историю навсегда? Это действие нельзя отменить."))return;db={...latest,tasks:latest.tasks.filter(x=>x.id!==taskId),events:latest.events.filter(e=>e.taskId!==taskId)};save().then(()=>{if(!appUnlocked||secureKey!==sessionKey)return;render();trashDialog();notify("Задача удалена окончательно.")}).catch(()=>{if(!appUnlocked||secureKey!==sessionKey)return;db=latest;notify("Не удалось сохранить изменение. Проверьте соединение.")})}
function trashDialog(){if(role!=="console")return;purgeExpiredTrash();let rows=allTrash(),body=rows.length?'<div class="trash-list">'+rows.map(t=>{let until=Date.parse(t.deletedAt)+TRASH_TTL,days=Math.max(0,Math.ceil((until-Date.now())/86400000));return '<article class="trash-item"><div><strong>'+esc(t.panelSnapshot)+' · '+esc(t.fault)+'</strong><p>'+esc(t.addressSnapshot)+'</p><small>Удалена '+esc(fmt(t.deletedAt))+' · окончательное удаление через '+days+' дн.</small></div><div class="trash-actions"><button class="btn small secondary" data-act="trash-restore" data-id="'+esc(t.id)+'">Восстановить</button><button class="btn small danger" data-act="trash-delete" data-id="'+esc(t.id)+'">Удалить навсегда</button></div></article>'}).join('')+'</div>':empty("Корзина пуста","Удалённые задачи будут храниться здесь 30 дней.");modal("Корзина","ХРАНЕНИЕ · 30 ДНЕЙ",'<div class="backup-dialog">'+body+'<div class="formactions"><button class="btn secondary" id="trash-close">Закрыть</button></div></div>');$("#trash-close").onclick=close}
function storagePanel(){return '<section class="scale-panel backup-panel"><div class="scale-copy"><h3>Supabase</h3><p>Объекты · '+db.objects.length+' / Задачи · '+db.tasks.length+' / События · '+db.events.length+'</p></div></section>'}

function animationsEnabled(){return localStorage.getItem(ANIMATION_KEY)!=="off"}
function featureEnabled(key){return key===URGENT_TASKS_KEY?shared.urgent:shared.deadlines}
function urgentTasksEnabled(){return featureEnabled(URGENT_TASKS_KEY)}
function deadlinesEnabled(){return featureEnabled(DEADLINES_KEY)}
async function setFeatureEnabled(key,enabled){if(role!=="console")return;try{await save("edit",{...shared,[key===URGENT_TASKS_KEY?"urgent":"deadlines"]:enabled})}catch(e){notify(e.message)}render()}
function setAnimationsEnabled(enabled){try{localStorage.setItem(ANIMATION_KEY,enabled?"on":"off")}catch{notify("Не удалось сохранить настройку анимации.");return}render()}
function objectMatchKey(o){return new Set([o.panel,...(o.aliases||[]).map(a=>a.number)].filter(Boolean).map(x=>String(x).trim().toLocaleLowerCase("ru-RU")))}
function stableMergeValue(value){if(Array.isArray(value))return value.map(stableMergeValue);if(value&&typeof value==="object"){let out={};for(const key of Object.keys(value).sort()){const item=value[key];if(item===undefined||item===null&&["deletedAt","dueAt","takenAt","completedAt","phoneSnapshot","result","comment","extension"].includes(key))continue;out[key]=stableMergeValue(item)}return out}return value}
function mergeSignature(value){return JSON.stringify(stableMergeValue(value))}
function mergeTaskForImport(source,incomingObjects,objectMap,resolvedObjects){const task=JSON.parse(JSON.stringify(source));task.objectId=objectMap.get(task.objectId)||task.objectId;if(!Array.isArray(task.contactsSnapshot)){const sourceObject=incomingObjects.find(o=>o.id===source.objectId);task.contactsSnapshot=sourceObject?normalizedContacts(sourceObject):((task.phoneSnapshot||"")?[{phone:task.phoneSnapshot,name:"",position:""}]:[])}const object=resolvedObjects.find(o=>o.id===task.objectId);const transitions=object&&source.objectId!==task.objectId?syncTaskToObject(task,object,null):[];return{task,transitions}}
function mergeBackup(value){
 validateBackup(value);const current=load(),incoming=load(value.data),objects=current.objects.map(x=>JSON.parse(JSON.stringify(x))),tasks=current.tasks.map(x=>JSON.parse(JSON.stringify(x))),events=current.events.map(x=>JSON.parse(JSON.stringify(x))),objectMap=new Map(),existingById=new Map(objects.map(o=>[o.id,o]));let mergedObjects=0,addedObjects=0,addedTasks=0,addedEvents=0,duplicates=0,conflicts=0;
 for(const source of incoming.objects){let target=existingById.get(source.id);if(!target){const keys=objectMatchKey(source);target=objects.find(o=>[...objectMatchKey(o)].some(k=>keys.has(k)))}if(!target){target=JSON.parse(JSON.stringify(source));if(existingById.has(target.id))target.id=id();objects.push(target);existingById.set(target.id,target);addedObjects++;}else{mergedObjects++;if(mergeSignature(target)===mergeSignature(source)){objectMap.set(source.id,target.id);continue}if(target.address&&source.address&&target.address!==source.address||target.note&&source.note&&target.note!==source.note)backupError("Разные адреса или примечания у объекта "+source.panel+". Сверьте карточки. Объединение остановлено.");if(target.panel&&source.panel&&target.panel!==source.panel)backupError("Различаются текущие номера "+target.panel+" и "+source.panel+". Сверьте карточки.");if(!target.address)target.address=source.address;if(!target.panel)target.panel=source.panel;if(!target.note)target.note=source.note;let aliases=[...(target.aliases||[])];for(const a of source.aliases||[])if(!aliases.some(b=>mergeSignature(a)===mergeSignature(b)))aliases.push(a);target.aliases=aliases;let priorContacts=normalizedContacts(target),contacts=[...priorContacts,...normalizedContacts(source)],seen=new Set();target.contacts=contacts.filter(c=>{let k=mergeSignature(c);if(seen.has(k))return false;seen.add(k);return true});for(const c of target.contacts)if(!priorContacts.some(x=>mergeSignature(x)===mergeSignature(c))){events.unshift({id:id(),objectId:target.id,text:"Контакт добавлен при объединении: "+contactText(c),taskId:null,at:now()});addedEvents++}}objectMap.set(source.id,target.id)}
  const taskMap=new Map(),existingTasks=new Map(tasks.map(t=>[t.id,t]));for(const source of incoming.tasks){const prepared=mergeTaskForImport(source,incoming.objects,objectMap,objects),copy=prepared.task,target=existingTasks.get(source.id);if(target){if(mergeSignature(target)===mergeSignature(copy)){taskMap.set(source.id,target.id);duplicates++;continue}backupError("Конфликт задачи "+source.id+". Перенос остановлен без создания дубля.")}else{tasks.push(copy);existingTasks.set(copy.id,copy);taskMap.set(source.id,copy.id);recordPanelTransitions(copy,prepared.transitions,events);addedEvents+=prepared.transitions.length;addedTasks++}}
 const existingEvents=new Map(events.map(e=>[e.id,e]));for(const source of incoming.events){let copy=JSON.parse(JSON.stringify(source));copy.objectId=objectMap.get(copy.objectId)||copy.objectId;if(copy.taskId)copy.taskId=taskMap.get(copy.taskId)||copy.taskId;const target=existingEvents.get(copy.id);if(target){if(mergeSignature(target)===mergeSignature(copy)){duplicates++;continue}backupError("Конфликт события "+source.id+". Перенос остановлен.")}events.push(copy);existingEvents.set(copy.id,copy);addedEvents++}
 const count={objects:addedObjects,tasks:addedTasks,events:addedEvents,mergedObjects,duplicates,conflicts};return{data:{...current,objects,tasks,events},count}
}

function settingsFeaturePanel(id,title,description,key,label,enabled){return '<section class="scale-panel backup-panel" aria-labelledby="'+id+'"><div class="scale-copy"><h2 id="'+id+'">'+title+'</h2><p>'+description+'</p></div><label class="check motion-toggle"><input type="checkbox" data-feature-toggle="'+key+'" '+(enabled?'checked':'')+'><span>'+label+'</span></label></section>'}
function settingsTaskOptions(){return role==="console"?settingsFeaturePanel("urgent-heading","Срочные задачи","Если выключить, в новых задачах нельзя будет включить срочность. Уже созданные задачи сохраняются. Срок 3 часа доступен, когда включён выбор сроков.",URGENT_TASKS_KEY,"Разрешить срочные задачи",urgentTasksEnabled())+settingsFeaturePanel("deadlines-heading","Срок выполнения","Если выключить, новые задачи при создании всегда будут без срока. Сроки уже созданных задач сохраняются.",DEADLINES_KEY,"Разрешить выбор срока выполнения",deadlinesEnabled()):""}
function settingsGroup(title,body,extra=""){return '<section class="settings-group '+extra+'"><h2>'+title+'</h2><div class="settings-rows">'+body+'</div></section>'}
function settingsPage(){
 let appearance='<section class="scale-panel backup-panel"><div class="scale-copy"><h3>Тема</h3><p>Светлая или тёмная тема интерфейса.</p></div><button type="button" class="btn secondary" data-settings-theme>Сменить тему</button></section>'+
 '<section class="scale-panel backup-panel" aria-labelledby="motion-heading"><div class="scale-copy"><h3 id="motion-heading">Анимация</h3><p>Движущаяся подсветка задач в работе.</p></div><label class="check motion-toggle"><input type="checkbox" data-animation-toggle '+(animationsEnabled()?"checked":"")+'><span>Показывать</span></label></section>'+
 '<section class="scale-panel" aria-labelledby="scale-heading"><div class="scale-copy"><h3 id="scale-heading">Масштаб интерфейса</h3><p>Шаг 10% · диапазон 50–200%</p></div><div class="scale-controls" role="group" aria-label="Масштаб интерфейса"><button type="button" class="btn secondary scale-button" data-scale="down" aria-label="Уменьшить масштаб на 10%" '+(uiScale<=.5?"disabled":"")+'>−</button><output class="scale-value" aria-live="polite">'+Math.round(uiScale*100)+'%</output><button type="button" class="btn secondary scale-button" data-scale="up" aria-label="Увеличить масштаб на 10%" '+(uiScale>=2?"disabled":"")+'>+</button><button type="button" class="btn small secondary scale-reset" data-scale="reset" '+(uiScale===1?"disabled":"")+'>Сбросить</button></div></section>';
 let session='<section class="scale-panel backup-panel" aria-labelledby="security-heading"><div class="scale-copy"><h3 id="security-heading">Сеанс приложения</h3><p>Роль: '+(role==="console"?"Пульт":"Техник")+'. Выход потребует повторного ввода пароля.</p></div><button type="button" class="btn secondary backup-open" data-act="logout-app">Выйти</button></section>';
 let backup='<section class="scale-panel backup-panel" aria-labelledby="backup-heading"><div class="scale-copy"><h3 id="backup-heading">Резервная копия</h3><p>Экспорт общей базы. Импорт доступен пульту.</p></div><button type="button" class="btn secondary backup-open" data-act="backup">Импорт и экспорт</button></section>';
 let danger=role==="console"?'<section class="scale-panel backup-panel" aria-labelledby="trash-heading"><div class="scale-copy"><h3 id="trash-heading">Корзина</h3><p>Задач в корзине: '+allTrash().length+'. Срок хранения — 30 дней.</p></div><button type="button" class="btn secondary backup-open" data-act="open-trash">Открыть корзину</button></section><section class="scale-panel backup-panel reset-panel" aria-labelledby="reset-heading"><div class="scale-copy"><h3 id="reset-heading">Сброс на устройстве</h3><p>Вернуть личные настройки и выйти.</p></div><button type="button" class="btn danger backup-open" data-act="reset-all">Сбросить приложение</button></section>':"";
 return heading("Настройки","Управление приложением и общими данными.")+settingsGroup("Внешний вид",appearance)+(role==="console"?settingsGroup("Задачи",settingsTaskOptions()):"")+settingsGroup("Учётная запись и сеанс",session)+settingsGroup("Хранение данных",storagePanel())+settingsGroup("Импорт и экспорт",backup)+(danger?settingsGroup("Корзина и опасные действия",danger,"settings-danger"):"")+foot()
}
function render(){let oldDetail=$("#registry-detail"),detailScroll=oldDetail?oldDetail.scrollTop:0;purgeExpiredTrash();rebuildTaskCountsByObject();nav();document.querySelectorAll(".role").forEach(b=>b.classList.toggle("on",b.dataset.role===role));$("#avatar").textContent=role==="console"?"П":"Т";$("#search").placeholder=page==="archive"?"Поиск в архиве":page==="directory"?"Поиск объектов":"Поиск задач";$("#title").textContent=page==="settings"?"Настройки":page==="archive"?"Архив":page==="directory"?"Справочник":page==="object"?"Объект":"Задачи";$("#view").innerHTML=page==="settings"?settingsPage():page==="archive"?archivePage():page==="directory"?directoryPage():page==="object"?objectPage():tasksPage();if(selectedTaskId&&$("#registry-detail")){let selected=db.tasks.find(t=>t.id===selectedTaskId),inList=Array.from(document.querySelectorAll("[data-registry-task]")).some(x=>x.dataset.registryTask===selectedTaskId);if(selected&&inList){taskDetails(selected,true);$("#registry-detail").scrollTop=detailScroll}else selectedTaskId=null}syncWorkComets();}function syncWorkComets(){document.documentElement.dataset.workAnimation=animationsEnabled()?"on":"off";if(!animationsEnabled()){document.querySelectorAll(".comet-ring").forEach(x=>x.remove());return}window.__smenaCometEpoch??=performance.now();const epoch=window.__smenaCometEpoch,speed=360;function pointAt(s,w,h,r){let top=w-2*r,side=h-2*r,arc=Math.PI*r/2,L=2*(top+side)+4*arc;s=(s%L+L)%L;if(s<top)return{x:r+s,y:0,L};s-=top;if(s<arc){let a=-Math.PI/2+s/r;return{x:w-r+r*Math.cos(a),y:r+r*Math.sin(a),L}}s-=arc;if(s<side)return{x:w,y:r+s,L};s-=side;if(s<arc){let a=s/r;return{x:w-r+r*Math.cos(a),y:h-r+r*Math.sin(a),L}}s-=arc;if(s<top)return{x:w-r-s,y:h,L};s-=top;if(s<arc){let a=Math.PI/2+s/r;return{x:r+r*Math.cos(a),y:h-r+r*Math.sin(a),L}}s-=arc;if(s<side)return{x:0,y:h-r-s,L};s-=side;let a=Math.PI+s/r;return{x:r+r*Math.cos(a),y:r+r*Math.sin(a),L}}document.querySelectorAll(".task.work").forEach(card=>{let w=card.clientWidth,h=card.clientHeight,r=Math.min(18,h/2),probe=pointAt(0,w,h,r),L=probe.L;let ring=card.querySelector(":scope > .comet-ring");if(!ring){ring=document.createElement("span");ring.className="comet-ring";ring.setAttribute("aria-hidden","true");card.append(ring)}function frame(now){if(!card.isConnected)return;let d=(L-((now-epoch)*speed/1000%L)+L)%L,head=pointAt(d,w,h,r),tail=pointAt(d+348,w,h,r),theta=(Math.atan2(head.x-w/2,-(head.y-h/2))*180/Math.PI+360)%360,tailTheta=(Math.atan2(tail.x-w/2,-(tail.y-h/2))*180/Math.PI+360)%360,span=(tailTheta-theta+360)%360;ring.style.setProperty("--work-comet-angle",`${theta}deg`);ring.style.setProperty("--work-comet-span",`${span}deg`);ring.style.setProperty("--work-comet-fade-1",`${span*.06}deg`);ring.style.setProperty("--work-comet-fade-2",`${span*.28}deg`);ring.style.setProperty("--work-comet-fade-3",`${span*.62}deg`);ring.style.setProperty("--work-comet-fade-4",`${span*.94}deg`);requestAnimationFrame(frame)}frame(performance.now())})}function modal(title,kicker,html){let dlg=$("#modal");if(dlg.open)dlg.close();$("#modal-title").textContent=title;$("#kicker").textContent=kicker;$("#body").innerHTML=html.replace(/<button\b(?=[^>]*data-act="close")[^>]*>[\s\S]*?<\/button>/gi,"");dlg.showModal()}
function close(){let form=$("#taskform");if(form&&form.dataset.dirty&&!form.dataset.saving&&!confirm("Закрыть форму и потерять введённые данные?"))return;if($("#modal").open)$("#modal").close()}
function field(label,n,value,type,attrs){return'<div class="field"><label for="'+n+'">'+label+'</label><input id="'+n+'" name="'+n+'" type="'+(type||"text")+'" value="'+esc(value||"")+'" '+(attrs||"")+"></div>"}
function durations(value,includeNone){return'<select name="duration">'+(includeNone?'<option value="none">Без срока</option>':"")+'<option value="6" '+(value==="6"?"selected":"")+'>6 часов</option><option value="12" '+(value==="12"?"selected":"")+'>12 часов</option><option value="24" '+(value==="24"?"selected":"")+'>24 часа</option><option value="custom">Свой срок</option>'+(includeNone?"":'<option value="none">Без срока</option>')+'</select>'}
function contactFields(rows){rows=rows&&rows.length?rows:[{phone:"",name:"",position:""}];return'<div class="field full"><div class="section contact-heading"><h2>Контакты</h2><button type="button" class="btn small secondary" data-act="add-contact">Добавить</button></div><div class="contact-rows">'+rows.map((c,i)=>'<div class="contact-row"><input name="contactPhone" type="tel" aria-label="Телефон" placeholder="Телефон" value="'+esc(c.phone)+'"><input name="contactName" aria-label="Имя" placeholder="Имя" value="'+esc(c.name)+'"><input name="contactPosition" aria-label="Должность" placeholder="Должность" value="'+esc(c.position)+'"><button type="button" class="btn small text contact-remove" data-act="remove-contact" aria-label="Удалить контакт">Удалить</button></div>').join("")+'</div></div>'}
function readContactFields(form){let phones=Array.from(form.querySelectorAll('[name="contactPhone"]')),names=Array.from(form.querySelectorAll('[name="contactName"]')),positions=Array.from(form.querySelectorAll('[name="contactPosition"]'));return phones.map((x,i)=>({phone:x.value.trim(),name:names[i].value.trim(),position:positions[i].value.trim()})).filter(c=>c.phone||c.name||c.position).sort((a,b)=>Number(b.position.toLocaleLowerCase("ru-RU")==="хозяйственное лицо")-Number(a.position.toLocaleLowerCase("ru-RU")==="хозяйственное лицо"))}
function bindContactRows(form){if(form.dataset.contactBound)return;form.dataset.contactBound="true";form.addEventListener("click",e=>{let add=e.target.closest('[data-act="add-contact"]'),del=e.target.closest('[data-act="remove-contact"]');if(add){let wrap=form.querySelector(".contact-rows"),row=document.createElement("div");row.className="contact-row";row.innerHTML='<input name="contactPhone" type="tel" aria-label="Телефон" placeholder="Телефон"><input name="contactName" aria-label="Имя" placeholder="Имя"><input name="contactPosition" aria-label="Должность" placeholder="Должность"><button type="button" class="btn small text contact-remove" data-act="remove-contact" aria-label="Удалить контакт">Удалить</button>';wrap.append(row);row.querySelector("input").focus()}if(del){let rows=form.querySelectorAll(".contact-row");if(rows.length>1)del.closest(".contact-row").remove();else del.closest(".contact-row").querySelectorAll("input").forEach(x=>x.value="")}})}
function customDuration(form){form.querySelector('[name="duration"]').addEventListener("change",e=>{let box=form.querySelector(".custom-duration");if(box)box.hidden=e.target.value!=="custom"})}
function noteField(name,id,label,value="",extraClass="",hidden=false){return'<div class="field full note-field '+extraClass+'" '+(hidden?'hidden':'')+'><label for="'+id+'">'+label+'</label><textarea class="short-note" id="'+id+'" name="'+name+'" '+(hidden?'disabled':'')+'>'+esc(value)+'</textarea></div>'}
function faultFields(value=faults[0],prefix=""){
  const normalized=faultFormValue(value),shunt=normalized.startsWith(SHUNT_FAULT),detail=shunt?shuntFaultDetail(normalized):"",numberMatch=/^(?:[1-9]|1[0-6])$/.test(detail),selectedNumber=numberMatch?detail:"",customShuntValue=shunt&&!numberMatch?detail:"",custom=!faults.includes(normalized)&&!shunt,selectId=prefix+"fault",inputId=prefix+"custom-fault",shuntInputId=prefix+"shunt-custom";
  const numbers=Array.from({length:16},(_,i)=>String(i+1)).concat("__custom__");
  return '<div class="field"><label for="'+selectId+'">Неисправность</label><select name="fault" id="'+selectId+'">'+faults.map(f=>'<option value="'+esc(f)+'" '+(normalized===f?"selected":"")+'>'+esc(f)+'</option>').join("")+'<option value="__custom__" '+(custom?"selected":"")+'>Своя неисправность</option></select></div><div class="field full custom-fault" '+(custom?"":"hidden")+'><label for="'+inputId+'">Своя неисправность</label><input id="'+inputId+'" name="customFault" type="text" placeholder="Введите неисправность" value="'+esc(custom?normalized:"")+'" '+(custom?"required":"disabled")+'></div><div class="field full shunt-fault" '+(shunt?"":"hidden")+'><span class="shunt-label">Какой шлейф подрабатывает</span><details class="shunt-picker"><summary>'+(selectedNumber?"Шлейф "+esc(selectedNumber):customShuntValue?"Свой вариант":"Выбрать шлейф")+'</summary><div class="shunt-choice-grid" role="radiogroup" aria-label="Выберите шлейф">'+numbers.map(n=>'<label class="shunt-choice '+(n==="__custom__"?"shunt-choice-custom":"")+'"><input type="radio" name="shuntNumber" value="'+n+'" '+(n===selectedNumber||n==="__custom__"&&customShuntValue?"checked":"")+'><span>'+(n==="__custom__"?"Свой вариант":n)+'</span></label>').join("")+'</div></details></div><div class="field full custom-shunt-fault" '+(shunt&&!!customShuntValue?"":"hidden")+'><label for="'+shuntInputId+'">Свой вариант шлейфа</label><input id="'+shuntInputId+'" name="shuntCustom" type="text" placeholder="Например, подрабатывает шлейф в помещении 2" value="'+esc(customShuntValue)+'" '+(shunt&&!!customShuntValue?"required":"disabled")+'></div>';
}
function bindFaultFields(form){
  const select=form.elements.fault,input=form.elements.customFault,box=form.querySelector(".custom-fault"),shuntBox=form.querySelector(".shunt-fault"),shuntInput=form.elements.shuntCustom,shuntCustomBox=form.querySelector(".custom-shunt-fault"),picker=form.querySelector(".shunt-picker"),summary=picker.querySelector("summary");
  function sync(focus){const custom=select.value==="__custom__",shunt=select.value===SHUNT_FAULT,selected=form.querySelector('input[name="shuntNumber"]:checked'),customShunt=shunt&&selected?.value==="__custom__";box.hidden=!custom;input.disabled=!custom;input.required=custom;shuntBox.hidden=!shunt;shuntCustomBox.hidden=!customShunt;shuntInput.disabled=!customShunt;shuntInput.required=customShunt;if(selected)summary.textContent=selected.value==="__custom__"?"Свой вариант":"Шлейф "+selected.value;else summary.textContent="Выбрать шлейф";if(focus){if(custom)input.focus();else if(customShunt)shuntInput.focus();else if(shunt){picker.open=true;if(!selected)picker.querySelector('input[name="shuntNumber"]').focus()}}}
  select.addEventListener("change",()=>sync(true));form.querySelectorAll('input[name="shuntNumber"]').forEach(radio=>radio.addEventListener("change",()=>{sync(radio.value==="__custom__");if(radio.value!=="__custom__")picker.open=false}));sync(false);
}
function readFault(form){const value=form.elements.fault.value;if(value==="__custom__")return form.elements.customFault.value.trim();if(value===SHUNT_FAULT){const selected=form.querySelector('input[name="shuntNumber"]:checked');if(!selected)return"";const detail=selected.value==="__custom__"?form.elements.shuntCustom.value.trim():selected.value;return detail?SHUNT_FAULT+" · "+detail:""}return value}
async function commitModalChange(form,before,success){
 const button=form.querySelector('button:not([type]),button[type="submit"]'),closeButton=$("#close"),label=button.textContent,sessionKey=secureKey;
 button.disabled=true;closeButton.disabled=true;button.textContent="Сохранение…";
 try{await save();if(!appUnlocked||secureKey!==sessionKey)return false;closeButton.disabled=false;close();render();notify(success);return true}
 catch{if(!appUnlocked||secureKey!==sessionKey)return false;db=before;button.disabled=false;closeButton.disabled=false;button.textContent=label;notify("Не удалось сохранить данные. Проверьте соединение.");return false}
}
function taskForm(){
  const allowUrgent=urgentTasksEnabled(),allowDeadlines=deadlinesEnabled();
  const deadlineFields=allowDeadlines?'<div class="field"><label>Срок выполнения</label>'+durations("none",true)+'</div><div class="field custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div>':"";
  const urgentDeadline=allowDeadlines?'<div class="check urgent-deadline" hidden><input id="urgent3" name="urgent3" type="checkbox"><label for="urgent3">Установить срок 3 часа</label></div>':"";
  const urgencyFields=allowUrgent?'<div class="field full"><div class="check"><input id="urgent" name="urgent" type="checkbox"><label for="urgent">Срочная задача</label></div>'+urgentDeadline+'</div>':"";
  modal("Новая задача","СОЗДАНИЕ ЗАДАЧИ",'<form id="taskform"><div class="form">'+field("Пультовый номер или адрес","panel","","text",'required list="panel-list" autocomplete="off"')+'<datalist id="panel-list">'+db.objects.filter(o=>!o.deleted).map(o=>'<option value="'+esc(o.panel)+'" label="'+esc(o.address||'')+'">').join("")+"</datalist>"+'<div class="field full"><details id="task-object-details" open><summary>Данные объекта</summary><div class="form">'+field("Адрес","address","","text","required")+noteField("objectNote","task-object-note","Примечание для справочника","","task-object-note")+'<div id="taskcontacts">'+contactFields([])+'</div></div></details></div>'+faultFields()+deadlineFields+urgencyFields+'</div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Создать задачу</button></div></form>');
  let f=$("#taskform");f.addEventListener("input",()=>{f.dataset.dirty="1"});f.addEventListener("change",()=>{f.dataset.dirty="1"});bindContactRows(f);bindFaultFields(f);let noteBox=f.querySelector(".task-object-note"),noteInput=f.elements.objectNote,autoObjectId=null;
  f.elements.panel.addEventListener("input",()=>{let o=findNumber(f.elements.panel.value.trim());if(o){f.elements.address.value=o.address||"";let c=normalizedContacts(o);$("#taskcontacts").innerHTML=contactFields(c);bindContactRows(f);noteBox.hidden=true;noteInput.disabled=true;noteInput.value="";autoObjectId=o.id;$("#task-object-details").open=false;$("#task-object-details summary").textContent="Объект: "+(o.address||o.panel)+" · изменить данные"}else{noteBox.hidden=false;noteInput.disabled=false;if(autoObjectId){let previous=db.objects.find(item=>item.id===autoObjectId);if(previous&&f.elements.address.value===(previous.address||""))f.elements.address.value="";$("#taskcontacts").innerHTML=contactFields([]);bindContactRows(f);autoObjectId=null;$("#task-object-details").open=true;$("#task-object-details summary").textContent="Данные нового объекта"}}});
  f.elements.panel.addEventListener("change",()=>{let value=directoryNormalize(f.elements.panel.value),found=db.objects.filter(o=>!o.deleted&&directoryNormalize(o.address)===value);if(found.length===1){f.elements.panel.value=found[0].panel;f.elements.panel.dispatchEvent(new Event("input",{bubbles:true}))}});
  if(allowDeadlines)customDuration(f);
  if(allowUrgent&&allowDeadlines)f.elements.urgent.addEventListener("change",()=>f.querySelector(".urgent-deadline").hidden=!f.elements.urgent.checked);
  f.addEventListener("submit",async e=>{
    e.preventDefault();if(f.dataset.saving)return;
    let n=f.elements.panel.value.trim(),a=f.elements.address.value.trim(),useDeadline=allowDeadlines&&deadlinesEnabled(),useUrgent=allowUrgent&&urgentTasksEnabled();
    let d=useDeadline?f.elements.duration.value:"none",h=!useDeadline||d==="none"?null:d==="custom"?Number(f.elements.custom.value):Number(d),contacts=readContactFields(f),fault=readFault(f);
    if(!fault){notify(f.elements.fault.value===SHUNT_FAULT?"Выберите номер шлейфа или свой вариант.":"Введите неисправность.");return}
    if(!n||!a||useDeadline&&d==="custom"&&(!h||h<1)){notify("Проверьте номер, адрес и срок.");return}
    f.dataset.saving="1";const before=load();
    let o=findNumber(n);
    if(!o){o={id:id(),panel:n,address:a,note:f.elements.objectNote.value.trim(),contacts:contacts,aliases:[],deleted:false};db.objects.push(o);event(o.id,"Объект добавлен в справочник")}
    else{if(o.deleted){o.deleted=false;event(o.id,"Объект восстановлен в справочнике")}if(o.address!==a){event(o.id,"Адрес изменён: "+(o.address||"—")+" → "+a);o.address=a}if(JSON.stringify(normalizedContacts(o))!==JSON.stringify(contacts)){recordContactChanges(o.id,normalizedContacts(o),contacts);o.contacts=contacts}}
    o.contacts=contacts;
    let urgent=useUrgent&&!!f.elements.urgent?.checked,three=urgent&&useDeadline&&!!f.elements.urgent3?.checked;
    if(three)h=3;
     syncObjectTasks(o);let t={id:id(),objectId:o.id,panelSnapshot:o.panel,panelHistory:[o.panel],addressSnapshot:o.address,contactsSnapshot:contacts.map(c=>({...c})),fault:fault,urgent:urgent,dueAt:useDeadline&&h?new Date(Date.now()+h*36e5).toISOString():null,status:"new",createdAt:now(),createdBy:"console",result:"",comment:"",extension:null};
    db.tasks.unshift(t);event(o.id,"Создана задача "+t.fault,t.id);if(await commitModalChange(f,before,"Задача создана.")){page="tasks";render()}else delete f.dataset.saving
  })
}function objectForm(o){
  const editing=!!o;
  modal(editing?"Карточка объекта":"Новый объект",editing?"СПРАВОЧНИК":"ДОБАВЛЕНИЕ",'<form id="objform"><div class="form">'+field("Пультовый номер","panel",o&&o.panel||"","text","required")+'<div class="field full"><label for="obj-address">Адрес</label><input id="obj-address" name="address" required value="'+esc(o&&o.address||"")+'"></div>'+noteField("note","obj-note","Примечание",o&&o.note||"")+contactFields(o?normalizedContacts(o):[])+'</div><div class="formactions">'+(editing&&!o.deleted?'<button type="button" class="btn danger" data-act="delete-object" data-id="'+o.id+'">Удалить из справочника</button>':"")+'<button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Сохранить</button></div></form>');
  const form=$("#objform");bindContactRows(form);
  form.addEventListener("submit",async e=>{
    e.preventDefault();if(form.dataset.saving)return;
    const panel=form.elements.panel.value.trim(),address=form.elements.address.value.trim(),note=form.elements.note.value.trim(),contacts=readContactFields(form),duplicate=findNumber(panel);
    if(!panel||!address)return;
    if(duplicate&&(!o||duplicate.id!==o.id)){notify("Номер уже связан с другим объектом.");return}
    form.dataset.saving="1";const before=load(),originalId=o?.id;
    if(!o){o={id:id(),panel,address,note,contacts,aliases:[],deleted:false};db.objects.push(o);event(o.id,"Объект добавлен в справочник")}
    else{
      if(o.panel!==panel){const old=o.panel;o.aliases.unshift({number:old,from:now(),to:now()});event(o.id,"Пультовый номер изменён: "+old+" → "+panel);o.panel=panel}
      if(o.address!==address){event(o.id,"Адрес изменён: "+(o.address||"—")+" → "+address);o.address=address}
      const oldNote=String(o.note||"");if(oldNote!==note){event(o.id,note?(oldNote?"Примечание объекта изменено":"Примечание объекта добавлено"):"Примечание объекта удалено");o.note=note}
      if(JSON.stringify(normalizedContacts(o))!==JSON.stringify(contacts)){recordContactChanges(o.id,normalizedContacts(o),contacts);o.contacts=contacts}
      if(o.deleted){o.deleted=false;delete o.deletedAt;event(o.id,"Объект восстановлен в справочнике")}
    }
     o.contacts=contacts;syncObjectTasks(o);if(!await commitModalChange(form,before,"Справочник обновлён.")){o=originalId?db.objects.find(x=>x.id===originalId):undefined;delete form.dataset.saving}
  });
}function finishForm(t){
 let p=role==="console";
 modal(p?"Завершить с пульта":"Завершить задачу",p?"УКАЖИТЕ РЕЗУЛЬТАТ И ПРИЧИНУ":"РЕЗУЛЬТАТ РАБОТЫ",'<form id="finishform"><div class="form"><div class="field full"><label for="finish-result">Что было сделано *</label><select id="finish-result" name="result" required><option value="" selected disabled>Выберите результат</option>'+results.map(x=>"<option>"+esc(x)+"</option>").join("")+'</select></div><div class="field full" id="customres" hidden><label for="finish-custom">Свой вариант *</label><input id="finish-custom" name="custom"></div><div class="field full"><label for="finish-comment">Комментарий'+(p?' *':'')+'</label><textarea id="finish-comment" name="comment" '+(p?"required":"")+' placeholder="'+(p?"Что сделано и почему задача закрыта с пульта":"Дополнительные сведения")+'"></textarea></div></div><div class="formactions"><button class="btn">Завершить и в архив</button></div></form>');
 let f=$("#finishform"),button=f.querySelector('button[type="submit"],button:not([type])');
 f.elements.result.onchange=()=>{let custom=f.elements.result.value==="Свой вариант";$("#customres").hidden=!custom;f.elements.custom.required=custom};
 f.onsubmit=async e=>{
  e.preventDefault();if(button.disabled)return;
  let r=f.elements.result.value==="Свой вариант"?f.elements.custom.value.trim():f.elements.result.value,c=f.elements.comment.value.trim();
  if(!r||p&&!c){notify("Укажите результат и причину завершения.");return}
  let sessionKey=secureKey,before={...t},completionEvent={id:id(),objectId:t.objectId,text:(p?"Задача завершена с пульта: ":"Задача завершена техником: ")+r+(c?" · "+c:""),taskId:t.id,at:now()};
  button.disabled=true;$("#close").disabled=true;button.textContent="Сохранение…";
  t.status="done";t.completedAt=now();t.result=r;t.comment=c;t.closedBy=role;db.events.unshift(completionEvent);
  try{await save();if(!appUnlocked||secureKey!==sessionKey)return}catch{if(!appUnlocked||secureKey!==sessionKey)return;Object.keys(t).forEach(k=>delete t[k]);Object.assign(t,before);db.events=db.events.filter(x=>x.id!==completionEvent.id);button.disabled=false;$("#close").disabled=false;button.textContent="Завершить и в архив";notify("Не удалось сохранить результат. Проверьте соединение.");return}
  $("#close").disabled=false;close();render();notify("Задача завершена и добавлена в архив.");
 }
}
function extensionForm(t){modal("Запросить продление","ЗАПРОС ТЕХНИКА",'<form id="extform"><div class="form"><div class="field full"><label>Нужное продление</label>'+durations("6",false)+'</div><div class="field full custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div><div class="field full"><label>Комментарий</label><textarea name="comment" placeholder="Коротко укажите причину"></textarea></div></div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Отправить запрос</button></div></form>');let f=$("#extform");customDuration(f);f.onsubmit=async e=>{e.preventDefault();if(f.dataset.saving)return;let d=f.elements.duration.value,h=d==="custom"?Number(f.elements.custom.value):d==="none"?0:Number(d);if(d==="custom"&&(!h||h<1)){notify("Укажите срок.");return}f.dataset.saving="1";let before=load();t.extension={status:"pending",hours:h,comment:f.elements.comment.value.trim(),askedAt:now()};event(t.objectId,"Техник запросил продление "+(h?"на "+hrs(h):"без срока")+(t.extension.comment?": "+t.extension.comment:""),t.id);if(!await commitModalChange(f,before,"Запрос отправлен на пульт.")){if(!appUnlocked)return;t=db.tasks.find(x=>x.id===t.id);delete f.dataset.saving}}}
function review(t){let x=t.extension;modal("Запрос продления",x.hours?"ТЕХНИК ПРОСИТ +"+hrs(x.hours):"ТЕХНИК ПРОСИТ СРОК БЕЗ ОГРАНИЧЕНИЯ",(x.comment?detail("Комментарий техника",x.comment):"")+'<form id="reviewform"><div class="form"><div class="field full"><label>Решение</label><select name="decision"><option value="requested">Подтвердить запрошенный срок</option><option value="custom">Задать свой срок</option><option value="none">Без срока</option><option value="decline">Отклонить запрос</option></select></div><div class="field full custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div><div class="field full"><span class="hint">Продление прибавится к текущему сроку. Для задачи без срока отсчёт начнётся после подтверждения.</span></div></div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Закрыть</button><button class="btn">Применить решение</button></div></form>');let f=$("#reviewform");f.elements.decision.onchange=()=>{let box=f.querySelector(".custom-duration");if(box)box.hidden=f.elements.decision.value!=="custom"};f.onsubmit=async e=>{e.preventDefault();if(f.dataset.saving)return;let d=f.elements.decision.value;if(d==="custom"&&(!Number(f.elements.custom.value)||Number(f.elements.custom.value)<1)){notify("Укажите срок.");return}f.dataset.saving="1";let before=load();if(d==="decline"){x.status="declined";x.decidedAt=now();event(t.objectId,"Пульт отклонил запрос продления",t.id)}else if(d==="none"||(d==="requested"&&!x.hours)){t.dueAt=null;x.status="approved";x.approvedHours=0;x.decidedAt=now();event(t.objectId,"Пульт снял срок выполнения",t.id)}else{let h=d==="custom"?Number(f.elements.custom.value):x.hours;if(!h||h<1){delete f.dataset.saving;notify("Укажите срок.");return}let base=t.dueAt?new Date(t.dueAt).getTime():Date.now();t.dueAt=new Date(base+h*36e5).toISOString();x.status="approved";x.approvedHours=h;x.decidedAt=now();event(t.objectId,"Пульт продлил срок на "+hrs(h),t.id)}if(!await commitModalChange(f,before,d==="decline"?"Запрос отклонён.":"Срок обновлён.")){if(!appUnlocked)return;t=db.tasks.find(item=>item.id===t.id);x=t.extension;delete f.dataset.saving}}}function taskDetails(t,inline=false){
 const o=obj(t),es=db.events.filter(e=>e.taskId===t.id).sort((a,b)=>new Date(a.at)-new Date(b.at)),contacts=o?normalizedContacts(o):t.contactsSnapshot||[],panel=o&&o.panel||t.panelSnapshot,address=o&&o.address||t.addressSnapshot,history=Array.isArray(t.panelHistory)&&t.panelHistory.length?t.panelHistory:[t.panelSnapshot];
 const foreign=role==="tech"&&t.assignedTo&&t.assignedTo!==secureKey;let buttons='<div class="formactions">'+(!foreign&&t.status!=="done"&&role==="tech"&&t.status==="new"?'<button class="btn" data-act="take" data-id="'+t.id+'">Взять в работу</button>':!foreign&&t.status!=="done"?'<button class="btn" data-act="finish" data-id="'+t.id+'">Завершить</button>':"")+(!foreign&&t.status==="work"&&role==="tech"?'<button class="btn secondary" data-act="extend" data-id="'+t.id+'">Запросить продление</button><button class="btn secondary" data-act="undo-take" data-id="'+t.id+'">Отменить взятие</button>':"")+(role==="console"&&!foreign&&t.status!=="done"&&t.extension&&t.extension.status==="pending"?'<button class="btn" data-act="review" data-id="'+t.id+'">Рассмотреть запрос</button>':"")+(!foreign&&t.status!=="done"&&role==="tech"&&t.status==="new"?'<button class="btn secondary" data-act="extend" data-id="'+t.id+'">Запросить продление</button>':"")+(o?'<button class="btn secondary" data-act="object-history" data-id="'+t.id+'">Хронология по адресу</button>':"")+(role==="console"?deleteTaskButton(t):"")+'</div>';
 let content=(foreign?detail("Исполнитель","Другой техник"):"")+buttons+detail("Адрес",address)+'<button type="button" class="btn small text copy-detail" data-copy="'+esc(address||"")+'">Копировать адрес</button>'+detail("Пультовый номер",panel)+'<button type="button" class="btn small text copy-detail" data-copy="'+esc(panel||"")+'">Копировать номер</button>'+(history.length>1?detail("История пультовых номеров",history.join(" → ")):"")+detail("Неисправность",t.fault+(t.urgent&&t.status!=="done"?" · Срочно":""))+contactDetail("Контакты",contacts)+(o?detail("Примечание объекта",o.note||"Не указано"):"")+detail("Создана",fmt(t.createdAt))+detail("Статус",t.status==="done"?"Завершена · "+fmt(t.completedAt)+" · "+(t.closedBy==="console"?"с пульта":"техником"):t.status==="work"?"В работе":"Новая")+detail("Срок",t.dueAt?fmt(t.dueAt):"Без срока")+(t.status==="done"?detail("Результат",t.result||"Не указан")+detail("Комментарий",t.comment||"Не добавлен"):"")+'<div class="section"><h2>История этой задачи</h2><span>'+es.length+' событий</span></div>'+(es.length?'<div class="timeline">'+es.map(taskEventRow).join("")+'</div>':empty("Событий пока нет",""));
 if(inline){$("#registry-detail").innerHTML='<h2>Задача '+esc(panel)+'</h2>'+content;return}
 modal("Задача "+panel,t.status==="done"?"ЗАВЕРШЁННАЯ ЗАДАЧА":"ТЕКУЩАЯ ЗАДАЧА",content)
}
function screenshotPhoneKey(value){let digits=String(value||"").replace(/\D/g,"");if(digits.length===11&&digits[0]==="8")digits="7"+digits.slice(1);if(digits.length===10)digits="7"+digits;return digits}
function screenshotPanelKey(value){return String(value||"").trim().toLocaleUpperCase("ru-RU").replace(/\s+/g,"")}
function screenshotFindCurrent(panel){const key=screenshotPanelKey(panel);return db.objects.find(o=>screenshotPanelKey(o.panel)===key)||null}
function screenshotFindAlias(panel){const key=screenshotPanelKey(panel);return db.objects.find(o=>(o.aliases||[]).some(a=>screenshotPanelKey(a.number)===key))||null}
function screenshotContactRowHtml(contact={},index=0){return '<div class="ocr-contact-row" data-contact-index="'+index+'"><div class="form ocr-contact-fields"><div class="field"><label for="ocr-phone-'+index+'">Телефон</label><input id="ocr-phone-'+index+'" name="ocrPhone" type="tel" value="'+esc(contact.phone||"")+'" placeholder="Телефон"></div><div class="field"><label for="ocr-name-'+index+'">Имя</label><input id="ocr-name-'+index+'" name="ocrName" value="'+esc(contact.name||"")+'" placeholder="Имя"></div><div class="field full"><label for="ocr-position-'+index+'">Подпись / должность</label><input id="ocr-position-'+index+'" name="ocrPosition" value="'+esc(contact.position||"")+'" placeholder="Директор, ответственный и т. п."></div></div><button type="button" class="btn small text ocr-contact-remove" data-ocr-remove aria-label="Удалить контакт">Удалить строку</button></div>'}
function screenshotReadContacts(container){return Array.from(container.querySelectorAll(".ocr-contact-row")).map(row=>({phone:row.querySelector('[name="ocrPhone"]').value.trim(),name:row.querySelector('[name="ocrName"]').value.trim(),position:row.querySelector('[name="ocrPosition"]').value.trim()})).filter(c=>c.phone||c.name||c.position)}
function screenshotContactActionOptions(incoming,existing){
  const phone=screenshotPhoneKey(incoming.phone),position=String(incoming.position||"").trim().toLocaleLowerCase("ru-RU"),samePhone=phone?existing.map((c,index)=>({c,index})).filter(x=>screenshotPhoneKey(x.c.phone)===phone):[],sameRole=existing.map((c,index)=>({c,index,role:String(c.position||"").trim().toLocaleLowerCase("ru-RU")})).filter(x=>position?x.role&&(x.role===position||x.role.startsWith(position)||position.startsWith(x.role)):!x.role);
  if(samePhone.length){const match=samePhone[0],choices=['<option value="skip" selected>Номер уже указан — оставить как есть</option>'];if(incoming.name&&!match.c.name||incoming.position&&!match.c.position)choices.push('<option value="fill:'+match.index+'">Заполнить пустые поля найденного контакта</option>');if(incoming.name||incoming.position)choices.push('<option value="update:'+match.index+'">Обновить имя и подпись, не добавляя номер повторно</option>');if(position==="директор"&&String(match.c.position||"").trim().toLocaleLowerCase("ru-RU")==="менеджер")choices.push('<option value="rename:'+match.index+'">Переименовать «Менеджер» в «Директор»</option>');return choices.join("")}
  const choices=['<option value="add" selected>Добавить отдельной строкой</option>'];
  sameRole.forEach(({c,index})=>choices.push('<option value="replace:'+index+'">Заменить: '+esc([c.name,c.position,c.phone].filter(Boolean).join(" · ")||"контакт без данных")+'</option>'));
  choices.push('<option value="skip">Пропустить</option>');return choices.join("");
}
function screenshotMergeReviewHtml(data,target,aliasOwner){
  const pieces=[];
  if(aliasOwner){pieces.push('<div class="notice destructive-warning">Номер '+esc(data.panel)+' найден только среди прежних номеров объекта '+esc(aliasOwner.panel)+'. Импорт сопоставляет записи по текущему номеру, поэтому эта карточка автоматически выбрана не будет. Исправьте распознанный номер либо измените текущий номер в карточке объекта.</div>')}
  else if(target){
    pieces.push('<div class="notice">Найден объект по текущему пультовому номеру <strong>'+esc(target.panel)+'</strong>. Изменения будут внесены после подтверждения.</div>');
    const sameAddress=String(target.address||"").trim().toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[.,]/g,"").replace(/\s+/g," ")===String(data.address||"").trim().toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[.,]/g,"").replace(/\s+/g," ");
    if(sameAddress)pieces.push('<div class="notice">Адрес совпадает. В карточке останется текущая запись адреса: '+esc(target.address||"")+'</div>');
    else pieces.push('<div class="field full"><span class="field-label">Адреса отличаются</span><div class="ocr-address-compare"><p><strong>Сейчас</strong><br>'+esc(target.address||"Адрес не указан")+'</p><p><strong>Со скриншота</strong><br>'+esc(data.address)+'</p></div><label for="ocr-address-action">Что сделать с адресом</label><select id="ocr-address-action"><option value="keep" selected>Оставить текущий адрес</option><option value="replace">Заменить адрес данными со скриншота</option></select></div>');
    const oldNote=String(target.note||"").trim(),newNote=String(data.note||"").trim();
    if(newNote&&!oldNote)pieces.push('<div class="notice">В карточку будет добавлено примечание со скриншота.</div>');
    else if(newNote&&oldNote!==newNote)pieces.push('<div class="field full"><span class="field-label">Примечания</span><div class="ocr-address-compare"><p><strong>Сейчас</strong><br>'+esc(oldNote)+'</p><p><strong>Со скриншота</strong><br>'+esc(newNote)+'</p></div><label for="ocr-note-action">Что сделать с примечанием</label><select id="ocr-note-action"><option value="keep" selected>Оставить текущее примечание</option><option value="replace">Заменить примечание данными со скриншота</option><option value="append">Добавить текст к текущему примечанию</option></select></div>');
    if(data.contacts.length)pieces.push('<div class="section"><h2>Контакты</h2><span>Проверьте действие для каждой строки</span></div><div class="ocr-merge-contacts">'+data.contacts.map((c,index)=>'<div class="ocr-merge-contact"><div><strong>'+esc(c.name||c.phone||"Контакт")+'</strong><span>'+esc([c.position,c.phone].filter(Boolean).join(" · "))+'</span></div><label for="ocr-contact-action-'+index+'">Действие</label><select id="ocr-contact-action-'+index+'" data-ocr-contact-action="'+index+'">'+screenshotContactActionOptions(c,normalizedContacts(target))+'</select></div>').join("")+'</div>');
    if(target.deleted)pieces.push('<div class="notice">Эта карточка находится в удалённых объектах. После подтверждения она будет восстановлена.</div>');
  }else{
    pieces.push('<div class="notice">По текущему пультовому номеру объект не найден. После подтверждения будет создана новая карточка.</div>');
    if(data.contacts.length)pieces.push('<div class="section"><h2>Контакты</h2><span>Будут добавлены в новую карточку</span></div><div class="ocr-import-contact-list">'+data.contacts.map(c=>'<div class="ocr-import-contact"><strong>'+esc(c.name||"Телефон")+'</strong><span>'+esc([c.position,c.phone].filter(Boolean).join(" · "))+'</span></div>').join("")+'</div>');
  }
  return pieces.join("")||'<div class="notice">Новых данных для сохранения нет.</div>';
}
let ocrLoading=null;
function loadOCR(){
 if(window.SmenaScreenshotImport)return Promise.resolve();
 if(ocrLoading)return ocrLoading;
 const script=src=>new Promise((resolve,reject)=>{let el=document.createElement("script");el.src=src;el.onload=resolve;el.onerror=()=>{el.remove();reject(new Error("Не удалось загрузить локальный модуль распознавания."))};document.head.append(el)});
 ocrLoading=script("assets/ocr/tesseract.min.js?v=62").then(()=>script("assets/ocr/importer.js?v=62")).catch(e=>{ocrLoading=null;throw e});return ocrLoading
}
function screenshotImportDialog(){
  if(role!=="console")return;
  modal("Импорт из скриншота","РАСПОЗНАВАНИЕ ДАННЫХ ОБЪЕКТА",'<div class="backup-dialog screenshot-import"><p class="backup-copy">Выберите скриншот карточки объекта. Распознавание выполняется локально в браузере. Изображение не отправляется в интернет. После распознавания проверьте поля и подтвердите каждое изменение.</p><div class="field full"><label for="screenshot-image">Скриншот</label><input id="screenshot-image" type="file" accept="image/*"></div><div id="screenshot-image-preview" class="screenshot-image-preview" hidden><img alt="Предварительный просмотр выбранного скриншота"><p></p></div><p id="screenshot-ocr-status" class="screenshot-ocr-status" role="status" hidden></p><p id="screenshot-ocr-error" class="backup-error" role="alert" hidden></p><button id="screenshot-ocr-run" type="button" class="btn" disabled>Распознать данные</button><section id="screenshot-data-stage" class="screenshot-data-stage" hidden><div class="notice">Сверьте каждое поле со скриншотом. Распознанный текст можно поправить до сохранения.</div><div class="form"><div class="field"><label for="screenshot-panel">Пультовый номер</label><input id="screenshot-panel" autocomplete="off"></div><div class="field"><label for="screenshot-address">Адрес</label><input id="screenshot-address" autocomplete="street-address"></div>'+noteField("screenshotNote","screenshot-note","Примечание","","screenshot-note-field")+'<div class="field full"><div class="section contact-heading"><h2>Контакты со скриншота</h2><button id="screenshot-add-contact" type="button" class="btn small secondary">Добавить строку</button></div><div id="screenshot-contact-list" class="ocr-contact-list"></div></div></div><details class="fold screenshot-raw"><summary>Распознанный текст</summary><pre id="screenshot-raw-text"></pre></details><div class="formactions"><button id="screenshot-cancel" type="button" class="btn secondary">Отмена</button><button id="screenshot-review" type="button" class="btn">Проверить изменения</button></div></section><section id="screenshot-merge-stage" class="screenshot-merge-stage" hidden><div id="screenshot-merge-content"></div><p id="screenshot-merge-error" class="backup-error" role="alert" hidden></p><div class="formactions"><button id="screenshot-back" type="button" class="btn secondary">Вернуться к данным</button><button id="screenshot-confirm" type="button" class="btn">Добавить объект</button></div></section></div>');
  const fileInput=$("#screenshot-image"),preview=$("#screenshot-image-preview"),runButton=$("#screenshot-ocr-run"),status=$("#screenshot-ocr-status"),error=$("#screenshot-ocr-error"),dataStage=$("#screenshot-data-stage"),mergeStage=$("#screenshot-merge-stage"),contactList=$("#screenshot-contact-list"),rawText=$("#screenshot-raw-text"),closeButton=$("#close");
  let selectedFile=null,extracted=null,mergeTarget=null,mergeAlias=null,previewUrl="",running=false,nextContactIndex=0;
  function showError(message){error.textContent=message||"";error.hidden=!message}
  function clearImagePreview(){if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=""}preview.querySelector("img").removeAttribute("src")}
  function readData(){return{panel:$("#screenshot-panel").value.trim(),address:$("#screenshot-address").value.trim(),note:$("#screenshot-note").value.trim(),contacts:screenshotReadContacts(contactList)}}
  function addContact(contact={}){contactList.insertAdjacentHTML("beforeend",screenshotContactRowHtml(contact,nextContactIndex));nextContactIndex+=1}
  function renderMerge(){
    const data=readData();
    if(!data.panel||!data.address){showError("Укажите пультовый номер и адрес. Эти поля обязательны.");return}
    const seen=new Set();for(const contact of data.contacts){const key=screenshotPhoneKey(contact.phone);if(key&&seen.has(key)){showError("Один и тот же телефон указан несколько раз. Удалите повторяющуюся строку.");return}if(key)seen.add(key)}
    mergeTarget=screenshotFindCurrent(data.panel);mergeAlias=mergeTarget?null:screenshotFindAlias(data.panel);
    $("#screenshot-merge-content").innerHTML=screenshotMergeReviewHtml(data,mergeTarget,mergeAlias);
    $("#screenshot-merge-error").hidden=true;dataStage.hidden=true;mergeStage.hidden=false;
    const confirm=$("#screenshot-confirm");confirm.textContent=mergeTarget?"Применить изменения":"Добавить объект";confirm.disabled=!!mergeAlias;
  }
  async function commitMerge(){
    const data=readData();
    if(role!=="console"||!data.panel||!data.address)return;
    if(mergeAlias){showError("Этот номер уже сохранён как прежний у другой карточки. Обновите номер или измените его в найденной карточке.");return}
    const sessionKey=secureKey,snapshot=JSON.parse(JSON.stringify(db)),isNew=!mergeTarget;
    let target=mergeTarget?db.objects.find(o=>o.id===mergeTarget.id):null;
    if(isNew){target={id:id(),panel:data.panel,address:data.address,note:"",contacts:[],aliases:[],deleted:false};db.objects.push(target);event(target.id,"Объект добавлен из скриншота")}
    else{
      if(String(target.panel||"").trim().toLocaleUpperCase("ru-RU")!==data.panel.toLocaleUpperCase("ru-RU")){showError("Текущий пультовый номер объекта изменился. Откройте проверку повторно.");return}
      const currentAddress=String(target.address||"").trim().toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[.,]/g,"").replace(/\s+/g," ");
      const importedAddress=String(data.address||"").trim().toLocaleLowerCase("ru-RU").replace(/ё/g,"е").replace(/[.,]/g,"").replace(/\s+/g," ");
      const addressAction=$("#ocr-address-action")?.value||"keep";
      if(currentAddress!==importedAddress&&addressAction==="replace"){event(target.id,"Адрес изменён: "+(target.address||"—")+" → "+data.address);target.address=data.address}
      const incomingNote=String(data.note||"").trim(),oldNote=String(target.note||"").trim(),noteAction=$("#ocr-note-action")?.value||"keep";
      if(incomingNote&&!oldNote){target.note=incomingNote;event(target.id,"Примечание объекта добавлено")}
      else if(incomingNote&&oldNote!==incomingNote&&noteAction!=="keep"){
        target.note=noteAction==="replace"?incomingNote:[oldNote,incomingNote].filter(Boolean).join("\n\n");
        event(target.id,noteAction==="replace"?"Примечание объекта заменено":"К примечанию объекта добавлен текст");
      }
      const beforeContacts=normalizedContacts(target),afterContacts=beforeContacts.map(c=>({...c}));
      data.contacts.forEach((contact,index)=>{
        const actionValue=$("[data-ocr-contact-action=\""+index+"\"]")?.value||"add";
        const [actionName,indexValue]=actionValue.split(":");
        if(actionName==="add"){afterContacts.push({...contact});return}
        const existing=afterContacts[Number(indexValue)];if(!existing)return;
        if(actionName==="replace")afterContacts[Number(indexValue)]={...contact};
        else if(actionName==="fill"){if(!existing.name)existing.name=contact.name;if(!existing.position)existing.position=contact.position}
        else if(actionName==="update"){existing.name=contact.name||existing.name;existing.position=contact.position||existing.position}
        else if(actionName==="rename"){existing.position=contact.position||existing.position}
      });
      const normalizedAfter=normalizedContacts({contacts:afterContacts});
      if(JSON.stringify(beforeContacts)!==JSON.stringify(normalizedAfter)){recordContactChanges(target.id,beforeContacts,normalizedAfter);target.contacts=normalizedAfter}
      if(target.deleted){target.deleted=false;delete target.deletedAt;event(target.id,"Объект восстановлен из импорта")}
    }
     if(isNew)target.contacts=normalizedContacts({contacts:data.contacts});syncObjectTasks(target);
    try{await save();if(!appUnlocked||secureKey!==sessionKey)return}
    catch{if(appUnlocked&&secureKey===sessionKey)db=snapshot;return}
    close();if(page==="directory"||page==="object")render();notify(isNew?"Объект добавлен в справочник.":"Карточка объекта дополнена.");
  }
  fileInput.addEventListener("change",()=>{
    selectedFile=fileInput.files&&fileInput.files[0]||null;showError("");status.hidden=true;status.textContent="";dataStage.hidden=true;mergeStage.hidden=true;extracted=null;
    if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=""}
    if(!selectedFile){preview.hidden=true;runButton.disabled=true;return}
    const supported=/^image\/(?:png|jpeg|webp|bmp|gif|heic|heif)$/i.test(selectedFile.type);
    runButton.disabled=!supported||selectedFile.size>30*1024*1024;
    if(!supported)showError("Выберите изображение JPG, PNG или WebP.");else if(selectedFile.size>30*1024*1024)showError("Размер изображения превышает 30 МБ.");
    previewUrl=URL.createObjectURL(selectedFile);preview.querySelector("img").src=previewUrl;preview.querySelector("p").textContent=selectedFile.name+" · "+Math.max(1,Math.round(selectedFile.size/1024))+" КБ";preview.hidden=false;
  });
  if(location.protocol==="file:"){status.hidden=false;status.textContent="Прямой запуск файла поддерживается. OCR работает локально в этой вкладке и может на несколько секунд замедлить интерфейс."}
  runButton.addEventListener("click",async()=>{
    if(!selectedFile||running)return;running=true;runButton.disabled=true;fileInput.disabled=true;closeButton.disabled=true;showError("");status.hidden=false;status.textContent="Подготавливаю локальное распознавание…";
    try{
      await loadOCR();extracted=await SmenaScreenshotImport.recognize(selectedFile,message=>{const percent=Number.isFinite(message.progress)?" · "+Math.round(message.progress*100)+"%":"";status.textContent=(message.status==="recognizing text"?"Распознаю текст":message.status==="loading language traineddata"?"Загружаю русскую модель":message.status==="initializing tesseract"?"Запускаю распознавание":message.status==="loading tesseract core"?"Загружаю локальный модуль":message.status||"Распознаю текст")+percent});
      $("#screenshot-panel").value=extracted.panel;$("#screenshot-address").value=extracted.address;$("#screenshot-note").value=extracted.note;contactList.innerHTML="";nextContactIndex=0;extracted.contacts.forEach(addContact);rawText.textContent=extracted.text||"Текст не распознан.";dataStage.hidden=false;runButton.textContent="Распознать повторно";status.textContent="Распознавание завершено. Проверьте поля, особенно пультовый номер и адрес.";
      if(extracted.confidence<55)showError("Распознавание получилось неуверенным. Внимательно проверьте все значения перед сохранением.");
    }catch(errorValue){const message=errorValue&&typeof errorValue.message==="string"?errorValue.message:String(errorValue||"");showError(message||"Не удалось распознать изображение.");status.textContent="Распознавание не завершено."}
    finally{running=false;fileInput.disabled=false;runButton.disabled=!selectedFile;closeButton.disabled=false}
  });
  $("#screenshot-add-contact").addEventListener("click",()=>addContact());
  contactList.addEventListener("click",event=>{const remove=event.target.closest("[data-ocr-remove]");if(remove)remove.closest(".ocr-contact-row").remove()});
  $("#screenshot-review").addEventListener("click",renderMerge);
  $("#screenshot-back").addEventListener("click",()=>{mergeStage.hidden=true;dataStage.hidden=false});
  $("#screenshot-confirm").addEventListener("click",commitMerge);
  const cleanupImport=()=>{clearImagePreview();selectedFile=null;extracted=null};
  $("#modal").addEventListener("close",cleanupImport,{once:true});
  $("#screenshot-cancel").addEventListener("click",close);
}
const actionSaves=new Set();
async function saveTaskAction(t,change,message){
 if(actionSaves.has(t.id))return;actionSaves.add(t.id);let sessionKey=secureKey,dialog=$("#modal"),body=$("#body").firstElementChild,before={...t},oldEvents=new Set(db.events.map(e=>e.id));
 change();let addedEvents=new Set(db.events.filter(e=>!oldEvents.has(e.id)).map(e=>e.id));try{await save();if(!appUnlocked||secureKey!==sessionKey)return;if(dialog.open&&$("#body").firstElementChild===body)close();render();notify(message)}catch{if(!appUnlocked||secureKey!==sessionKey)return;Object.keys(t).forEach(k=>delete t[k]);Object.assign(t,before);db.events=db.events.filter(e=>!addedEvents.has(e.id));render();notify("Не удалось сохранить изменение. Попробуйте ещё раз.")}finally{actionSaves.delete(t.id)}
}
async function deleteObject(o){
 if(!confirm("Удалить объект из справочника? История задач сохранится."))return;
 let before={...o},sessionKey=secureKey;o.deleted=true;o.deletedAt=now();event(o.id,"Объект удалён из справочника");let deletionEvent=db.events[0];
 try{await save();if(!appUnlocked||secureKey!==sessionKey)return;close();render();notify("Запись удалена; история сохранена.")}catch{if(!appUnlocked||secureKey!==sessionKey)return;Object.keys(o).forEach(k=>delete o[k]);Object.assign(o,before);db.events=db.events.filter(e=>e.id!==deletionEvent.id);notify("Не удалось сохранить удаление. Попробуйте ещё раз.")}
}
function action(a,n){if(a==="logout-app"||a==="lock-app")return logoutApp();if(a==="backup")return backupDialog();if(a==="open-trash")return trashDialog();if(a==="reset-all")return resetDialog();if(a==="new-task")return taskForm();if(a==="new-object")return objectForm();if(a==="import-screenshot")return screenshotImportDialog();if(a==="close")return close();if(a==="back"){if(history.state?.smenaNavigation&&history.state.page==="object"){history.back();return}page=fromPage||"directory";return render()}if(a==="edit-object")return objectForm(db.objects.find(o=>o.id===n));if(a==="delete-object"){let o=db.objects.find(x=>x.id===n);if(o&&role==="console")return deleteObject(o);return}let t=db.tasks.find(x=>x.id===n);if(!t)return;if(role==="tech"&&t.assignedTo&&t.assignedTo!==secureKey&&["finish","undo-take","extend","take"].includes(a))return notify("Задача у другого техника.");if(a==="trash-task")return deleteTaskDialog(t);if(a==="undo-take"){if(role!=="tech"||t.status!=="work")return;return saveTaskAction(t,()=>{t.status="new";t.takenAt=null;event(t.objectId,"Техник отменил взятие задачи в работу",t.id)},"Задача снова доступна как новая.")}if(a==="trash-restore")return restoreTrashTask(n);if(a==="trash-delete")return permanentDeleteTrashTask(n);if(a==="take"){if(role!=="tech"||t.status!=="new")return;return saveTaskAction(t,()=>{t.status="work";t.takenAt=now();event(t.objectId,"Техник взял задачу в работу",t.id)},"Задача взята в работу.")}if(a==="finish")finishForm(t);if(a==="extend")extensionForm(t);if(a==="review")review(t);if(a==="details")taskDetails(t);if(a==="object-history"){saveNavigation();picked=t.objectId;fromPage=page;page="object";close();render();pushNavigation()}}
document.addEventListener("click",async e=>{let b=e.target.closest("[data-copy]");if(!b)return;try{await navigator.clipboard.writeText(b.dataset.copy);notify("Скопировано.")}catch{notify("Не удалось скопировать. Выделите текст вручную.")}});
document.addEventListener("change",e=>{if(e.target.matches("[data-animation-toggle]")){setAnimationsEnabled(e.target.checked);return}if(e.target.matches("[data-feature-toggle]"))setFeatureEnabled(e.target.dataset.featureToggle,e.target.checked)});document.addEventListener("click",e=>{let scale=e.target.closest("[data-scale]");if(scale){changeScale(scale.dataset.scale);return}let rr=e.target.closest("[data-registry-task]");if(rr){selectedTaskId=rr.dataset.registryTask;let t=db.tasks.find(x=>x.id===selectedTaskId);if(matchMedia("(max-width: 900px)").matches){if(t)taskDetails(t)}else render();return}let rp=e.target.closest("[data-registry-page]");if(rp){registryPage+=rp.dataset.registryPage==="next"?1:-1;selectedTaskId=null;render();return}let tf=e.target.closest("[data-task-filter]");if(tf){registryPage=0;selectedTaskId=null;taskFilter=tf.dataset.taskFilter;render();return}let af=e.target.closest("[data-archive-filter]");if(af){registryPage=0;selectedTaskId=null;archiveFilter=af.dataset.archiveFilter;archiveFrom="";archiveTo="";render();return}let r=e.target.closest("[data-role]");if(r){if(r.dataset.role!==role)notify("Роль назначает владелец.");return}let n=e.target.closest("[data-page]");if(n){if(page===n.dataset.page)return;saveNavigation();registryPage=0;selectedTaskId=null;q="";$("#search").value="";page=n.dataset.page;picked=null;render();pushNavigation();return}let a=e.target.closest("[data-act]");if(a){action(a.dataset.act,a.dataset.id);return}let o=e.target.closest("[data-object]");if(o){saveNavigation();picked=o.dataset.object;fromPage=page;page="object";render();pushNavigation()}});
$("#view").addEventListener("change",e=>{if(e.target.matches("[data-archive-sort]")){archiveSort=e.target.value;registryPage=0;selectedTaskId=null;render();return}let input=e.target.closest("[data-archive-date]");if(!input)return;selectedTaskId=null;registryPage=0;if(input.dataset.archiveDate==="from")archiveFrom=input.value;else archiveTo=input.value;archiveFilter="custom";render()});
$("#search").oninput=e=>{q=e.target.value.trim();registryPage=0;selectedTaskId=null;render()};
$("#avatar").onclick=()=>{if(confirm("Выйти из учётной записи?"))logoutApp()};
$("#close").onclick=close;
$("#modal").addEventListener("cancel",e=>e.preventDefault());

function lockApp(){
 if($("#key-dialog").open)$("#key-dialog").close();
  if(!appUnlocked)return;
  appUnlocked=false;secureKey=null;db={version:1,objects:[],tasks:[],events:[]};q="";picked=null;
  try{if($("#modal").open)$("#modal").close()}catch{}
  $("#close").disabled=false;$("#body").replaceChildren();$("#modal-title").textContent="";$("#kicker").textContent="";
  $("#view").replaceChildren();$("#nav").replaceChildren();$("#search").value="";
  $("#toast").textContent="";$("#toast").classList.remove("show");
  document.documentElement.dataset.locked="on";
  const shell=document.querySelector(".shell");if(shell)shell.inert=true;
  $("#role-gate")?.setAttribute("aria-hidden","true");
  document.body.classList.add("gate-open");$("#app-password").value="";
  window.dispatchEvent(new Event("smena:locked"));
}

function showBackupNoticeFromHash(){
  if(location.hash==="#backup-restored"){
    history.replaceState(null,"",location.pathname+location.search);page="settings";notify("Данные и настройки восстановлены.");
  }else if(location.hash==="#backup-merged"){
    history.replaceState(null,"",location.pathname+location.search);page="settings";notify("Резервная копия объединена с текущими данными.");
  }
}

const passwordForm=$("#password-form"),passwordInput=$("#app-password"),passwordError=$("#password-error"),passwordSubmit=passwordForm.querySelector("[type=submit]");
let cloud,refreshing=false,generation=0,shared={urgent:true,deadlines:true},deferred=false,recovery=false
const connectKey="smena.project.v1", connection=window.SMENA_PROJECT||JSON.parse(localStorage.getItem(connectKey)||"null")
function sayError(err){
 const message=err.message||""
 if(message.includes("SMENA_CONFLICT"))return "Данные уже изменены. Закройте форму и проверьте свежие записи."
 if(message.includes("SMENA_DENIED"))return "Доступ запрещён. Проверьте назначение роли и исполнителя."
 if(message.includes("SMENA_PENDING"))return "Ответ потерян. Дождитесь сверки операции с сервером."
 if(err.code==="23505")return "Такой номер или идентификатор уже существует."
 if(message.includes("Invalid login"))return "Проверьте почту и пароль."
 if(message.includes("sb_publishable"))return message
 if(message.includes("SMENA_UNKNOWN_TECH"))return "В копии есть неизвестный исполнитель. Проверьте состав сотрудников."
 return "Не удалось связаться с базой или применить изменения. Проверьте подключение и настройки проекта."
}
function adopt(view){
 role=view.profile.role
 shared={urgent:view.next.urgent,deadlines:view.next.deadlines}
 db=load(view.data)
 cloud.accept({...view,data:db})
 document.querySelectorAll("[data-role]").forEach(b=>b.disabled=b.dataset.role!==role)
 $("#avatar").title=view.profile.display_name+" · Выйти"
}
function statusText(message){
 const box=$("#cloud-status");box.textContent=message;box.hidden=!message
}
function disconnected(){if(appUnlocked)statusText("Связь прервана. Проверяем подключение…")}
async function refresh(){
 if(!appUnlocked||refreshing||persistenceBusy)return
 const token=generation,client=cloud
 refreshing=true
 try{
   const pending=await client.resolve();if(pending!==null)recovery=true
   if(pending===true&&$("#modal").open)$("#modal").close();const view=await client.snapshot(recovery||pending!==null)
   if(!appUnlocked||token!==generation||client!==cloud||persistenceBusy)return
   if(pending!==null){
     if(pending){$("#modal").close();notify("Сервер подтвердил операцию.")}
     else notify("Сервер не применил операцию. Можно повторить.")
   }
   if(view&&view.profile.role!==role){logoutApp();return}
   if(view&&$("#modal").open){
     deferred=true;statusText("Данные обновились. Закройте окно для синхронизации.")
     return
   }
   recovery=false;deferred=false;statusText("")
   if(view){adopt(view);render()}
 }catch(e){
   if(client!==cloud)return
   if(e.status===401||e.message==="SMENA_DENIED"){logoutApp();return}
   disconnected()
 }finally{refreshing=false}
}
$("#modal").addEventListener("close",()=>{if(deferred||recovery)setTimeout(refresh,50)})
window.addEventListener("online",()=>{
 if(appUnlocked)refresh()
 else if(cloud&&!passwordSubmit.disabled&&!passwordInput.value)activate()
})
window.addEventListener("offline",disconnected)
document.addEventListener("visibilitychange",()=>{if(!document.hidden)refresh()})
setInterval(()=>{if(!document.hidden)refresh()},20000)
async function save(kind="edit",settings){
 if(!secureKey||persistenceBusy)throw Error("Занято")
 const token=++generation
 persistenceBusy++
 try{
   if(recovery)throw Error("SMENA_PENDING")
   const view=await cloud.commit(db,kind,settings)
   if(token!==generation)throw Error("Сеанс завершён")
   if(view)adopt(view)
   else {recovery=true;statusText("Операция принята. Сверяем данные…")}
 }catch(e){
   if(e.message==="SMENA_PENDING")recovery=true
   deferred=true
   const message=sayError(e)
   setTimeout(()=>{if(appUnlocked){notify(message);if($("#modal").open){
     let error=$("#cloud-error")
     if(!error){error=document.createElement("p");error.className="backup-error";error.id="cloud-error";$("#body").prepend(error)}
     error.textContent=message
   }}},50)
   throw Error(message)
 }finally{
   persistenceBusy--
   setTimeout(refresh,200)
 }
}
async function logoutApp(){
 if(persistenceBusy){notify("Дождитесь сохранения.");return}
 generation++;const old=cloud;cloud=null
 lockApp();statusText("");passwordSubmit.disabled=true
 try{await old?.logout()}finally{location.reload()}
}
async function activate(credentials){
 passwordSubmit.disabled=true;passwordError.hidden=true
 try{
   const session=await cloud.login(credentials)
   if(!session)return
   secureKey=cloud.userId
   adopt(session.view)
   page=role==="console"?"tasks":"board";appUnlocked=true
   document.documentElement.dataset.gate="off";document.documentElement.dataset.locked="off"
   passwordInput.value=""
   window.dispatchEvent(new Event("smena:unlocked"));applyScale();showBackupNoticeFromHash();render()
   setTimeout(refresh,100);if(session.pending!==null)notify(session.pending?"Последняя операция подтверждена.":"Операция не была применена.")
 }catch(e){
   passwordError.textContent=sayError(e);passwordError.hidden=false
   passwordInput.value=""
 }finally{passwordSubmit.disabled=false;passwordSubmit.textContent="Войти"}
}
passwordForm.onsubmit=e=>{
 e.preventDefault()
 if(!cloud||passwordSubmit.disabled)return
 activate({email:$("#app-email").value.trim(),password:passwordInput.value})
}
function setupProject(config){
 cloud=smenaCloud(config.url,config.key,refresh,disconnected)
 $("#project-form").hidden=true;passwordForm.hidden=false
 activate()
}
$("#project-form").onsubmit=e=>{
 e.preventDefault()
 try{
   const config={url:$("#project-url").value.trim().replace(/\/$/,""),key:$("#project-key").value.trim()}
   setupProject(config);localStorage.setItem(connectKey,JSON.stringify(config))
 }catch(err){$("#project-error").textContent=sayError(err)}
}
if(connection){
 try{setupProject(connection)}catch(err){$("#project-error").textContent=sayError(err)}
}
$("#change-project").hidden=!!window.SMENA_PROJECT
$("#change-project").onclick=()=>{localStorage.removeItem(connectKey);logoutApp()}
document.addEventListener("keydown",event=>{
 if(event.ctrlKey&&event.altKey&&event.key.toLowerCase()==="m"){event.preventDefault();logoutApp()}
})
function download(data,name){
 const link=document.createElement("a")
 link.href=URL.createObjectURL(new Blob([JSON.stringify(data)],{type:"application/json"}))
 link.download=name+".json";link.click();setTimeout(()=>URL.revokeObjectURL(link.href),60000)
}
const legacyKeys=[SmenaSecureStore.encryptedKey,SmenaSecureStore.legacyKey]
for(const key of legacyKeys){
 const raw=localStorage.getItem(key)
 if(raw===null)continue
 const link=document.createElement("button")
 link.className="btn secondary";link.type="button"
 link.textContent=key===legacyKeys[0]?"Сохранить старую базу":"Сохранить старую базу (открытый JSON)"
 link.onclick=()=>download({format:"smena.source",version:1,raw,settings:Object.fromEntries(BACKUP_SETTINGS.map(k=>[k,localStorage.getItem(k)]))},"smena-"+key+"-"+Date.now())
 $("#local-export").append(link)
}
function backupPassword(create=false){
 $("#key-dialog label").textContent=create?"Придумайте пароль копии и сохраните его (от 10 символов)":"Пароль копии · для старых данных введите прежний пароль"
 return new Promise((resolve,reject)=>{
  const box=$("#key-dialog"),input=$("#copy-password")
  input.value="";box.returnValue=""
  box.onclose=()=>{const value=input.value;input.value="";if(box.returnValue==="ok"&&value)resolve(value);else reject(Error("Отменено."))}
  box.showModal();input.focus()
 })
}
async function decodeCopy(parsed){
 if(parsed.format==="smena.source"){
   let data=JSON.parse(parsed.raw)
   if(data.format==="smena.encrypted-data")data=await SmenaSecureStore.decodeSource(data,await backupPassword())
   return {format:BACKUP_FORMAT,version:1,data,settings:parsed.settings}
 }
 if(parsed.format!=="smena.encrypted-backup")return parsed
 return SmenaSecureStore.decryptBackup(parsed,(await SmenaSecureStore.deriveKey(await backupPassword())).key)
}
function importedSettings(value){
 return {urgent:value.settings[URGENT_TASKS_KEY]!=="off",deadlines:value.settings[DEADLINES_KEY]!=="off"}
}
async function importChecked(data,kind,settings){
 const before=db
 db=load(data)
 const canonical=rows=>mergeSignature([...rows].sort((a,b)=>a.id.localeCompare(b.id)))
 const expected=["objects","tasks","events"].map(k=>canonical(db[k]))
 try{await save(kind,settings)}catch(e){db=before;throw e}
 let check;try{check=await cloud.snapshot(true)}catch{throw Error("Запись принята, но сверка не завершена. Сохраните исходный файл и проверьте базу после подключения.")}
 const actual=load(check.data)
 if(["objects","tasks","events"].some((k,i)=>canonical(actual[k])!==expected[i])||
   settings&&(check.next.urgent!==settings.urgent||check.next.deadlines!==settings.deadlines))
   throw Error("База изменилась после записи. Сохраните исходный файл и проверьте содержимое.")
 adopt(check)
}
async function restoreBackup(value){
 validateBackup(value)
 if((db.objects.length||db.tasks.length||db.events.length)&&!confirm("Заменить общую базу для всех сотрудников? Убедитесь, что сохранена резервная копия."))throw Error("Отменено.")
 await importChecked(value.data,"replace",importedSettings(value))
 for(const k of [UI_SCALE_KEY,"smena.theme.v1","smena.sidebar.v1",ANIMATION_KEY]){
   if(value.settings[k]==null)localStorage.removeItem(k);else localStorage.setItem(k,value.settings[k])
 }
}
function mergeCountsHtml(c){
 return '<p class="backup-copy">Добавится объектов — '+c.objects+', задач — '+c.tasks+', событий — '+c.events+'. Совпадений — '+c.duplicates+'. Расхождений в объектах — '+c.conflicts+'.</p>'
}
async function applyMergedBackup(value){
 const result=mergeBackup(value)
 const first=!db.objects.length&&!db.tasks.length&&!db.events.length
 await importChecked(result.data,"merge",first?importedSettings(value):undefined)
}
function resetLocalData(){
 for(const k of [UI_SCALE_KEY,"smena.theme.v1","smena.sidebar.v1",ANIMATION_KEY])localStorage.removeItem(k)
 return cloud.logout()
}

window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(appUnlocked)render()},120)});setInterval(()=>{if(appUnlocked&&!$("#modal").open&&document.visibilityState==="visible")render()},30000);if("serviceWorker"in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
})();
