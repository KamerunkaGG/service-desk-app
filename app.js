(()=>{"use strict";
const KEY="smena.dispatch.v1",UI_SCALE_KEY="smena.uiScale.v1",SHUNT_FAULT="Подрабатывает шлейф",faults=["НРТ","ПС в тревоге","Не могут сдать под охрану",SHUNT_FAULT,"Не работает КТС брелок"],faultSummaryDefaults=["НРТ","ПС в тревоге","Не могут сдать под охрану",SHUNT_FAULT,"КТС"],results=["Заменил датчик Astra 8","Заменил датчик КРС","Заменил считыватель ключа","Заменил комплект Astra R","Заменил датчик Astra 7","Заменил датчик Astra 621","Свой вариант"];
const MAX_CARD_COLUMNS=5,CARD_COLUMN_GAP=16,TRASH_TTL=30*24*60*60*1000,LOCAL_STORAGE_ESTIMATE=5*1024*1024; let db={version:1,objects:[],tasks:[],events:[]},secureKey=null,persistenceQueue=Promise.resolve(),appUnlocked=false,uiScale=readScale(),role=localStorage.getItem("smena.role")||"console",page=role==="console"?"tasks":"board",picked=null,fromPage="directory",q="",toastTimer,resizeTimer,taskFilter="all",archiveFilter="all",archiveFrom="",archiveTo="",taskCountsByObject=new Map();
const $=s=>document.querySelector(s),esc=s=>String(s==null?"":s).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])),id=()=>crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2),now=()=>new Date().toISOString();
function normalizedContacts(o){let rows;if(Array.isArray(o.contacts))rows=o.contacts;else{rows=[];if(o.phone||o.contact)rows.push({phone:o.phone||"",name:o.contact||"",position:""});if(o.owner)rows.push({phone:"",name:o.owner,position:"Хозяйственное лицо"})}return rows.map(c=>({phone:String(c.phone||""),name:String(c.name||c.contact||""),position:String(c.position||"")})).filter(c=>c.phone||c.name||c.position).sort((a,b)=>Number(b.position.trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо")-Number(a.position.trim().toLocaleLowerCase("ru-RU")==="хозяйственное лицо"))}
function load(raw){if(arguments.length===0)return JSON.parse(JSON.stringify(db));if(raw===null||raw===undefined)return{version:1,objects:[],tasks:[],events:[]};let x=typeof raw==="string"?JSON.parse(raw):JSON.parse(JSON.stringify(raw));if(!x||x.version!==1)throw new Error("Формат локальной базы не поддерживается.");x.objects=x.objects||[];x.tasks=x.tasks||[];x.events=x.events||[];x.objects.forEach(o=>{o.contacts=normalizedContacts(o);o.aliases=o.aliases||[]});x.tasks.forEach(t=>{if(!Array.isArray(t.contactsSnapshot)){let o=x.objects.find(o=>o.id===t.objectId);t.contactsSnapshot=o?normalizedContacts(o):((t.phoneSnapshot||"")?[{phone:t.phoneSnapshot,name:"",position:""}]:[])}});let expired=new Set(x.tasks.filter(t=>t.deletedAt&&Date.now()-Date.parse(t.deletedAt)>=TRASH_TTL).map(t=>t.id));if(expired.size){x.tasks=x.tasks.filter(t=>!expired.has(t.id));x.events=x.events.filter(e=>!expired.has(e.taskId))}return x}
function save(){if(!secureKey)return Promise.reject(new Error("Приложение заблокировано."));const snapshot=JSON.parse(JSON.stringify(db)),key=secureKey,task=persistenceQueue.catch(()=>{}).then(()=>SmenaSecureStore.saveDatabase(snapshot,key));persistenceQueue=task.catch(()=>{});task.catch(()=>notify("Не удалось зашифровать или сохранить данные. Проверьте свободное место в хранилище."));return task}
function readScale(){let n=Number(localStorage.getItem(UI_SCALE_KEY));return Number.isFinite(n)&&n>0?Math.round(Math.min(2,Math.max(.5,n))*10)/10:1}
function applyScale(){let root=document.documentElement,body=document.body;root.style.zoom="";root.style.width="";body.style.zoom=String(uiScale);body.style.width="";body.style.setProperty("--sidebar-viewport-height",`${100/uiScale}dvh`);root.dataset.uiScaleReduced=uiScale<1?"true":"false"}
function changeScale(direction){uiScale=direction==="reset"?1:Math.max(.5,Math.min(2,uiScale+(direction==="up"?0.1:-0.1)));uiScale=Math.round(uiScale*10)/10;localStorage.setItem(UI_SCALE_KEY,String(uiScale));applyScale();render()}
function fmt(d){return d?new Intl.DateTimeFormat("ru-RU",{dateStyle:"medium",timeStyle:"short"}).format(new Date(d)):""}
function hrs(h){return h+" "+(h%10===1&&h%100!==11?"час":h%10>=2&&h%10<=4&&!(h%100>=12&&h%100<=14)?"часа":"часов")}
function remaining(t){if(!t.dueAt)return"Без срока";let d=new Date(t.dueAt)-Date.now();if(d<=0){d=-d;let h=Math.floor(d/36e5),m=Math.floor(d%36e5/6e4);return"Просрочена · "+(h?hrs(h):"")+(!h||m?" "+m+" мин":"")}let h=Math.floor(d/36e5),m=Math.floor(d%36e5/6e4);return"Осталось · "+(h?hrs(h):"")+(!h||m?" "+m+" мин":"")}
function late(t){return t.status!=="done"&&t.dueAt&&Date.now()>new Date(t.dueAt)}
function obj(t){return db.objects.find(o=>o.id===t.objectId)}
function rebuildTaskCountsByObject(){let counts=new Map();for(let t of db.tasks)if(!t.deletedAt)counts.set(t.objectId,(counts.get(t.objectId)||0)+1);taskCountsByObject=counts}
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
function syncAllTasksToObjects(data=db){for(const t of data.tasks){const o=data.objects.find(x=>x.id===t.objectId);if(o)syncTaskToObject(t,o,data.events)}}
function notify(s){let x=$("#toast");x.textContent=s;x.classList.add("show");clearTimeout(toastTimer);toastTimer=setTimeout(()=>x.classList.remove("show"),2700)}
function icon(name){let paths={tasks:'<rect x="4" y="4" width="16" height="16" rx="1"/><path d="M8 8h8M8 12h8M8 16h5"/>',board:'<rect x="3.5" y="4" width="17" height="16" rx="1"/><path d="M9 4v16M15 4v16"/>',archive:'<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',directory:'<path d="M4 20V5h16v15M8 9h2M14 9h2M8 13h2M14 13h2M10 20v-3h4v3"/>',settings:'<path d="M4 7h8M16 7h4M4 17h4M12 17h8"/><circle cx="14" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',search:'<circle cx="10.8" cy="10.8" r="6.5"/><path d="m16 16 4 4"/>',phone:'<path d="M7 3.8 4.7 5c-.9.5-.9 1.8-.6 2.8 1.5 5.2 5.6 9.3 10.8 10.8 1 .3 2.3.3 2.8-.6l1.2-2.3-4-2.1-1.6 1.8a13 13 0 0 1-4.8-4.8l1.8-1.6-2.1-4z"/>',plus:'<path d="M12 5v14M5 12h14"/>',list:'<path d="M6 4h9l3 3v13H6zM15 4v4h4M9 12h6M9 16h6"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',brand:'<path d="M4 7h16M4 12h11M4 17h16"/>',back:'<path d="m14 5-7 7 7 7M7 12h13"/>'};return '<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">'+(paths[name]||'')+'</svg>'}
function nav(){let items=role==="console"?[["tasks","tasks","Мои задачи"],["archive","archive","Архив"],["directory","directory","Справочник"],["settings","settings","Настройки"]]:[["board","board","Доска"],["archive","archive","Архив"],["directory","directory","Справочник"],["settings","settings","Настройки"]],active=page==="object"?"directory":page,pending=db.tasks.filter(t=>!t.deletedAt&&t.status!=="done"&&t.extension&&t.extension.status==="pending").length;$("#nav").innerHTML=items.map(x=>'<button class="nav '+(active===x[0]?"active":"")+'" data-page="'+x[0]+'">'+icon(x[1])+'<span class="navlabel">'+x[2]+'</span>'+(x[0]==="tasks"&&pending?'<span class="count pending">'+pending+"</span>":"")+"</button>").join("")}function matches(t){if(!q)return true;let o=obj(t),xs=[t.panelSnapshot,t.addressSnapshot,t.fault,...(t.contactsSnapshot||[]).flatMap(c=>[c.phone,c.name,c.position]),o&&o.panel,o&&o.address,...(o&&o.aliases||[]).map(a=>a.number)];return xs.some(x=>String(x||"").toLowerCase().includes(q.toLowerCase()))}
function rangeFor(filter){let nowDate=new Date(),start,end;if(filter==="day"){end=new Date(nowDate);end.setSeconds(0,0);start=new Date(end.getTime()-24*36e5);return{start,end:new Date(end.getTime()+1)}}let weekStart=new Date(nowDate),days=(weekStart.getDay()+6)%7;weekStart.setDate(weekStart.getDate()-days);weekStart.setHours(0,1,0,0);if(filter==="week"){start=weekStart;end=new Date(weekStart);end.setDate(end.getDate()+7);end.setHours(0,0,0,0)}else if(filter==="prevWeek"){end=new Date(weekStart);end.setHours(0,0,0,0);start=new Date(end);start.setDate(start.getDate()-7);start.setMinutes(1)}else if(filter==="month"){start=new Date(nowDate.getFullYear(),nowDate.getMonth(),1,0,1,0,0);end=new Date(nowDate.getFullYear(),nowDate.getMonth()+1,1,0,0,0,0)}else if(filter==="prevMonth"){start=new Date(nowDate.getFullYear(),nowDate.getMonth()-1,1,0,1,0,0);end=new Date(nowDate.getFullYear(),nowDate.getMonth(),1,0,0,0,0)}return{start,end}}
function customArchiveRange(){if(!archiveFrom||!archiveTo||archiveFrom>archiveTo)return null;let start=new Date(archiveFrom+"T00:00:00"),end=new Date(archiveTo+"T00:00:00");if(Number.isNaN(start.getTime())||Number.isNaN(end.getTime()))return null;end.setDate(end.getDate()+1);return{start,end}}
function archiveRangeMessage(){if(archiveFilter!=="custom")return"";if(!archiveFrom||!archiveTo)return"Укажите начало и конец периода.";if(archiveFrom>archiveTo)return"Начало периода позже окончания.";return""}
function visible(done){let ts=db.tasks.filter(t=>!t.deletedAt&&(t.status==="done")===done&&matches(t));if(done&&archiveFilter!=="all"){let range=archiveFilter==="custom"?customArchiveRange():rangeFor(archiveFilter);ts=range?ts.filter(t=>{let at=t.completedAt?new Date(t.completedAt):null;return at&&at>=range.start&&at<range.end}):[]}if(!done){if(taskFilter==="work")ts=ts.filter(t=>t.status==="work");else if(taskFilter==="overdue")ts=ts.filter(late);else if(taskFilter==="urgent")ts=ts.filter(t=>t.urgent)}return ts.sort((a,b)=>done?new Date(b.completedAt||b.createdAt)-new Date(a.completedAt||a.createdAt):(b.urgent-a.urgent)||new Date(b.createdAt)-new Date(a.createdAt))}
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
function tasksPage(){
 let all=db.tasks.filter(t=>!t.deletedAt&&t.status!=="done"&&matches(t));
 let ts=taskFilter==="work"?all.filter(t=>t.status==="work"):taskFilter==="overdue"?all.filter(late):taskFilter==="urgent"?all.filter(t=>t.urgent):all;
 let lateN=all.filter(late).length,work=all.filter(t=>t.status==="work").length,urgent=all.filter(t=>t.urgent).length;
 let filterTitle={all:"Все активные",work:"В работе",overdue:"Просроченные",urgent:"Срочные"}[taskFilter];
 let emptyTitle=taskFilter==="all"?"Задач пока нет":"Нет задач по этому фильтру";
 let emptyText=taskFilter==="all"?"Новые задачи появятся здесь.":"Попробуйте другой фильтр.";
 let newButton=role==="console"&&!q&&taskFilter==="all"?'<button class="btn" data-act="new-task">Создать задачу</button>':"";
 let columns=cardColumnCount(440,ts.length),content=ts.length?taskCards(ts,columns):empty(q?"Совпадений нет":emptyTitle,q?"Попробуйте другой адрес или номер.":emptyText,newButton);
 let independent=columns>1?" independent":"";
 return heading(role==="console"?"Задачи":"Доска",role==="console"?"Создавайте заявки и следите за выполнением.":"Текущие задачи для работы.",role==="console"?'<button class="btn" data-act="new-task">Создать задачу</button>':"")+
 '<div class="stats">'+stat("Активные",all.length,"all")+stat("В работе",work,"work")+stat("Просрочены",lateN,"overdue")+stat("Срочные",urgent,"urgent")+'</div>'+
 '<div class="section"><h2>'+(q?"Результаты поиска":filterTitle)+'</h2><span>'+ts.length+' задач</span></div>'+
 '<div class="tasks'+independent+'" style="--column-count:'+columns+'">'+content+'</div>'+foot()
}function archivePage(){let ts=visible(true),columns=cardColumnCount(440,ts.length),independent=columns>1?" independent":"",rangeMessage=archiveRangeMessage(),emptyTitle=rangeMessage?(archiveFrom&&archiveTo?"Проверьте период":"Укажите период"):"В архиве пока пусто",emptyText=rangeMessage||(q?"Совпадений нет.":"В выбранном периоде задач нет.");return heading("Архив","Завершённые задачи. История открывается по конкретному адресу.")+archiveFilters()+(rangeMessage?'<p class="archive-range-hint" role="status">'+esc(rangeMessage)+"</p>":"")+'<div class="section"><h2>'+(q?"Результаты поиска":"Завершённые задачи")+'</h2><span>'+ts.length+'</span></div><div class="tasks'+independent+'" style="--column-count:'+columns+'">'+(ts.length?taskCards(ts,columns):empty(emptyTitle,emptyText))+"</div>"+foot()}function objectCard(o){return'<article class="object '+(o.deleted?"deleted":"")+'" data-object="'+o.id+'"><h3>'+esc(o.panel)+" "+(o.deleted?pill("Удалён","latepill"):"")+"</h3><p>"+esc(o.address||"Адрес не указан")+'</p>'+(o.note?'<p class="object-note">'+esc(o.note)+'</p>':"")+'<div class="objfoot"><span>'+contactRowsHtml(normalizedContacts(o))+'<span class="object-task-count">Всего задач: '+taskCountForObject(o.id)+'</span></span><span>'+((o.aliases||[]).length?"Номеров: "+(o.aliases.length+1):"")+"</span></div></article>"}function objectCards(os,count=cardColumnCount(300,os.length)){if(count===1)return os.map(objectCard).join("");let columns=Array.from({length:count},()=>[]);os.forEach((o,index)=>columns[index%count].push(objectCard(o)));return columns.map(items=>'<div class="object-column">'+items.join("")+"</div>").join("")}
function directoryPage(){let query=q.toLocaleLowerCase("ru-RU"),exact=q?db.objects.filter(o=>[o.panel,...(o.aliases||[]).map(a=>a.number)].some(n=>String(n||"").trim().toLocaleLowerCase("ru-RU")===query)):[],os=db.objects.filter(o=>!q||exact.length?(!q||exact.some(x=>x.id===o.id)):[o.panel,o.address,o.note,...normalizedContacts(o).flatMap(c=>[c.phone,c.name,c.position]),...(o.aliases||[]).map(a=>a.number)].join(" ").toLocaleLowerCase("ru-RU").includes(query)).sort((a,b)=>a.deleted-b.deleted||a.panel.localeCompare(b.panel,"ru")),columns=cardColumnCount(300,os.length),independent=columns>1?" independent":"";return heading("Справочник","Объекты и все связанные с ними пультовые номера.",role==="console"?'<div class="heading-actions"><button class="btn" data-act="new-object">Добавить объект</button><button class="btn secondary" data-act="import-screenshot">Импорт из скриншота</button></div>':"")+(role==="tech"?'<div class="notice">Просмотр доступен. Изменять справочник может только пользователь «Пульт».</div>':"")+'<div class="section"><h2>'+(q?"Результаты поиска":"Все объекты")+'</h2><span>'+os.length+'</span></div><div class="objects'+independent+'" style="--column-count:'+columns+'">'+(os.length?objectCards(os,columns):empty(q?"Ничего не найдено":"Справочник пуст","Здесь собраны объекты и контакты."))+"</div>"+foot()}function eventHtml(e){let o=db.objects.find(x=>x.id===e.objectId);return '<div class="event"><div class="track"><i class="dot"></i></div><div class="eventcopy">'+esc(e.text)+'<time>'+esc(o?(o.address+" · "+fmt(e.at)):fmt(e.at))+'</time></div></div>'}
function taskEventRow(e){return '<div class="event"><div class="track"><i class="dot"></i></div><div class="eventcopy">'+esc(e.text)+'<time>'+esc(fmt(e.at))+'</time></div></div>'}
function objectTaskHtml(t){let status=t.status==="done"?"Завершена":"В работе",cls=t.status==="done"?"donepill":"workpill",o=obj(t),history=t.panelHistory||[t.panelSnapshot],panel=o&&o.panel||t.panelSnapshot;return '<article class="history-task"><div class="history-head"><div><time>'+esc(fmt(t.createdAt))+'</time><h3>'+esc(t.fault)+(t.urgent&&t.status!=="done"?" · Срочно":"")+'</h3></div>'+((t.status==="new")?"":pill(status,cls))+'</div><div class="history-meta"><span>Пультовый № '+esc(panel)+'</span>'+(history.length>1?'<span>Номера задачи '+history.map(esc).join(" → ")+'</span>':"")+'<span>Создана '+esc(fmt(t.createdAt))+'</span>'+(t.completedAt?'<span>Завершена '+esc(fmt(t.completedAt))+'</span>':"")+'</div>'+(t.status==="done"?'<div class="history-result"><strong>Выполнено:</strong> '+esc(t.result||"Не указано")+(t.comment?'<div class="history-comment">'+esc(t.comment)+'</div>':"")+'</div>':"")+'<div class="history-action"><button class="btn small secondary" data-act="details" data-id="'+t.id+'">Подробнее о задаче</button></div></article>'}
function detail(label,value){return '<div class="detail"><div class="dlabel">'+label+'</div><div class="dvalue">'+esc(value)+'</div></div>'}function contactDetail(label,rows){return '<div class="detail"><div class="dlabel">'+label+'</div><div class="dvalue">'+(rows&&rows.length?contactRowsHtml(rows):"Не указаны")+'</div></div>'}
function objectPage(){let o=db.objects.find(x=>x.id===picked);if(!o){page="directory";return directoryPage()}let ts=db.tasks.filter(t=>t.objectId===o.id&&!t.deletedAt).sort((a,b)=>new Date(a.createdAt)-new Date(b.createdAt)),changes=db.events.filter(e=>e.objectId===o.id&&!e.taskId).sort((a,b)=>new Date(a.at)-new Date(b.at)),nums=[o.panel,...(o.aliases||[]).map(a=>a.number)],done=ts.filter(t=>t.status==="done"),contacts=normalizedContacts(o);return '<button class="btn secondary back-action" data-act="back">'+icon("back")+'Назад</button>'+heading("Карточка объекта",esc(o.address||"Адрес не указан"),role==="console"?'<button class="btn secondary" data-act="edit-object" data-id="'+o.id+'">Редактировать</button>':"")+(o.deleted?'<div class="notice">Запись удалена из справочника; история сохранена.</div>':"")+'<div class="summary"><div><strong>'+esc(o.panel)+'</strong><span>Текущий номер</span></div><div><strong>'+contacts.length+'</strong><span>Контактов</span></div><div><strong>'+done.length+'</strong><span>Завершённых задач</span></div></div><div class="notice">Текущий и прежние номера: '+nums.map(esc).join(" · ")+'</div>'+contactDetail("Контакты",contacts)+detail("Примечание",o.note||"Не указано")+'<div class="section"><h2>Сводка неисправностей</h2><span>По всем номерам</span></div><div class="summary">'+[...new Set([...faultSummaryDefaults,...ts.map(t=>faultSummaryCategory(t.fault)).filter(Boolean)])].map(f=>'<div><strong>'+ts.filter(t=>faultSummaryCategory(t.fault)===f).length+'</strong><span class="fault-summary-label">'+esc(f)+'</span></div>').join("")+'</div><div class="section"><h2>Хронология по адресу</h2><span>'+ts.length+' задач</span></div>'+(ts.length?'<div class="history-list">'+ts.map(objectTaskHtml).join("")+'</div>':empty("История пока пуста","Создание и выполнение задач появятся здесь."))+(changes.length?'<details class="fold"><summary>Изменения карточки объекта · '+changes.length+'</summary><div class="timeline">'+changes.map(eventHtml).join("")+'</div></details>':"")+foot()}// Full local backup. Only keys belonging to this application are transferred.
const BACKUP_FORMAT="smena.local-backup",BACKUP_VERSION=1;
const ANIMATION_KEY="smena.animations.v1",URGENT_TASKS_KEY="smena.urgentTasks.v1",DEADLINES_KEY="smena.deadlines.v1";const OPTIONAL_BACKUP_SETTINGS=new Set([ANIMATION_KEY,URGENT_TASKS_KEY,DEADLINES_KEY]);const BACKUP_SETTINGS=["smena.role","smena.theme.v1",UI_SCALE_KEY,"smena.sidebar.v1",ANIMATION_KEY,URGENT_TASKS_KEY,DEADLINES_KEY];
const BACKUP_LIMIT=32*1024*1024;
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
    data:JSON.parse(JSON.stringify(db)),settings:Object.fromEntries(BACKUP_SETTINGS.map(k=>[k,localStorage.getItem(k)]))});
}
async function exportBackup(){
  try{
    const value=makeBackup(),protectedValue=await SmenaSecureStore.encryptBackup(value,secureKey);
    const blob=new Blob(["\uFEFF"+JSON.stringify(protectedValue,null,2)],{type:"application/json;charset=utf-8"});
    const url=URL.createObjectURL(blob),a=document.createElement("a");
    a.href=url;a.download="smena-backup-"+value.exportedAt.replace(/[:.]/g,"-")+".json";
    document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
    notify("Зашифрованная резервная копия подготовлена.");
  }catch(e){notify("Не удалось экспортировать данные: "+e.message);}
}
async function restoreBackup(value){
  validateBackup(value);
  await persistenceQueue.catch(()=>{});
  const oldSettings=Object.fromEntries(BACKUP_SETTINGS.map(k=>[k,localStorage.getItem(k)])),oldDb=JSON.parse(JSON.stringify(db));
  const write=(k,v)=>v===null?localStorage.removeItem(k):localStorage.setItem(k,v);
  try{
    for(const k of BACKUP_SETTINGS)localStorage.removeItem(k);
    for(const k of BACKUP_SETTINGS)write(k,Object.prototype.hasOwnProperty.call(value.settings,k)?value.settings[k]:null);
    db=JSON.parse(JSON.stringify(value.data));
    await save();
  }catch(e){
    db=oldDb;
    try{for(const k of BACKUP_SETTINGS){if(oldSettings[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,oldSettings[k])}await save()}
    catch{backupError("Не удалось восстановить резервную копию. Текущая база сохранена, но проверьте настройки и свободное место.")}
    backupError("Не удалось восстановить резервную копию. Прежняя база сохранена.");
  }
}function backupDialog(){
  modal("Импорт и экспорт","ЛОКАЛЬНЫЕ ДАННЫЕ",'<div class="backup-dialog"><p class="backup-copy">Резервная копия шифруется тем же паролем входа и подходит для переноса на другое устройство.</p><div class="backup-actions"><button type="button" class="btn" id="backup-export">Экспортировать данные</button><button type="button" class="btn secondary" id="backup-import">Заменить данные из копии</button><button type="button" class="btn secondary" id="backup-merge">Объединить с текущими</button></div><input type="file" id="backup-file" accept=".json,application/json" hidden><p class="hint">Файл может содержать адреса и телефоны. Храните его в безопасном месте.</p><p id="backup-error" class="backup-error" role="alert" hidden></p></div>');
  const input=$("#backup-file"),error=$("#backup-error"),pick=$("#backup-import"),mergePick=$("#backup-merge");
  $("#backup-export").onclick=()=>exportBackup();
  pick.onclick=()=>{input.value="";input.dataset.mode="replace";error.hidden=true;input.click();};mergePick.onclick=()=>{input.value="";input.dataset.mode="merge";error.hidden=true;input.click();};
  input.onchange=async()=>{
    const file=input.files[0];if(!file)return;
    error.hidden=true;pick.disabled=true;
    try{
      if(file.size>BACKUP_LIMIT)backupError("Файл слишком большой (максимум 32 МБ).");
      let parsed;try{parsed=JSON.parse((await file.text()).replace(/^\uFEFF/,""));}catch{backupError("Файл не является корректным JSON.");}
      const value=await SmenaSecureStore.decryptBackup(parsed,secureKey);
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
  modal("Объединить резервную копию?","ПРЕДВАРИТЕЛЬНЫЙ ПРОСМОТР",'<div class="backup-dialog"><p class="backup-copy backup-filename">Файл: <strong>'+esc(filename)+'</strong></p>'+mergeCountsHtml(c)+'<div class="notice backup-warning">Текущие записи сохранятся. Новые задачи и события добавятся. Повторяющиеся записи с одинаковым содержимым будут пропущены. Совпавшие объекты объединятся по пультовому номеру и прежним номерам. Задачи с тем же идентификатором, но различающимися данными, сохранятся отдельными записями.</div><p id="merge-error" class="backup-error" role="alert" hidden></p><div class="formactions"><button type="button" class="btn secondary" id="merge-cancel">Отмена</button><button type="button" class="btn" id="merge-confirm">Объединить данные</button></div></div>');
  $("#merge-cancel").onclick=backupDialog;
  $("#merge-confirm").onclick=async()=>{let b=$("#merge-confirm"),e=$("#merge-error");b.disabled=true;try{await applyMergedBackup(value);history.replaceState(null,"",location.pathname+location.search+"#backup-merged");location.reload();}catch(err){e.textContent=err.message;b.disabled=false}}
}function deleteTaskButton(t,small=false){return '<button type="button" class="btn '+(small?'small ':'')+'danger" data-act="trash-task" data-id="'+esc(t.id)+'">В корзину</button>'}
 function deleteTaskDialog(t){if(role!=="console")return;modal("Переместить задачу в корзину?","СРОК ХРАНЕНИЯ · 30 ДНЕЙ",'<div class="backup-dialog">'+detail("Пультовый номер",t.panelSnapshot)+detail("Адрес",t.addressSnapshot)+detail("Неисправность",t.fault)+'<div class="notice backup-warning">Задача и её история будут сохранены в корзине на 30 дней. За это время её можно восстановить. После срока данные удалятся автоматически.</div><div class="formactions"><button type="button" class="btn secondary" id="trash-cancel">Отмена</button><button type="button" class="btn danger" id="trash-confirm">Переместить в корзину</button></div></div>');$("#trash-cancel").onclick=close;$("#trash-confirm").onclick=async()=>{let latest=load(),target=latest.tasks.find(x=>x.id===t.id);if(!target||target.deletedAt){db=latest;close();render();notify("Задача уже отсутствует в активном списке.");return}let deletedAt=target.deletedAt,events=latest.events.slice();target.deletedAt=now();db=latest;event(target.objectId,"Задача перемещена в корзину на 30 дней",target.id);try{await save()}catch{if(deletedAt===undefined)delete target.deletedAt;else target.deletedAt=deletedAt;latest.events=events;db=latest;notify("Не удалось сохранить изменение. Проверьте свободное место в браузере.");return}close();render();notify("Задача перемещена в корзину на 30 дней.")}}
async function resetLocalData(){
  await persistenceQueue.catch(()=>{});
  // Clear only this app's database and saved preferences.
  // Do not call localStorage.clear(): other apps may share this origin.
  const old=Object.fromEntries(BACKUP_SETTINGS.map(k=>[k,localStorage.getItem(k)])),oldEncrypted=localStorage.getItem(SmenaSecureStore.encryptedKey),oldLegacy=localStorage.getItem(KEY);
  try{
    for(const k of BACKUP_SETTINGS)localStorage.removeItem(k);
    localStorage.removeItem(KEY);localStorage.removeItem(SmenaSecureStore.encryptedKey);
  }catch(e){
    try{for(const k of BACKUP_SETTINGS){if(old[k]===null)localStorage.removeItem(k);else localStorage.setItem(k,old[k]);}if(oldEncrypted!==null)localStorage.setItem(SmenaSecureStore.encryptedKey,oldEncrypted);if(oldLegacy!==null)localStorage.setItem(KEY,oldLegacy);}
    catch{throw new Error("Не удалось удалить данные и восстановить часть настроек. Проверьте хранилище браузера.");}
    throw new Error("Не удалось выполнить сброс. Прежняя база сохранена.");
  }
  db={version:1,objects:[],tasks:[],events:[]};
}
function resetDialog(){
  if(role!=="console")return;
  modal("Полный сброс приложения","БЕЗВОЗВРАТНОЕ УДАЛЕНИЕ",'<div class="backup-dialog"><p class="backup-copy">Будут удалены все локальные данные приложения и возвращены исходные настройки.</p>'+backupCounts(db)+'<div class="notice destructive-warning">Будут удалены все задачи, архив, объекты, контакты, номера и история. Сбросятся выбранная роль, тема, масштаб и боковое меню. Приложение откроется как при первом запуске. Закройте другие вкладки приложения перед сбросом.</div><p class="backup-copy">Рекомендуем сначала скачать резервную копию. С её помощью можно будет восстановить данные позднее.</p><button type="button" class="btn secondary" id="reset-backup">Сохранить резервную копию</button><p id="reset-error" class="backup-error" role="alert" hidden></p><div class="formactions destructive-actions"><button type="button" class="btn secondary" id="reset-cancel">Отмена</button><button type="button" class="btn danger" id="reset-confirm">Удалить всё навсегда</button></div></div>');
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
 function purgeExpiredTrash(){let expired=new Set(db.tasks.filter(t=>t.deletedAt&&Date.now()-Date.parse(t.deletedAt)>=TRASH_TTL).map(t=>t.id));if(!expired.size)return 0;db.tasks=db.tasks.filter(t=>!expired.has(t.id));db.events=db.events.filter(e=>!expired.has(e.taskId));save();return expired.size}
 function restoreTrashTask(taskId){if(role!=="console")return;let latest=load(),target=latest.tasks.find(x=>x.id===taskId&&x.deletedAt);if(!target)return;let deletedAt=target.deletedAt,events=latest.events.slice();target.deletedAt=null;db=latest;event(target.objectId,"Задача восстановлена из корзины",target.id);save().then(()=>{render();trashDialog();notify("Задача восстановлена.")}).catch(()=>{target.deletedAt=deletedAt;latest.events=events;db=latest;notify("Не удалось сохранить изменение. Проверьте свободное место в браузере.")})}
 function permanentDeleteTrashTask(taskId){if(role!=="console")return;let latest=load(),target=latest.tasks.find(x=>x.id===taskId&&x.deletedAt);if(!target)return;if(!confirm("Удалить задачу и всю её историю навсегда? Это действие нельзя отменить."))return;db={...latest,tasks:latest.tasks.filter(x=>x.id!==taskId),events:latest.events.filter(e=>e.taskId!==taskId)};save().then(()=>{render();trashDialog();notify("Задача удалена окончательно.")}).catch(()=>{db=latest;notify("Не удалось сохранить изменение. Проверьте свободное место в браузере.")})}
function trashDialog(){if(role!=="console")return;purgeExpiredTrash();let rows=allTrash(),body=rows.length?'<div class="trash-list">'+rows.map(t=>{let until=Date.parse(t.deletedAt)+TRASH_TTL,days=Math.max(0,Math.ceil((until-Date.now())/86400000));return '<article class="trash-item"><div><strong>'+esc(t.panelSnapshot)+' · '+esc(t.fault)+'</strong><p>'+esc(t.addressSnapshot)+'</p><small>Удалена '+esc(fmt(t.deletedAt))+' · окончательное удаление через '+days+' дн.</small></div><div class="trash-actions"><button class="btn small secondary" data-act="trash-restore" data-id="'+esc(t.id)+'">Восстановить</button><button class="btn small danger" data-act="trash-delete" data-id="'+esc(t.id)+'">Удалить навсегда</button></div></article>'}).join('')+'</div>':empty("Корзина пуста","Удалённые задачи будут храниться здесь 30 дней.");modal("Корзина","ХРАНЕНИЕ · 30 ДНЕЙ",'<div class="backup-dialog">'+body+'<div class="formactions"><button class="btn secondary" id="trash-close">Закрыть</button></div></div>');$("#trash-close").onclick=close}
function storageUsage(){let origin=0,app=0;for(let i=0;i<localStorage.length;i++){let k=localStorage.key(i)||"",v=localStorage.getItem(k)||"",bytes=(k.length+v.length)*2;origin+=bytes;if(k.startsWith("smena."))app+=bytes}return{origin,app,percent:Math.min(100,origin/LOCAL_STORAGE_ESTIMATE*100)}}
function formatBytes(n){if(n<1024)return n+" Б";if(n<1024*1024)return (n/1024).toFixed(1)+" КБ";return (n/1024/1024).toFixed(2)+" МБ"}
function maybeWarnStorage(){const key="smena.storageWarning.v1",x=storageUsage();if(x.percent<70){try{localStorage.removeItem(key)}catch{}window.__smenaStorageWarned=false;return}if(x.percent<85||window.__smenaStorageWarned||localStorage.getItem(key)==="85")return;window.__smenaStorageWarned=true;try{localStorage.setItem(key,"85")}catch{}notify("Хранилище почти заполнено. Сохраните резервную копию в настройках.")}
function storagePanel(){let x=storageUsage(),percent=Math.round(x.percent*10)/10,labelPercent=percent.toLocaleString("ru-RU",{maximumFractionDigits:1}),warn=x.percent>=85?"Осталось мало места. Скачайте резервную копию.":x.percent>=70?"Хранилище заметно заполнено. Рекомендуем сохранить резервную копию.":"Локальные данные считаются по размеру ключей и значений браузера.";return '<section class="scale-panel storage-panel" aria-labelledby="storage-heading"><div class="scale-copy"><h2 id="storage-heading">Хранилище этого браузера</h2><p>Данные приложения · '+formatBytes(x.app)+' · всё хранилище сайта · '+formatBytes(x.origin)+'</p></div><div class="storage-meter" role="meter" aria-label="Примерная заполненность localStorage" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+percent+'"><span style="width:'+percent+'%"></span></div><p class="storage-caption">'+labelPercent+'% от ориентировочных 5 МиБ · '+esc(warn)+'</p><p class="storage-footnote">Точный предел localStorage браузер не сообщает. Фактический лимит зависит от браузера и устройства. Полоса показывает приблизительную оценку, а не гарантированный объём.</p></section>'}
function animationsEnabled(){return localStorage.getItem(ANIMATION_KEY)!=="off"}
function featureEnabled(key){return localStorage.getItem(key)!=="off"}
function urgentTasksEnabled(){return featureEnabled(URGENT_TASKS_KEY)}
function deadlinesEnabled(){return featureEnabled(DEADLINES_KEY)}
function setFeatureEnabled(key,enabled){if(key!==URGENT_TASKS_KEY&&key!==DEADLINES_KEY)return;try{localStorage.setItem(key,enabled?"on":"off")}catch{notify("Не удалось сохранить настройку.");render();return}render()}
function setAnimationsEnabled(enabled){try{localStorage.setItem(ANIMATION_KEY,enabled?"on":"off")}catch{notify("Не удалось сохранить настройку анимации.");return}render()}
function objectMatchKey(o){return new Set([o.panel,...(o.aliases||[]).map(a=>a.number)].filter(Boolean).map(x=>String(x).trim().toLocaleLowerCase("ru-RU")))}
function stableMergeValue(value){if(Array.isArray(value))return value.map(stableMergeValue);if(value&&typeof value==="object"){let out={};for(const key of Object.keys(value).sort()){const item=value[key];if(item===undefined||item===null&&["deletedAt","dueAt","takenAt","completedAt","phoneSnapshot","result","comment","extension"].includes(key))continue;out[key]=stableMergeValue(item)}return out}return value}
function mergeSignature(value){return JSON.stringify(stableMergeValue(value))}
function mergeTaskForImport(source,incomingObjects,objectMap,resolvedObjects){const task=JSON.parse(JSON.stringify(source));task.objectId=objectMap.get(task.objectId)||task.objectId;if(!Array.isArray(task.contactsSnapshot)){const sourceObject=incomingObjects.find(o=>o.id===source.objectId);task.contactsSnapshot=sourceObject?normalizedContacts(sourceObject):((task.phoneSnapshot||"")?[{phone:task.phoneSnapshot,name:"",position:""}]:[])}const object=resolvedObjects.find(o=>o.id===task.objectId),transitions=object?syncTaskToObject(task,object,null):[];return{task,transitions}}
function mergeBackup(value){
 validateBackup(value);const current=load(),incoming=value.data,objects=current.objects.map(x=>JSON.parse(JSON.stringify(x))),tasks=current.tasks.map(x=>JSON.parse(JSON.stringify(x))),events=current.events.map(x=>JSON.parse(JSON.stringify(x))),objectMap=new Map(),existingById=new Map(objects.map(o=>[o.id,o]));let mergedObjects=0,addedObjects=0,addedTasks=0,addedEvents=0,duplicates=0,conflicts=0;
 for(const source of incoming.objects){let target=existingById.get(source.id);if(!target){const keys=objectMatchKey(source);target=objects.find(o=>[...objectMatchKey(o)].some(k=>keys.has(k)))}if(!target){target=JSON.parse(JSON.stringify(source));if(existingById.has(target.id))target.id=id();objects.push(target);existingById.set(target.id,target);addedObjects++;}else{mergedObjects++;if(target.address&&source.address&&target.address!==source.address)conflicts++;if(target.panel&&source.panel&&target.panel!==source.panel){let aliases=target.aliases||[];if(!aliases.some(a=>a.number===source.panel))aliases.push({number:source.panel,from:now(),to:now()});target.aliases=aliases;conflicts++;}if(!target.address)target.address=source.address;if(!target.panel)target.panel=source.panel;if(!target.note)target.note=source.note;let aliases=[...(target.aliases||[]),...(source.aliases||[])];target.aliases=aliases.filter((a,i)=>a&&a.number&&aliases.findIndex(x=>x.number===a.number)===i);let priorContacts=normalizedContacts(target),contacts=[...priorContacts,...normalizedContacts(source)],seen=new Set();target.contacts=contacts.filter(c=>{let k=mergeSignature(c);if(seen.has(k))return false;seen.add(k);return true});for(const c of target.contacts)if(!priorContacts.some(x=>mergeSignature(x)===mergeSignature(c))){events.unshift({id:id(),objectId:target.id,text:"Контакт добавлен при объединении: "+contactText(c),taskId:null,at:now()});addedEvents++}}objectMap.set(source.id,target.id)}
  const taskMap=new Map(),existingTasks=new Map(tasks.map(t=>[t.id,t]));for(const source of incoming.tasks){const prepared=mergeTaskForImport(source,incoming.objects,objectMap,objects),copy=prepared.task,target=existingTasks.get(source.id);if(target){if(mergeSignature(target)===mergeSignature(copy)){taskMap.set(source.id,target.id);duplicates++;continue}copy.id=id();tasks.push(copy);existingTasks.set(copy.id,copy);taskMap.set(source.id,copy.id);recordPanelTransitions(copy,prepared.transitions,events);addedEvents+=prepared.transitions.length;addedTasks++;conflicts++}else{tasks.push(copy);existingTasks.set(copy.id,copy);taskMap.set(source.id,copy.id);recordPanelTransitions(copy,prepared.transitions,events);addedEvents+=prepared.transitions.length;addedTasks++}}
 const existingEvents=new Map(events.map(e=>[e.id,e]));for(const source of incoming.events){let copy=JSON.parse(JSON.stringify(source));copy.objectId=objectMap.get(copy.objectId)||copy.objectId;if(copy.taskId)copy.taskId=taskMap.get(copy.taskId)||copy.taskId;const target=existingEvents.get(copy.id);if(target){if(mergeSignature(target)===mergeSignature(copy)){duplicates++;continue}copy.id=id();conflicts++}events.push(copy);existingEvents.set(copy.id,copy);addedEvents++}
 const count={objects:addedObjects,tasks:addedTasks,events:addedEvents,mergedObjects,duplicates,conflicts};return{data:{...current,objects,tasks,events},count}
}
async function applyMergedBackup(value){
  const result=mergeBackup(value),oldDb=JSON.parse(JSON.stringify(db));
  try{db=result.data;syncAllTasksToObjects();await save();return result.count}
  catch(e){db=oldDb;try{await save()}catch{}backupError("Не удалось объединить данные. Текущая база сохранена. Возможно, не хватает места.")}
}function settingsFeaturePanel(id,title,description,key,label,enabled){return '<section class="scale-panel backup-panel" aria-labelledby="'+id+'"><div class="scale-copy"><h2 id="'+id+'">'+title+'</h2><p>'+description+'</p></div><label class="check motion-toggle"><input type="checkbox" data-feature-toggle="'+key+'" '+(enabled?'checked':'')+'><span>'+label+'</span></label></section>'}
function settingsTaskOptions(){return role==="console"?settingsFeaturePanel("urgent-heading","Срочные задачи","Если выключить, в новых задачах нельзя будет включить срочность. Уже созданные задачи сохраняются. Срок 3 часа доступен, когда включён выбор сроков.",URGENT_TASKS_KEY,"Разрешить срочные задачи",urgentTasksEnabled())+settingsFeaturePanel("deadlines-heading","Срок выполнения","Если выключить, новые задачи при создании всегда будут без срока. Сроки уже созданных задач сохраняются.",DEADLINES_KEY,"Разрешить выбор срока выполнения",deadlinesEnabled()):""}
function settingsPage(){return heading("Настройки","Управляйте интерфейсом и локальными данными.")+'<section class="scale-panel backup-panel" aria-labelledby="security-heading"><div class="scale-copy"><h2 id="security-heading">Сеанс приложения</h2><p>Чтобы снова запросить пароль и выбрать роль, завершите сеанс. Сочетание Ctrl+Alt+M тоже выполняет выход.</p></div><button type="button" class="btn secondary backup-open" data-act="logout-app">Выйти</button></section>'+settingsTaskOptions()+storagePanel()+'<section class="scale-panel backup-panel" aria-labelledby="motion-heading"><div class="scale-copy"><h2 id="motion-heading">Анимация карточек</h2><p>Подсветка задачи в работе сохраняется и при отключённой анимации.</p></div><label class="check motion-toggle"><input type="checkbox" data-animation-toggle '+(animationsEnabled()?"checked":"")+'><span>Показывать движущуюся подсветку</span></label></section>'+'<section class="scale-panel" aria-labelledby="scale-heading"><div class="scale-copy"><h2 id="scale-heading">Масштаб интерфейса</h2><p>Шаг 10% · диапазон 50–200%</p></div><div class="scale-controls" role="group" aria-label="Масштаб интерфейса"><button type="button" class="btn secondary scale-button" data-scale="down" aria-label="Уменьшить масштаб на 10%" '+(uiScale<=.5?"disabled":"")+'>−</button><output class="scale-value" aria-live="polite">'+Math.round(uiScale*100)+'%</output><button type="button" class="btn secondary scale-button" data-scale="up" aria-label="Увеличить масштаб на 10%" '+(uiScale>=2?"disabled":"")+'>+</button></div><button type="button" class="btn small secondary scale-reset" data-scale="reset" '+(uiScale===1?"disabled":"")+'>Сбросить</button></section><section class="scale-panel backup-panel" aria-labelledby="backup-heading"><div class="scale-copy"><h2 id="backup-heading">Резервная копия</h2><p>Все данные и настройки в одном файле.</p></div><button type="button" class="btn secondary backup-open" data-act="backup">Импорт и экспорт</button></section>'+(role==="console"?'<section class="scale-panel backup-panel" aria-labelledby="trash-heading"><div class="scale-copy"><h2 id="trash-heading">Корзина</h2><p>Задачи хранятся здесь 30 дней. Сейчас в корзине '+allTrash().length+'.</p></div><button type="button" class="btn secondary backup-open" data-act="open-trash">Открыть корзину</button></section><section class="scale-panel backup-panel reset-panel" aria-labelledby="reset-heading"><div class="scale-copy"><h2 id="reset-heading">Полный сброс</h2><p>Удалить все данные и вернуть исходные настройки.</p></div><button type="button" class="btn danger backup-open" data-act="reset-all">Сбросить приложение</button></section>':"")+foot()}function render(){purgeExpiredTrash();rebuildTaskCountsByObject();nav();document.querySelectorAll(".role").forEach(b=>b.classList.toggle("on",b.dataset.role===role));$("#avatar").textContent=role==="console"?"П":"Т";$("#title").textContent=page==="settings"?"Настройки":page==="archive"?"Архив":page==="directory"?"Справочник":page==="object"?"Объект":role==="console"?"Задачи":"Доска";$("#view").innerHTML=page==="settings"?settingsPage():page==="archive"?archivePage():page==="directory"?directoryPage():page==="object"?objectPage():tasksPage();syncWorkComets();maybeWarnStorage()}function syncWorkComets(){document.documentElement.dataset.workAnimation=animationsEnabled()?"on":"off";if(!animationsEnabled()){document.querySelectorAll(".comet-ring").forEach(x=>x.remove());return}window.__smenaCometEpoch??=performance.now();const epoch=window.__smenaCometEpoch,speed=360;function pointAt(s,w,h,r){let top=w-2*r,side=h-2*r,arc=Math.PI*r/2,L=2*(top+side)+4*arc;s=(s%L+L)%L;if(s<top)return{x:r+s,y:0,L};s-=top;if(s<arc){let a=-Math.PI/2+s/r;return{x:w-r+r*Math.cos(a),y:r+r*Math.sin(a),L}}s-=arc;if(s<side)return{x:w,y:r+s,L};s-=side;if(s<arc){let a=s/r;return{x:w-r+r*Math.cos(a),y:h-r+r*Math.sin(a),L}}s-=arc;if(s<top)return{x:w-r-s,y:h,L};s-=top;if(s<arc){let a=Math.PI/2+s/r;return{x:r+r*Math.cos(a),y:h-r+r*Math.sin(a),L}}s-=arc;if(s<side)return{x:0,y:h-r-s,L};s-=side;let a=Math.PI+s/r;return{x:r+r*Math.cos(a),y:r+r*Math.sin(a),L}}document.querySelectorAll(".task.work").forEach(card=>{let w=card.clientWidth,h=card.clientHeight,r=Math.min(18,h/2),probe=pointAt(0,w,h,r),L=probe.L;let ring=card.querySelector(":scope > .comet-ring");if(!ring){ring=document.createElement("span");ring.className="comet-ring";ring.setAttribute("aria-hidden","true");card.append(ring)}function frame(now){if(!card.isConnected)return;let d=(L-((now-epoch)*speed/1000%L)+L)%L,head=pointAt(d,w,h,r),tail=pointAt(d+348,w,h,r),theta=(Math.atan2(head.x-w/2,-(head.y-h/2))*180/Math.PI+360)%360,tailTheta=(Math.atan2(tail.x-w/2,-(tail.y-h/2))*180/Math.PI+360)%360,span=(tailTheta-theta+360)%360;ring.style.setProperty("--work-comet-angle",`${theta}deg`);ring.style.setProperty("--work-comet-span",`${span}deg`);ring.style.setProperty("--work-comet-fade-1",`${span*.06}deg`);ring.style.setProperty("--work-comet-fade-2",`${span*.28}deg`);ring.style.setProperty("--work-comet-fade-3",`${span*.62}deg`);ring.style.setProperty("--work-comet-fade-4",`${span*.94}deg`);requestAnimationFrame(frame)}frame(performance.now())})}function modal(title,kicker,html){let dlg=$("#modal");if(dlg.open)dlg.close();$("#modal-title").textContent=title;$("#kicker").textContent=kicker;$("#body").innerHTML=html.replace(/<button\b(?=[^>]*data-act="close")[^>]*>[\s\S]*?<\/button>/gi,"");dlg.showModal()}
function close(){if($("#modal").open)$("#modal").close()}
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
function taskForm(){
  const allowUrgent=urgentTasksEnabled(),allowDeadlines=deadlinesEnabled();
  const deadlineFields=allowDeadlines?'<div class="field"><label>Срок выполнения</label>'+durations("none",true)+'</div><div class="field custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div>':"";
  const urgentDeadline=allowDeadlines?'<div class="check urgent-deadline" hidden><input id="urgent3" name="urgent3" type="checkbox"><label for="urgent3">Установить срок 3 часа</label></div>':"";
  const urgencyFields=allowUrgent?'<div class="field full"><div class="check"><input id="urgent" name="urgent" type="checkbox"><label for="urgent">Срочная задача</label></div>'+urgentDeadline+'</div>':"";
  modal("Новая задача","СОЗДАНИЕ ЗАДАЧИ",'<form id="taskform"><div class="form">'+field("Пультовый номер","panel","","text",'required list="panel-list" autocomplete="off"')+'<datalist id="panel-list">'+db.objects.filter(o=>!o.deleted).map(o=>'<option value="'+esc(o.panel)+'">').join("")+"</datalist>"+field("Адрес","address","","text","required")+noteField("objectNote","task-object-note","Примечание для справочника","","task-object-note")+'<div id="taskcontacts">'+contactFields([]).replace('class="field full"','class="field full"')+'</div>'+faultFields()+deadlineFields+urgencyFields+'</div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Создать задачу</button></div></form>');
  let f=$("#taskform");bindContactRows(f);bindFaultFields(f);let noteBox=f.querySelector(".task-object-note"),noteInput=f.elements.objectNote,autoObjectId=null;
  f.elements.panel.addEventListener("input",()=>{let o=findNumber(f.elements.panel.value.trim());if(o){f.elements.address.value=o.address||"";let c=normalizedContacts(o);$("#taskcontacts").innerHTML=contactFields(c);bindContactRows(f);noteBox.hidden=true;noteInput.disabled=true;noteInput.value="";autoObjectId=o.id}else{noteBox.hidden=false;noteInput.disabled=false;if(autoObjectId){let previous=db.objects.find(item=>item.id===autoObjectId);if(previous&&f.elements.address.value===(previous.address||""))f.elements.address.value="";$("#taskcontacts").innerHTML=contactFields([]);bindContactRows(f);autoObjectId=null}}});
  if(allowDeadlines)customDuration(f);
  if(allowUrgent&&allowDeadlines)f.elements.urgent.addEventListener("change",()=>f.querySelector(".urgent-deadline").hidden=!f.elements.urgent.checked);
  f.addEventListener("submit",e=>{
    e.preventDefault();
    let n=f.elements.panel.value.trim(),a=f.elements.address.value.trim(),useDeadline=allowDeadlines&&deadlinesEnabled(),useUrgent=allowUrgent&&urgentTasksEnabled();
    let d=useDeadline?f.elements.duration.value:"none",h=!useDeadline||d==="none"?null:d==="custom"?Number(f.elements.custom.value):Number(d),contacts=readContactFields(f),fault=readFault(f);
    if(!fault){notify(f.elements.fault.value===SHUNT_FAULT?"Выберите номер шлейфа или свой вариант.":"Введите неисправность.");return}
    if(!n||!a||useDeadline&&d==="custom"&&(!h||h<1)){notify("Проверьте номер, адрес и срок.");return}
    let o=findNumber(n);
    if(!o){o={id:id(),panel:n,address:a,note:f.elements.objectNote.value.trim(),contacts:contacts,aliases:[],deleted:false};db.objects.push(o);event(o.id,"Объект добавлен в справочник")}
    else{if(o.deleted){o.deleted=false;event(o.id,"Объект восстановлен в справочнике")}if(o.address!==a){event(o.id,"Адрес изменён: "+(o.address||"—")+" → "+a);o.address=a}if(JSON.stringify(normalizedContacts(o))!==JSON.stringify(contacts)){recordContactChanges(o.id,normalizedContacts(o),contacts);o.contacts=contacts}}
    o.contacts=contacts;
    let urgent=useUrgent&&!!f.elements.urgent?.checked,three=urgent&&useDeadline&&!!f.elements.urgent3?.checked;
    if(three)h=3;
     syncObjectTasks(o);let t={id:id(),objectId:o.id,panelSnapshot:o.panel,panelHistory:[o.panel],addressSnapshot:o.address,contactsSnapshot:contacts.map(c=>({...c})),fault:fault,urgent:urgent,dueAt:useDeadline&&h?new Date(Date.now()+h*36e5).toISOString():null,status:"new",createdAt:now(),createdBy:"console",result:"",comment:"",extension:null};
    db.tasks.unshift(t);event(o.id,"Создана задача "+t.fault,t.id);save();close();page="tasks";render();notify("Задача создана.")
  })
}function objectForm(o){
  const editing=!!o;
  modal(editing?"Карточка объекта":"Новый объект",editing?"СПРАВОЧНИК":"ДОБАВЛЕНИЕ",'<form id="objform"><div class="form">'+field("Пультовый номер","panel",o&&o.panel||"","text","required")+'<div class="field full"><label for="obj-address">Адрес</label><input id="obj-address" name="address" required value="'+esc(o&&o.address||"")+'"></div>'+noteField("note","obj-note","Примечание",o&&o.note||"")+contactFields(o?normalizedContacts(o):[])+'</div><div class="formactions">'+(editing&&!o.deleted?'<button type="button" class="btn danger" data-act="delete-object" data-id="'+o.id+'">Удалить из справочника</button>':"")+'<button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Сохранить</button></div></form>');
  const form=$("#objform");bindContactRows(form);
  form.addEventListener("submit",e=>{
    e.preventDefault();
    const panel=form.elements.panel.value.trim(),address=form.elements.address.value.trim(),note=form.elements.note.value.trim(),contacts=readContactFields(form),duplicate=findNumber(panel);
    if(!panel||!address)return;
    if(duplicate&&(!o||duplicate.id!==o.id)){notify("Номер уже связан с другим объектом.");return}
    if(!o){o={id:id(),panel,address,note,contacts,aliases:[],deleted:false};db.objects.push(o);event(o.id,"Объект добавлен в справочник")}
    else{
      if(o.panel!==panel){const old=o.panel;o.aliases.unshift({number:old,from:now(),to:now()});event(o.id,"Пультовый номер изменён: "+old+" → "+panel);o.panel=panel}
      if(o.address!==address){event(o.id,"Адрес изменён: "+(o.address||"—")+" → "+address);o.address=address}
      const oldNote=String(o.note||"");if(oldNote!==note){event(o.id,note?(oldNote?"Примечание объекта изменено":"Примечание объекта добавлено"):"Примечание объекта удалено");o.note=note}
      if(JSON.stringify(normalizedContacts(o))!==JSON.stringify(contacts)){recordContactChanges(o.id,normalizedContacts(o),contacts);o.contacts=contacts}
      if(o.deleted){o.deleted=false;delete o.deletedAt;event(o.id,"Объект восстановлен в справочнике")}
    }
     o.contacts=contacts;syncObjectTasks(o);save();close();render();notify("Справочник обновлён.");
  });
}function finishForm(t){let p=role==="console";modal(p?"Завершить с пульта":"Завершить задачу",p?"УКАЖИТЕ РЕЗУЛЬТАТ И ПРИЧИНУ":"РЕЗУЛЬТАТ РАБОТЫ",'<form id="finishform"><div class="form"><div class="field full"><label>Что было сделано</label><select name="result">'+results.map(x=>"<option>"+x+"</option>").join("")+'</select></div><div class="field full" id="customres" hidden><label>Свой вариант</label><input name="custom"></div><div class="field full"><label>Комментарий</label><textarea name="comment" '+(p?"required":"")+' placeholder="'+(p?"Что сделано и почему задача закрыта с пульта":"Дополнительные сведения")+'"></textarea></div></div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Завершить и в архив</button></div></form>');let f=$("#finishform");f.elements.result.onchange=()=>$("#customres").hidden=f.elements.result.value!=="Свой вариант";f.onsubmit=e=>{e.preventDefault();let r=f.elements.result.value==="Свой вариант"?f.elements.custom.value.trim():f.elements.result.value,c=f.elements.comment.value.trim();if(!r||p&&!c){notify("Укажите результат и причину завершения.");return}t.status="done";t.completedAt=now();t.result=r;t.comment=c;t.closedBy=role;event(t.objectId,(p?"Задача завершена с пульта: ":"Задача завершена техником: ")+r+(c?" · "+c:""),t.id);save();close();render();notify("Задача завершена и добавлена в архив.")}}
function extensionForm(t){modal("Запросить продление","ЗАПРОС ТЕХНИКА",'<form id="extform"><div class="form"><div class="field full"><label>Нужное продление</label>'+durations("6",false)+'</div><div class="field full custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div><div class="field full"><label>Комментарий</label><textarea name="comment" placeholder="Коротко укажите причину"></textarea></div></div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Отмена</button><button class="btn">Отправить запрос</button></div></form>');let f=$("#extform");customDuration(f);f.onsubmit=e=>{e.preventDefault();let d=f.elements.duration.value,h=d==="custom"?Number(f.elements.custom.value):d==="none"?0:Number(d);if(d==="custom"&&(!h||h<1)){notify("Укажите срок.");return}t.extension={status:"pending",hours:h,comment:f.elements.comment.value.trim(),askedAt:now()};event(t.objectId,"Техник запросил продление "+(h?"на "+hrs(h):"без срока")+(t.extension.comment?": "+t.extension.comment:""),t.id);save();close();render();notify("Запрос отправлен на пульт.")}}
function review(t){let x=t.extension;modal("Запрос продления",x.hours?"ТЕХНИК ПРОСИТ +"+hrs(x.hours):"ТЕХНИК ПРОСИТ СРОК БЕЗ ОГРАНИЧЕНИЯ",(x.comment?detail("Комментарий техника",x.comment):"")+'<form id="reviewform"><div class="form"><div class="field full"><label>Решение</label><select name="decision"><option value="requested">Подтвердить запрошенный срок</option><option value="custom">Задать свой срок</option><option value="none">Без срока</option><option value="decline">Отклонить запрос</option></select></div><div class="field full custom-duration" hidden><label>Свой срок, часов</label><input name="custom" type="number" min="1" max="720"></div><div class="field full"><span class="hint">Продление прибавится к текущему сроку. Для задачи без срока отсчёт начнётся после подтверждения.</span></div></div><div class="formactions"><button type="button" class="btn secondary" data-act="close">Закрыть</button><button class="btn">Применить решение</button></div></form>');let f=$("#reviewform");f.elements.decision.onchange=()=>{let box=f.querySelector(".custom-duration");if(box)box.hidden=f.elements.decision.value!=="custom"};f.onsubmit=e=>{e.preventDefault();let d=f.elements.decision.value;if(d==="decline"){x.status="declined";x.decidedAt=now();event(t.objectId,"Пульт отклонил запрос продления",t.id)}else if(d==="none"||(d==="requested"&&!x.hours)){t.dueAt=null;x.status="approved";x.approvedHours=0;x.decidedAt=now();event(t.objectId,"Пульт снял срок выполнения",t.id)}else{let h=d==="custom"?Number(f.elements.custom.value):x.hours;if(!h||h<1){notify("Укажите срок.");return}let base=t.dueAt?new Date(t.dueAt).getTime():Date.now();t.dueAt=new Date(base+h*36e5).toISOString();x.status="approved";x.approvedHours=h;x.decidedAt=now();event(t.objectId,"Пульт продлил срок на "+hrs(h),t.id)}save();close();render();notify(d==="decline"?"Запрос отклонён.":"Срок обновлён.")}}function taskDetails(t){
 const o=obj(t),es=db.events.filter(e=>e.taskId===t.id).sort((a,b)=>new Date(a.at)-new Date(b.at)),contacts=o?normalizedContacts(o):t.contactsSnapshot||[],panel=o&&o.panel||t.panelSnapshot,address=o&&o.address||t.addressSnapshot,history=Array.isArray(t.panelHistory)&&t.panelHistory.length?t.panelHistory:[t.panelSnapshot];
 let buttons='<div class="formactions">'+(role==="console"&&t.extension&&t.extension.status==="pending"?'<button class="btn" data-act="review" data-id="'+t.id+'">Рассмотреть запрос</button>':"")+(t.status!=="done"&&role==="tech"&&t.status==="new"?'<button class="btn secondary" data-act="extend" data-id="'+t.id+'">Запросить продление</button>':"")+(t.status==="done"?'<button class="btn secondary" data-act="object-history" data-id="'+t.id+'">Хронология по адресу</button>':"")+(role==="console"?deleteTaskButton(t):"")+'</div>';
 let content=detail("Адрес",address)+detail("Пультовый номер",panel)+(history.length>1?detail("История пультовых номеров",history.join(" → ")):"")+detail("Неисправность",t.fault+(t.urgent&&t.status!=="done"?" · Срочно":""))+contactDetail("Контакты",contacts)+(o?detail("Примечание объекта",o.note||"Не указано"):"")+detail("Создана",fmt(t.createdAt))+detail("Статус",t.status==="done"?"Завершена · "+fmt(t.completedAt)+" · "+(t.closedBy==="console"?"с пульта":"техником"):t.status==="work"?"В работе":"Новая")+detail("Срок",t.dueAt?fmt(t.dueAt):"Без срока")+(t.status==="done"?detail("Результат",t.result||"Не указан")+detail("Комментарий",t.comment||"Не добавлен"):"")+'<div class="section"><h2>История этой задачи</h2><span>'+es.length+' событий</span></div>'+(es.length?'<div class="timeline">'+es.map(taskEventRow).join("")+'</div>':empty("Событий пока нет",""))+buttons;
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
    const snapshot=JSON.parse(JSON.stringify(db)),isNew=!mergeTarget;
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
    try{await save()}
    catch{db=snapshot;return}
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
      extracted=await SmenaScreenshotImport.recognize(selectedFile,message=>{const percent=Number.isFinite(message.progress)?" · "+Math.round(message.progress*100)+"%":"";status.textContent=(message.status==="recognizing text"?"Распознаю текст":message.status==="loading language traineddata"?"Загружаю русскую модель":message.status==="initializing tesseract"?"Запускаю распознавание":message.status==="loading tesseract core"?"Загружаю локальный модуль":message.status||"Распознаю текст")+percent});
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
function action(a,n){if(a==="logout-app"||a==="lock-app")return logoutApp();if(a==="backup")return backupDialog();if(a==="open-trash")return trashDialog();if(a==="reset-all")return resetDialog();if(a==="new-task")return taskForm();if(a==="new-object")return objectForm();if(a==="import-screenshot")return screenshotImportDialog();if(a==="close")return close();if(a==="back"){page=fromPage||"directory";return render()}if(a==="edit-object")return objectForm(db.objects.find(o=>o.id===n));if(a==="delete-object"){let o=db.objects.find(x=>x.id===n);if(o&&role==="console"){o.deleted=true;o.deletedAt=now();event(o.id,"Объект удалён из справочника");save();close();render();notify("Запись удалена; история сохранена.")}return}let t=db.tasks.find(x=>x.id===n);if(!t)return;if(a==="trash-task")return deleteTaskDialog(t);if(a==="undo-take"){if(role!=="tech"||t.status!=="work")return;t.status="new";t.takenAt=null;event(t.objectId,"Техник отменил взятие задачи в работу",t.id);save();render();notify("Задача снова доступна как новая.");return}if(a==="trash-restore")return restoreTrashTask(n);if(a==="trash-delete")return permanentDeleteTrashTask(n);if(a==="take"){t.status="work";t.takenAt=now();event(t.objectId,"Техник взял задачу в работу",t.id);save();render();notify("Задача взята в работу.")}if(a==="finish")finishForm(t);if(a==="extend")extensionForm(t);if(a==="review")review(t);if(a==="details")taskDetails(t);if(a==="object-history"){picked=t.objectId;fromPage=page;page="object";close();render()}}
document.addEventListener("change",e=>{if(e.target.matches("[data-animation-toggle]")){setAnimationsEnabled(e.target.checked);return}if(e.target.matches("[data-feature-toggle]"))setFeatureEnabled(e.target.dataset.featureToggle,e.target.checked)});document.addEventListener("click",e=>{let scale=e.target.closest("[data-scale]");if(scale){changeScale(scale.dataset.scale);return}let tf=e.target.closest("[data-task-filter]");if(tf){taskFilter=tf.dataset.taskFilter;render();return}let af=e.target.closest("[data-archive-filter]");if(af){archiveFilter=af.dataset.archiveFilter;archiveFrom="";archiveTo="";render();return}let r=e.target.closest("[data-role]");if(r){role=r.dataset.role;localStorage.setItem("smena.role",role);page=role==="console"?"tasks":"board";render();return}let n=e.target.closest("[data-page]");if(n){page=n.dataset.page;picked=null;render();return}let a=e.target.closest("[data-act]");if(a){action(a.dataset.act,a.dataset.id);return}let o=e.target.closest("[data-object]");if(o){picked=o.dataset.object;fromPage=page;page="object";render()}});
$("#view").addEventListener("change",e=>{let input=e.target.closest("[data-archive-date]");if(!input)return;if(input.dataset.archiveDate==="from")archiveFrom=input.value;else archiveTo=input.value;archiveFilter="custom";render()});
$("#search").oninput=e=>{q=e.target.value.trim();render()};
$("#avatar").onclick=()=>{role=role==="console"?"tech":"console";localStorage.setItem("smena.role",role);page=role==="console"?"tasks":"board";render()};
$("#close").onclick=close;
$("#modal").addEventListener("cancel",e=>e.preventDefault());

function lockApp(){
  if(!appUnlocked)return;
  appUnlocked=false;secureKey=null;db={version:1,objects:[],tasks:[],events:[]};q="";picked=null;
  try{close()}catch{}
  $("#body").replaceChildren();$("#modal-title").textContent="";$("#kicker").textContent="";
  $("#view").replaceChildren();$("#nav").replaceChildren();$("#search").value="";
  $("#toast").textContent="";$("#toast").classList.remove("show");
  document.documentElement.dataset.locked="on";
  const shell=document.querySelector(".shell");if(shell)shell.inert=true;
  $("#role-gate")?.setAttribute("aria-hidden","true");
  document.body.classList.add("gate-open");$("#app-password").value="";
  window.dispatchEvent(new Event("smena:locked"));
}
function logoutApp(){
  SmenaSecureStore.clearSession();
  try{
    localStorage.setItem(SmenaSecureStore.logoutSignalKey,Date.now().toString(36)+Math.random().toString(36).slice(2));
    localStorage.removeItem("smena.role");
  }catch{}
  role="console";page="tasks";document.documentElement.dataset.gate="on";
  lockApp();
}
function showBackupNoticeFromHash(){
  if(location.hash==="#backup-restored"){
    history.replaceState(null,"",location.pathname+location.search);page="settings";notify("Данные и настройки восстановлены.");
  }else if(location.hash==="#backup-merged"){
    history.replaceState(null,"",location.pathname+location.search);page="settings";notify("Резервная копия объединена с текущими данными.");
  }
}

const passwordForm=$("#password-form"),passwordInput=$("#app-password"),passwordError=$("#password-error"),passwordSubmit=passwordForm.querySelector("[type=submit]");
async function activateApp(opened,remember){
  secureKey=opened.key;db=load(opened.data);syncAllTasksToObjects();appUnlocked=true;
  try{await save()}catch(error){appUnlocked=false;secureKey=null;db={version:1,objects:[],tasks:[],events:[]};SmenaSecureStore.clearSession();throw new Error("Не удалось зашифровать или сохранить данные. Старые записи оставлены без изменений.")}
  const sessionSaved=remember?SmenaSecureStore.rememberSession(opened.sessionToken):true;
  passwordInput.value="";passwordError.hidden=true;document.documentElement.dataset.locked="off";
  window.dispatchEvent(new Event("smena:unlocked"));applyScale();showBackupNoticeFromHash();render();
  if(!sessionSaved)notify("Сеанс не удалось сохранить. После обновления потребуется пароль.");
}
passwordForm.addEventListener("submit",async event=>{
  event.preventDefault();
  if(appUnlocked||passwordSubmit.disabled)return;
  const password=passwordInput.value;
  if(!password)return;
  passwordSubmit.disabled=true;passwordSubmit.textContent="Проверяю…";passwordError.hidden=true;
  try{await activateApp(await SmenaSecureStore.open(password),true)}
  catch(error){
    appUnlocked=false;secureKey=null;db={version:1,objects:[],tasks:[],events:[]};
    passwordError.textContent=error.message||"Не удалось открыть приложение.";passwordError.hidden=false;passwordInput.value="";passwordInput.focus();
  }finally{passwordSubmit.disabled=false;passwordSubmit.textContent="Войти"}
});
async function restoreRememberedSession(){
  try{
    const opened=await SmenaSecureStore.openRememberedSession();
    if(opened)await activateApp(opened,false);
  }catch(error){
    SmenaSecureStore.clearSession();
    passwordError.textContent="Сеанс не восстановлен. Введите пароль ещё раз.";passwordError.hidden=false;
  }finally{passwordSubmit.disabled=false;passwordSubmit.textContent="Войти"}
}
passwordSubmit.disabled=true;passwordSubmit.textContent="Восстанавливаю сеанс…";
restoreRememberedSession();
document.addEventListener("keydown",event=>{
  if(event.ctrlKey&&event.altKey&&event.key.toLowerCase()==="m"){
    event.preventDefault();logoutApp();
  }
});
window.addEventListener("storage",e=>{
  if(e.storageArea!==localStorage)return;
  if(e.key===SmenaSecureStore.logoutSignalKey){SmenaSecureStore.clearSession();location.reload();return}
  if(e.key===SmenaSecureStore.encryptedKey||e.key===SmenaSecureStore.legacyKey||e.key===URGENT_TASKS_KEY||e.key===DEADLINES_KEY||e.key===null||(e.key==="smena.role"&&e.newValue===null))location.reload();
});
window.addEventListener("resize",()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(appUnlocked)render()},120)});setInterval(()=>{if(appUnlocked&&!$("#modal").open&&document.visibilityState==="visible")render()},30000);if("serviceWorker"in navigator&&location.protocol.startsWith("http"))navigator.serviceWorker.register("sw.js").catch(()=>{});
})();
