// Supabase PostgREST + Realtime. Only public connection parameters are persisted.
function smenaCloud(url,key,onChange,onDisconnect){
 if(!/^https:\/\/[a-z0-9]{10,40}\.supabase\.co$/.test(url)||!/^sb_publishable_[A-Za-z0-9_-]{12,}$/.test(key))
   throw Error("Проверьте адрес проекта и открытый ключ sb_publishable_.");
 const api=supabase.createClient(url,key,{auth:{storage:localStorage,detectSessionInUrl:false},
   global:{fetch:(input,options={})=>fetch(input,{...options,signal:AbortSignal.any([AbortSignal.timeout(30000),...(options.signal?[options.signal]:[])])})}})
 let channel,user,base,meta,identity
 const groups=["objects","tasks","events"]
 const result=async request=>{
   const {data,error,status}=await request
   if(error)throw Object.assign(Error(error.message),{status,code:error.code})
   return data
 }
 const table=name=>api.from("smena_"+name)
 async function state(){
   const row=await result(table("state").select("*").maybeSingle())
   if(!row)throw Error("SMENA_DENIED")
   return row
 }
 async function rows(group,rev){
   const all=[]
   for(;;){
     let query=table(group).select(group==="tasks"?"body,assignee":"body").gt("rev",rev).order("id").limit(500)
     if(all.length)query=query.gt("id",all.at(-1).id)
     const chunk=await result(query)
     if(!chunk.length)break
     for(const {body,assignee} of chunk){
       if(assignee)body.assignedTo=assignee
       all.push(body)
     }
     if(chunk.length<500)break
   }
   return all
 }
 function merge(a,b){
   const map=new Map(a.map(x=>[x.id,x]))
   for(const x of b)map.set(x.id,x)
   return Array.from(map.values())
 }
 async function snapshot(force=false){
   for(let i=0;i<4;i++){
     const next=await state()
     if(!force&&meta?.rev===next.rev)return null
     const since=!force&&meta&&meta.rev>=next.reset_rev?meta.rev:-1
     const [profile,...lists]=await Promise.all([result(table("staff").select("*").maybeSingle()),...groups.map(g=>rows(g,since))])
     if(!profile||profile.user_id!==user.id)throw Error("SMENA_DENIED")
     if((await state()).rev!==next.rev)continue
     const data={version:1}
     groups.forEach((g,i)=>data[g]=since<0?lists[i]:merge(base[g],lists[i]))
     data.events.sort((a,b)=>Date.parse(b.at)-Date.parse(a.at))
     data.tasks.sort((a,b)=>Date.parse(b.createdAt)-Date.parse(a.createdAt))
     return {data,profile,next}
   }
   throw Error("SMENA_CONFLICT")
 }
 function accept(view){
   meta=view.next;identity=view.profile;base=structuredClone(view.data)
 }
 const marker=()=>url+"/pending/"+user.id
 async function resolve(){
   const op=sessionStorage.getItem(marker())
   if(!op)return null
   const committed=await result(api.rpc("smena_resolve",{operation:op}))
   sessionStorage.removeItem(marker())
   return committed
 }
 async function commit(data,kind,settings){
   if(!navigator.onLine)throw Error("offline")
   if(sessionStorage.getItem(marker()))throw Error("SMENA_PENDING")
   const patch={kind,remove:[]}
   for(const g of groups){
     const old=new Map(base[g].map(x=>[x.id,JSON.stringify(x)]))
     patch[g]=kind==="replace"?data[g]:data[g].filter(x=>old.get(x.id)!==JSON.stringify(x))
     if(g==="tasks"&&kind!=="replace"){
       const keep=new Set(data.tasks.map(x=>x.id))
       patch.remove=base.tasks.filter(x=>!keep.has(x.id)).map(x=>x.id)
     }
   }
   if(settings)patch.settings=settings
   const args={operation:crypto.randomUUID(),expected:meta.rev,patch}
   sessionStorage.setItem(marker(),args.operation)
   let rev
   for(let retry=0;retry<2;retry++){
     try{rev=await result(api.rpc("smena_commit",args));break}
     catch(err){
       if(err.status>=400&&err.status<500&&err.status!==408&&retry===0){
         sessionStorage.removeItem(marker());throw err
       }
       if(retry)throw Error("SMENA_PENDING")
     }
   }
   sessionStorage.removeItem(marker())
   if(identity.role==="tech"){
     // Server owns timestamps, assignee and audit text. Always re-read its canonical rows.
     try{return await snapshot()}catch{onDisconnect();return null}
   }
   const next={...meta,...settings,rev}
   if(kind==="replace"||patch.remove.length)next.reset_rev=rev
   return {next,profile:identity,data}
 }
 async function login(credentials){
   let session=(await result(api.auth.getSession())).session
   if(credentials){if(!session)session=(await result(api.auth.signInAnonymously())).session; await result(api.rpc("smena_shared_access",{passcode:credentials.password,chosen_role:"console"}))}
   if(!session||(!credentials&&sessionStorage.getItem("smena.shared.unlocked")!=="yes"))return null
   user=session.user; if(credentials){sessionStorage.setItem("smena.shared.unlocked","yes");sessionStorage.setItem("smena.shared.passcode",credentials.password)}
   const pending=await resolve()
   const view=await snapshot(true)
   channel=api.channel("smena-changes").on("postgres_changes",{event:"UPDATE",schema:"public",table:"smena_state"},onChange)
     .subscribe(status=>{if(status==="SUBSCRIBED")onChange();else if(status!=="CLOSED")onDisconnect()})
   return {view,pending}
 }
 async function changeRole(chosen_role){await result(api.rpc("smena_shared_access",{passcode:sessionStorage.getItem("smena.shared.passcode"),chosen_role}));return snapshot(true)}
 async function logout(){
   sessionStorage.removeItem("smena.shared.unlocked");sessionStorage.removeItem("smena.shared.passcode")
   if(channel)api.removeChannel(channel).catch(()=>{})
   
   
 }
 return {login,logout,changeRole,accept,snapshot,commit,resolve,get rev(){return meta?.rev},get userId(){return user?.id}}
}
