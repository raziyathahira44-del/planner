/* Local-first storage. Everything is kept on this device (IndexedDB) and works offline.
   If config.js holds a Supabase project and you sign in, it also syncs between devices. */
const Planner=(()=>{
  const COLS=['core','days','todos','plans','money','photos','health','cash','content','resets'];
  const docs=new Map(),urls=new Map(),subs=new Map(COLS.map(c=>[c,new Set()]));   // docs: 'col/id' -> {k,v,t,d}
  let idb,sb=null,user=null,syncing=null,again=false,timer,state='local',lastError='';const watchers=new Set();
  const rq=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
  const st=(n,m='readonly')=>idb.transaction(n,m).objectStore(n);
  const write=(n,v)=>new Promise((ok,no)=>{const x=idb.transaction(n,'readwrite');x.objectStore(n).put(v);x.oncomplete=ok;x.onerror=x.onabort=()=>no(x.error)});
  const del=(n,k)=>new Promise((ok,no)=>{const x=idb.transaction(n,'readwrite');x.objectStore(n).delete(k);x.oncomplete=ok;x.onerror=x.onabort=()=>no(x.error)});
  const meta=async(k,v)=>v===undefined?(await rq(st('meta').get(k)))?.v:write('meta',{k,v});
  const tell=(s,e='')=>{state=s;lastError=e;watchers.forEach(f=>f())};
  const chan='BroadcastChannel'in self?new BroadcastChannel('planner'):null;

  const ready=(async()=>{
    const o=indexedDB.open('planner',1);
    o.onupgradeneeded=()=>{const d=o.result;d.createObjectStore('docs',{keyPath:'k'});d.createObjectStore('blobs',{keyPath:'id'});d.createObjectStore('meta',{keyPath:'k'})};
    idb=await rq(o);await reload();
    navigator.storage?.persist?.().catch(()=>{});
    if(chan)chan.onmessage=async()=>{await reload();emit(COLS)};
    connect();
  })();
  async function reload(){for(const r of await rq(st('docs').getAll()))docs.set(r.k,r);for(const b of await rq(st('blobs').getAll()))if(!urls.has(b.id))urls.set(b.id,URL.createObjectURL(new Blob([b.data],{type:b.type})))}
  const snap=c=>({docs:[...docs.values()].filter(r=>r.k.startsWith(c+'/')&&r.v).map(r=>({id:r.k.slice(c.length+1),exists:true,data:()=>r.v})),metadata:{fromCache:false,hasPendingWrites:false}});
  const emit=cs=>new Set(cs).forEach(c=>subs.get(c)?.forEach(f=>f(snap(c))));
  async function save(k,v){const old=docs.get(k),r={k,v,t:Math.max(Date.now(),(old?.t||0)+1),d:1};await write('docs',r);docs.set(k,r);emit([k.split('/')[0]]);chan?.postMessage(1);soon()}

  /* the same calls the planner used inside Claude */
  const db={collection:p=>{const c=p.split('/').pop();return{onSnapshot(f){subs.get(c).add(f);queueMicrotask(()=>f(snap(c)));return()=>subs.get(c).delete(f)},doc:id=>({set:v=>save(c+'/'+id,JSON.parse(JSON.stringify(v))),delete:()=>save(c+'/'+id,null)})}}};
  async function keep(id,blob,up=0){const data=await blob.arrayBuffer();await write('blobs',{id,type:blob.type||'image/jpeg',data,up});if(!urls.has(id))urls.set(id,URL.createObjectURL(new Blob([data],{type:blob.type||'image/jpeg'})))}
  const assets={async upload(b){const id=crypto.randomUUID();await keep(id,b);return{id,url:urls.get(id)}},
    async delete(id){await del('blobs',id);if(sb&&user)sb.storage.from('photos').remove([user.id+'/'+id]).catch(()=>{});return{deleted:true}}};

  /* sync */
  function connect(){
    const c=self.PLANNER_CONFIG||{};if(!c.url||!c.key||!self.supabase)return;
    sb=supabase.createClient(c.url,c.key,{auth:{persistSession:true,autoRefreshToken:true}});
    sb.auth.onAuthStateChange((_,s)=>{const was=user?.id;user=s?.user||null;if(!user)tell('signedout');else if(was!==user.id)setTimeout(sync,0)});
    addEventListener('online',soon);addEventListener('visibilitychange',()=>{if(!document.hidden)sync()});setInterval(()=>{if(!document.hidden)sync()},30000);
  }
  const soon=()=>{clearTimeout(timer);timer=setTimeout(sync,1200)};
  const photoOf=(k,v)=>k.startsWith('photos/')?v?.asset:k==='core/prefs'?v?.face:null;
  function sync(){if(!sb||!user)return Promise.resolve();if(syncing){again=true;return syncing}
    if(!navigator.onLine){tell('offline');return Promise.resolve()}
    syncing=run().then(()=>tell('synced'),e=>tell(navigator.onLine?'error':'offline',e?.message||String(e))).finally(()=>{syncing=null;if(again){again=false;soon()}});return syncing}
  async function run(){
    tell('syncing');const owner=await meta('owner');
    if(owner&&owner!==user.id)throw Error('This device holds another account’s planner. Sign in to that account, or erase this device first.');
    if(!owner)await meta('owner',user.id);
    let rev=await meta('rev')||0;
    for(;;){                                                        // pull, newest edit wins
      const{data,error}=await sb.from('planner_docs').select('path,data,t,rev').gt('rev',rev).order('rev').limit(500);if(error)throw error;
      const hit=[];for(const r of data){const l=docs.get(r.path);if(!l||r.t>l.t){
          const ph=photoOf(r.path,r.data);if(ph&&!urls.has(ph)){const g=await sb.storage.from('photos').download(user.id+'/'+ph);if(g.data)await keep(ph,g.data,1);else if(!/not.?found|400|404/i.test(g.error?.message+' '+g.error?.status))throw g.error}
          const now=docs.get(r.path);if(!now||r.t>now.t){const n={k:r.path,v:r.data,t:r.t,d:0};await write('docs',n);docs.set(r.path,n);hit.push(r.path.split('/')[0])}}
        rev=r.rev}
      if(data.length){await meta('rev',rev);emit(hit)}
      if(data.length<500)break}
    const need=new Set([...docs.values()].map(r=>photoOf(r.k,r.v)).filter(Boolean));
    for(const b of await rq(st('blobs').getAll()))if(!b.up&&need.has(b.id)){const{error}=await sb.storage.from('photos').upload(user.id+'/'+b.id,new Blob([b.data],{type:b.type}),{contentType:b.type,upsert:true});if(error)throw error;await write('blobs',{...b,up:1})}
    const out=[...docs.values()].filter(r=>r.d);
    for(let i=0;i<out.length;i+=200){const part=out.slice(i,i+200),{error}=await sb.from('planner_docs').upsert(part.map(r=>({user_id:user.id,path:r.k,data:r.v,t:r.t})),{onConflict:'user_id,path'});if(error)throw error;
      for(const r of part)if(docs.get(r.k)===r){const n={...r,d:0};docs.set(r.k,n);await write('docs',n)}}
  }
  const auth=async(fn,email,password)=>{const{data,error}=await sb.auth[fn]({email,password});if(error)throw error;return data};

  /* backup */
  const b64=b=>new Promise(ok=>{const f=new FileReader();f.onload=()=>ok(f.result);f.readAsDataURL(b)});
  async function backup(){await ready;const o={app:'planner-2027',version:1,docs:{},photos:{}};for(const r of docs.values())if(r.v)o.docs[r.k]=r.v;for(const b of await rq(st('blobs').getAll()))o.photos[b.id]=await b64(new Blob([b.data],{type:b.type}));return new Blob([JSON.stringify(o)],{type:'application/json'})}
  async function restore(text){let o;try{o=JSON.parse(text)}catch{throw Error('That file isn’t a planner backup.')}
    if(o?.app!=='planner-2027'||typeof o.docs!=='object')throw Error('That file isn’t a planner backup.');
    for(const[id,u]of Object.entries(o.photos||{})){const m=/^data:([\w/+.-]+);base64,(.*)$/s.exec(u);if(m)await keep(id,new Blob([Uint8Array.from(atob(m[2]),c=>c.charCodeAt(0))],{type:m[1]}))}
    let n=0;for(const[k,v]of Object.entries(o.docs)){const c=k.split('/');if(c.length===2&&COLS.includes(c[0])&&v&&typeof v==='object'){await save(k,v);n++}}return n}
  async function erase(){if(sb)await sb.auth.signOut({scope:'local'}).catch(()=>{});chan?.close();idb.close();await new Promise(ok=>{const r=indexedDB.deleteDatabase('planner');r.onsuccess=r.onerror=r.onblocked=ok})}

  self.claude={use:async n=>{await ready;return n==='db'?db:n==='user'?{id:async()=>'me'}:n==='assets'?assets:null}};
  self.BLOB=id=>urls.get(id)||'';
  return{ready,sync,backup,restore,erase,signIn:(e,p)=>auth('signInWithPassword',e,p),signUp:(e,p)=>auth('signUp',e,p),signOut:()=>sb.auth.signOut({scope:'local'}),watch:f=>watchers.add(f),
    get info(){return{state,error:lastError,configured:!!sb,email:user?.email||'',waiting:[...docs.values()].filter(r=>r.d).length}}};
})();
