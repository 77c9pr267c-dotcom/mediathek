'use strict';
const $=s=>document.querySelector(s),dlg=$('#dlg'),KEY='stream-app';
function el(tag,props={},...kids){const n=document.createElement(tag);
  for(const[k,v]of Object.entries(props))k in n?n[k]=v:n.setAttribute(k,v);n.append(...kids.flat(9).filter(x=>x||x===0));return n}
const btn=(t,f,c='')=>el('button',{type:'button',className:c,onclick:f},t);
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const num=(x,std=1)=>{const n=parseInt(x);return n>=0&&n<1000?n:std};
const two=n=>String(n).padStart(2,'0');
const plural=(n,a,b)=>`${n} ${n===1?a:b}`;

/* ---------- Erkennen: Links, Dateitypen, Folgennummern ---------- */
const EXT={video:/\.(mp4|m4v|mov|webm|mkv|ogv|m3u8)$/i,audio:/\.(mp3|m4a|aac|wav|flac|ogg|opus)$/i,image:/\.(jpe?g|png|gif|webp|avif|heic)$/i};
const kindOf=(name,type='')=>Object.keys(EXT).find(k=>type.startsWith(k+'/'))||Object.keys(EXT).find(k=>EXT[k].test(name))||'';
const web=u=>{try{const x=new URL(u.trim());return /^https?:$/.test(x.protocol)?x:null}catch{return null}};
const plain=t=>{try{return decodeURIComponent(t)}catch{return t}};
function parse(t){
  if(/<iframe/i.test(t)){let s=new DOMParser().parseFromString(t,'text/html').querySelector('iframe')?.getAttribute('src')||'';if(s.startsWith('//'))s='https:'+s;
    const x=web(s);return x&&{url:x.href,kind:'embed',embed:x.href}}
  const x=web(/^[\w-]+(\.[\w-]+)+(\/|$)/.test(t.trim())?'https://'+t.trim():t);if(!x)return null;
  const kind=kindOf(x.pathname),h=x.host.replace(/^(www|m|music)\./,'');if(kind==='video'||kind==='audio')return{url:x.href,kind};
  const y=h==='youtu.be'?x.pathname.slice(1):h==='youtube.com'?x.searchParams.get('v')||x.pathname.match(/^\/(?:shorts|live|embed)\/([\w-]+)/)?.[1]:'',v=h==='vimeo.com'&&x.pathname.match(/^\/(\d+)/)?.[1];
  if(/^[\w-]{11}$/.test(y||''))return{url:x.href,kind:'embed',embed:'https://www.youtube-nocookie.com/embed/'+y};
  if(v)return{url:x.href,kind:'embed',embed:'https://player.vimeo.com/video/'+v};
  return{url:x.href,kind:'tab'}}
// Staffel und Folge aus Dateiname oder Pfad lesen. rest = was hinter der Nummer steht, oft der Folgentitel
function numbers(path){
  const last=path.split('/').filter(Boolean).at(-1)?.replace(/\.[a-z0-9]{2,4}$/i,'')||'';let m,cut=x=>last.includes(x)?last.slice(last.indexOf(x)+x.length):'';
  if(m=path.match(/s(\d{1,2})[ ._-]*e(\d{1,3})(?!\d)/i)||path.match(/(?<!\d)(\d{1,2})x(\d{2,3})(?!\d)/i))return{s:+m[1],e:+m[2],rest:cut(m[0])};
  const s=path.match(/(?:staffel|season)[ ._-]*(\d{1,2})(?!\d)/i);
  if(m=last.match(/(?:^|[^a-z])(?:folge|episode|ep|e)[ ._-]*(\d{1,3})(?!\d)/i))return{s:s?+s[1]:0,e:+m[1],rest:cut(m[0])};
  if(s&&(m=last.match(/^(\d{1,3})(?!\d)/)))return{s:+s[1],e:+m[1],rest:cut(m[0])};
  return null}
const tidy=t=>(/\s/.test(t)?t:t.replace(/-/g,' ')).replace(/[ ._-]*\b(2160p|1080p|720p|480p|x26[45]|h\.?26[45]|hevc|web[ -]?dl|webrip|bluray|german|deutsch)\b.*$/i,'').replace(/[._]+/g,' ').replace(/^[\s-]+|[\s-]+$/g,'').replace(/\s+/g,' ');
const junk=t=>!t||/^(master|index|playlist|video|stream|output|file|movie)\d*$/i.test(t)||/^(?=.*\d)[\w-]{8,}$/.test(t)&&!/\s/.test(t);

/* ---------- Speicher: Links und Serien im localStorage, Dateien in IndexedDB ---------- */
let db={links:[],series:[],look:'kassette'},files=[],busy=false,loaded=false;
const LOOKS={kassette:'Kassettenregal',text:'Videotext',heft:'Programmheft'};
const norm=x=>({id:String(x.id||uid()),kind:x.kind||'tab',name:String(x.name||''),pos:+x.pos||0,dur:+x.dur||0,done:!!x.done,seen:+x.seen||0,added:+x.added||Date.now(),sid:String(x.sid||''),s:num(x.s),e:num(x.e)});
function loadDb(){
  try{const d=JSON.parse(localStorage.getItem(KEY+'-2')||'null');
    if(d)db={look:LOOKS[d.look]?d.look:'kassette',series:(d.series||[]).filter(x=>x?.id&&x.name).map(x=>({id:String(x.id),name:String(x.name)})),links:(d.links||[]).filter(x=>x&&parse(String(x.src))).map(x=>({...norm(x),src:String(x.src),kind:parse(String(x.src)).kind}))};
    else{const old=JSON.parse(localStorage.getItem(KEY)||'[]'); // Links aus der ersten Version übernehmen
      if(Array.isArray(old))db.links=old.filter(x=>x&&parse(String(x.src||x.url))).map((x,i)=>{const src=String(x.src||x.url);return{...norm({name:x.name,added:Date.now()-i}),src,kind:parse(src).kind}})}}catch{}}
function saveDb(){try{localStorage.setItem(KEY+'-2',JSON.stringify(db));return true}catch{say('Hier kann nichts dauerhaft gespeichert werden.',true);return false}}
let dbp;
function openDb(){return dbp||=new Promise((ok,no)=>{const q=indexedDB.open(KEY,1);
  q.onupgradeneeded=()=>{q.result.createObjectStore('meta',{keyPath:'id'});q.result.createObjectStore('blob')};
  q.onsuccess=()=>ok(q.result);q.onerror=()=>{dbp=null;no(q.error)}})}
async function tx(mode,f){const d=await openDb();return new Promise((ok,no)=>{const t=d.transaction(['meta','blob'],mode),q=f(t.objectStore('meta'),t.objectStore('blob'));
  t.oncomplete=()=>ok(q?.result);t.onabort=()=>no(t.error||Error('Speicherfehler'))})}
const keep=it=>{if(it.src)saveDb();else if(!it.file)tx('readwrite',a=>{if(files.includes(it))a.put(it)}).catch(()=>say('Die Änderung konnte nicht gespeichert werden.',true))};
async function drop(its){const f=its.filter(x=>!x.src&&!x.file);if(f.length)await tx('readwrite',(a,b)=>{for(const x of f){a.delete(x.id);b.delete(x.id)}});
  const gone=new Set(its);db.links=db.links.filter(x=>!gone.has(x));files=files.filter(x=>!gone.has(x));saveDb()}

/* ---------- Ordnung ---------- */
const all=()=>[...db.links,...files];
const seriesOf=id=>db.series.find(x=>x.id===id);
const loose=()=>all().filter(x=>!seriesOf(x.sid)).sort((a,b)=>b.added-a.added);
const eps=id=>all().filter(x=>x.sid===id).sort((a,b)=>a.s-b.s||a.e-b.e||a.added-b.added);
const seasons=id=>[...new Set(eps(id).map(x=>x.s))];
const lastSeen=l=>l.reduce((m,x)=>x.seen>(m?.seen||0)?x:m,null);
// Die nächste Folge: angefangene zuerst, sonst die nach der zuletzt gesehenen
function upNext(id){const l=eps(id),z=lastSeen(l);if(!z)return l.find(x=>!x.done)||null;return z.done?l.slice(l.indexOf(z)+1).find(x=>!x.done)||null:z}
const title=x=>x.name||(seriesOf(x.sid)?`Folge ${x.e}`:'Ohne Namen');
const place=x=>x.s?`Staffel ${x.s}, Folge ${x.e}`:`Extra ${x.e}`;
const part=x=>x.done?1:x.dur?Math.min(1,x.pos/x.dur):0;
const mins=x=>x.dur?Math.max(1,Math.round(x.dur/60)):0;
const recent=()=>[...db.series].map(s=>({s,at:lastSeen(eps(s.id))?.seen||0,n:upNext(s.id)})).filter(x=>x.n).sort((a,b)=>b.at-a.at);
// Womit es weitergeht: zuletzt Gesehenes über alle Serien und einzelnen Videos
function resume(){const a=recent().filter(x=>x.at).map(x=>({at:x.at,it:x.n})),b=loose().filter(x=>x.seen&&!x.done&&x.kind!=='image').map(x=>({at:x.seen,it:x}));
  return[...a,...b].sort((x,y)=>y.at-x.at)[0]?.it||recent()[0]?.n||loose().find(x=>!x.done&&x.kind!=='image')||null}

let msgT;
function say(t,bad){const m=$('#msg');clearTimeout(msgT);m.textContent=t;m.hidden=!t;m.className=bad?'err':'';if(t&&!busy)msgT=setTimeout(()=>{m.hidden=true},bad?9000:4000)}

/* ---------- Hinzufügen und Einordnen ---------- */
let picker;
function choose(folder){ // picker behalten, sonst räumt Safari das Feld vor der Auswahl weg
  picker=el('input',{type:'file',multiple:true,onchange(){const fs=[...this.files].filter(f=>kindOf(f.name,f.type));if(fs.length)addDialog(fs);else if(this.files.length)say('Darin war kein Video, keine Musik und kein Bild.',true)}});
  if(folder)picker.webkitdirectory=true;else picker.accept='video/*,audio/*,image/*,.mkv,.m4v,.flac';picker.click()}
const canFolder='webkitdirectory'in HTMLInputElement.prototype&&matchMedia('(pointer:fine)').matches;
const field=(t,i)=>el('label',{},el('span',{},t),i);
// Auswahl Serie/Staffel/Folge. cand() liefert [{path,name}], plan() dazu die Einordnung
function sorter(cand,sid=''){
  const sel=el('select',{},el('option',{value:''},'Keine Serie, einzeln ablegen'),db.series.map(s=>el('option',{value:s.id},s.name)),el('option',{value:'neu'},'Neue Serie anlegen …'));sel.value=sid;
  const name=el('input',{autocomplete:'off',placeholder:'Name der Serie'}),s=el('input',{type:'number',min:0,max:99,inputMode:'numeric',value:1}),e=el('input',{type:'number',min:0,max:999,inputMode:'numeric',value:1}),auto=el('input',{type:'checkbox',checked:true});
  const autoL=el('label',{className:'check'},auto,'Staffel und Folge aus den Namen lesen'),nums=el('div',{className:'pair'},field('Staffel',s),field('Erste Folge',e)),nameL=field('Name der neuen Serie',name),list=el('ol',{className:'preview'}),err=el('p',{className:'err',role:'alert'});
  const next=()=>{const l=eps(sel.value).filter(x=>x.s===num(s.value));e.value=l.length?l.at(-1).e+1:1};
  if(sid){s.value=seasons(sid).at(-1)??1;next()}
  const plan=()=>{const c=cand();if(!sel.value)return c.map(x=>({name:junk(tidy(x.name))?x.name:tidy(x.name),s:1,e:1}));
    const f=c.map(x=>numbers(x.path)),use=auto.checked&&f.every(Boolean);
    return c.map((x,i)=>{const t=f[i]?tidy(f[i].rest):tidy(x.name);return{name:junk(t)?'':t,s:use?f[i].s||num(s.value):num(s.value),e:use?f[i].e:num(e.value)+i}})};
  const paint=()=>{const c=cand(),can=!!sel.value&&c.length>0&&c.every(x=>numbers(x.path));nameL.hidden=sel.value!=='neu';autoL.hidden=!can;nums.hidden=!sel.value||can&&auto.checked;
    const p=sel.value?plan():[];list.hidden=!p.length;list.replaceChildren(...p.slice(0,40).map(x=>el('li',{},`Staffel ${x.s}, Folge ${x.e}`,x.name&&` – ${x.name}`)),p.length>40&&el('li',{},`und ${p.length-40} weitere`)||'')};
  sel.onchange=()=>{if(seriesOf(sel.value)){s.value=seasons(sel.value).at(-1)??1;next()}else{s.value=1;e.value=1}err.textContent='';paint();if(sel.value==='neu')name.focus()};
  s.oninput=()=>{if(seriesOf(sel.value))next();paint()};e.oninput=auto.onchange=paint;paint();
  return{box:el('div',{},field('Wohin damit?',sel),nameL,autoL,nums,list,err),paint,plan,
    target(){if(sel.value!=='neu')return sel.value;const n=name.value.trim();if(!n){err.textContent='Gib der Serie einen Namen.';name.focus();return null}
      const old=db.series.find(x=>x.name.toLowerCase()===n.toLowerCase());if(old)return old.id;const id=uid();db.series.push({id,name:n});return id}}}
// Eingefügter Text -> einzelne Links, egal ob mit Zeilenumbruch oder Leerzeichen getrennt
function splitLinks(t){const f=t.match(/<iframe[\s\S]*?(<\/iframe>|$)/gi)||[];return[...f,...t.replace(/<iframe[\s\S]*?(<\/iframe>|$)/gi,' ').split(/\s+/).flatMap(x=>x.split(/,(?=https?:)/))].map(x=>x.trim()).filter(Boolean)}
function linkCand(src){const p=parse(src),x=p&&new URL(p.url),seg=x?plain(x.pathname).split('/').filter(Boolean):[],direct=p&&(p.kind==='video'||p.kind==='audio');
  return p&&{src,p,path:direct?seg.join('/'):'',name:direct?seg.at(-1).replace(/\.[^.]+$/,''):x.host.replace(/^www\./,'')}}
function addDialog(fs,sid=page()){
  const ta=el('textarea',{rows:5,placeholder:'https://…/folge-1.mp4\nhttps://…/folge-2.mp4',autocapitalize:'none',autocomplete:'off',spellcheck:false}),err=el('p',{className:'err',role:'alert'}),save=el('input',{type:'checkbox',checked:true});
  const good=()=>fs?fs.map(f=>({f,path:f.webkitRelativePath||f.name,name:f.name.replace(/\.[^.]+$/,'')})):splitLinks(ta.value).map(linkCand).filter(Boolean);
  // Dateien natürlich sortieren, damit Folge 2 vor Folge 10 kommt
  if(fs)fs.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,'de',{numeric:true}));
  const so=sorter(good,seriesOf(sid)?sid:'');ta.oninput=()=>{err.textContent='';so.paint()};
  show('Hinzufügen',el('form',{async onsubmit(ev){ev.preventDefault();if(busy)return;
      const c=good(),bad=fs?0:splitLinks(ta.value).length-c.length;
      if(!c.length){err.textContent=ta.value.trim()?'Darin ist kein gültiger Link. Links beginnen mit https://.':'Füge zuerst einen Link ein.';ta.focus();return}
      if(bad){err.textContent=`${plural(bad,'Eintrag ist','Einträge sind')} kein gültiger Link. Bitte korrigieren oder entfernen.`;return}
      const plan=so.plan(),id=so.target();if(id===null)return;
      dlg.close();fs?await addFiles(c,plan,id,save.checked):addLinks(c,plan,id)}},
    fs?el('p',{},plural(fs.length,'Datei','Dateien')+' ausgewählt'):[field('Direkte Links zu Videos, einer pro Zeile',ta),err,
      el('div',{className:'bar'},btn('Dateien wählen',()=>choose()),canFolder&&btn('Ordner wählen',()=>choose(true)))],
    so.box,fs&&el('label',{className:'check'},save,'In der App speichern (sonst nur bis zum Schließen)'),
    el('div',{className:'bar end'},el('button',{className:'main'},'Hinzufügen'),btn('Abbrechen',()=>dlg.close()))));
  if(!fs)ta.focus()}
function done(ok,skip,id,err){say(err||(ok?`${ok} hinzugefügt`:'Nichts Neues')+(skip?`, ${skip} schon vorhanden`:'')+'.',!!err);if(id&&eps(id).length)go(id);else render()}
function addLinks(c,plan,id){let ok=0,skip=0;const neu=[];
  c.forEach((x,i)=>{if(db.links.some(l=>parse(l.src).url===x.p.url)){skip++;return}
    const it={...norm({...plan[i],sid:id,kind:x.p.kind,added:Date.now()-i}),src:x.src};db.links.push(it);neu.push(it);ok++});
  if(id&&!eps(id).length)db.series=db.series.filter(s=>s.id!==id);
  if(saveDb())done(ok,skip,id);else render();probe(neu)}
async function addFiles(c,plan,id,store){
  busy=true;let ok=0,skip=0,err='';const neu=[];if(store)try{await navigator.storage?.persist?.()}catch{}
  for(const[i,x]of c.entries()){const f=x.f,same=y=>y.size===f.size&&y.fname===f.name;
    if(files.some(y=>same(y)&&(!store||!y.file))){skip++;continue}
    say(`Datei ${i+1} von ${c.length} wird geladen …`);
    const m={...norm({...plan[i],sid:id,kind:kindOf(f.name,f.type),added:Date.now()-i}),size:f.size,fname:f.name};
    if(store)try{await tx('readwrite',(a,b)=>{b.put(f,m.id);a.put(m)})}
      catch(e){err=e?.name==='QuotaExceededError'?'Dafür ist nicht genug Speicher frei.':'Speichern hat nicht geklappt: '+(e?.message||e);break}
    files=files.filter(y=>!same(y));const it=store?m:{...m,file:f};files.push(it);neu.push(it);ok++}
  if(id&&!eps(id).length)db.series=db.series.filter(s=>s.id!==id);saveDb();busy=false;done(ok,skip,id,err);probe(neu)}
// Längen im Hintergrund auslesen, eine nach der anderen
const blobOf=async it=>it.file||tx('readonly',(a,b)=>b.get(it.id));
let probing=Promise.resolve();
function probe(its){probing=probing.then(async()=>{let hit=0;
  for(const it of its)if((it.kind==='video'||it.kind==='audio')&&!it.dur){let u='';
    try{u=it.src?parse(it.src).url:URL.createObjectURL(await blobOf(it));const d=await new Promise(ok=>{const v=el('video',{preload:'metadata',muted:true}),end=x=>{clearTimeout(t);v.onerror=v.onloadedmetadata=null;v.removeAttribute('src');v.load();ok(x)},t=setTimeout(()=>end(0),8000);
      v.onloadedmetadata=()=>end(isFinite(v.duration)?v.duration:0);v.onerror=()=>end(0);v.src=u;v.load()});if(d&&!it.dur){it.dur=d;keep(it);hit++}}catch{}
    if(u.startsWith('blob:'))URL.revokeObjectURL(u)}
  if(hit&&!dlg.open)render()})}
// Schon vorhandene einzelne Videos nachträglich einordnen
function sortDialog(){const L=loose().sort((a,b)=>title(a).localeCompare(title(b),'de',{numeric:true})),on=new Set(),raw=x=>x.fname||(x.src&&linkCand(x.src)?.path)||x.name;
  const so=sorter(()=>L.filter(x=>on.has(x)).map(x=>({path:raw(x),name:x.name}))),err=el('p',{className:'err',role:'alert'});
  show('In Serie einordnen',el('form',{onsubmit(ev){ev.preventDefault();const p=L.filter(x=>on.has(x));if(!p.length){err.textContent='Wähle mindestens ein Video aus.';return}
      const plan=so.plan(),id=so.target();if(id===null)return;if(!id){err.textContent='Wähle eine Serie aus oder lege eine neue an.';return}
      saveDb();p.forEach((x,i)=>{Object.assign(x,plan[i],{sid:id,name:plan[i].name});keep(x)});dlg.close();go(id)}},
    el('div',{className:'checks'},L.map(x=>el('label',{className:'check'},el('input',{type:'checkbox',onchange(){this.checked?on.add(x):on.delete(x);err.textContent='';so.paint()}}),title(x)))),
    so.box,err,el('div',{className:'bar end'},el('button',{className:'main'},'Einordnen'),btn('Abbrechen',()=>dlg.close()))))}
function editDialog(it){const n=el('input',{value:it.name,placeholder:title(it),autocomplete:'off'}),sel=el('select',{},el('option',{value:''},'Keine Serie'),db.series.map(s=>el('option',{value:s.id},s.name))),s=el('input',{type:'number',min:0,max:99,value:it.s}),e=el('input',{type:'number',min:0,max:999,value:it.e}),d=el('input',{type:'checkbox',checked:it.done}),err=el('p',{className:'err',role:'alert'}),pair=el('div',{className:'pair'},field('Staffel',s),field('Folge',e));
  sel.value=seriesOf(it.sid)?it.sid:'';const upd=()=>pair.hidden=!sel.value;sel.onchange=upd;upd();
  show('Bearbeiten',el('form',{onsubmit(ev){ev.preventDefault();Object.assign(it,{name:n.value.trim(),sid:sel.value,s:num(s.value),e:num(e.value)});if(d.checked!==it.done){it.done=d.checked;it.pos=0}keep(it);dlg.close()}},
    field('Name',n),field('Serie',sel),pair,el('label',{className:'check'},d,'Schon gesehen'),err,
    el('div',{className:'bar end'},el('button',{className:'main'},'Sichern'),btn('Abbrechen',()=>dlg.close()),btn('Löschen',async()=>{if(!confirm(`„${title(it)}“ aus der App löschen?${it.src?'':' Das Original bleibt erhalten.'}`))return;
      try{await drop([it]);dlg.close()}catch{err.textContent='Löschen hat nicht geklappt.'}}))))}
function seriesDialog(s){const n=el('input',{value:s.name,required:true,autocomplete:'off'}),err=el('p',{className:'err',role:'alert'}),c=eps(s.id).length;
  show('Serie bearbeiten',el('form',{onsubmit(ev){ev.preventDefault();if(!n.value.trim())return;s.name=n.value.trim();saveDb();dlg.close()}},field('Name',n),err,
    el('div',{className:'bar end'},el('button',{className:'main'},'Sichern'),btn('Abbrechen',()=>dlg.close()),btn('Serie löschen',async()=>{if(!confirm(`„${s.name}“ mit ${plural(c,'Folge','Folgen')} aus der App löschen? Originaldateien bleiben erhalten.`))return;
      try{await drop(eps(s.id));db.series=db.series.filter(x=>x!==s);saveDb();dlg.close();go('')}catch{err.textContent='Löschen hat nicht geklappt.'}}))))}
function lookDialog(){show('Aussehen',el('div',{className:'looks'},Object.entries(LOOKS).map(([k,t])=>{const b=btn(t,()=>{db.look=k;saveDb();dlg.close()},'look-'+k);b.setAttribute('aria-pressed',String(db.look===k));return b})),el('div',{className:'bar end'},btn('Schließen',()=>dlg.close())))}

/* ---------- Player ---------- */
function show(name,...kids){stop();dlg.className='';dlg.setAttribute('aria-label',name);dlg.replaceChildren(el('h2',{},name),...kids.flat().filter(Boolean));if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
let P=null,now=null,objUrl='',turn=0;
function free(){if(objUrl)URL.revokeObjectURL(objUrl);objUrl=''}
function stop(){turn++;mark();now=null;if(P){P.onerror=P.ontimeupdate=P.onended=P.onloadedmetadata=null;P.pause?.();P.remove();P=null}free()}
function mark(){if(!now||!P||!P.duration||!P.currentTime)return;now.pos=P.currentTime;keep(now)}
dlg.onclose=()=>{if(dlg.open)return;stop();dlg.replaceChildren();render()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)mark()});
// AirPlay gibt die Adresse an den Fernseher weiter, er spielt dann selbst. Das geht nur mit Links, nicht mit Dateien aus dem Browser.
const tvBtn=it=>it.src&&P?.webkitShowPlaybackTargetPicker&&btn('Auf Fernseher abspielen',()=>P.webkitShowPlaybackTargetPicker(),'main');
function shareBtn(f,it,note){const x=new File([f],it.fname||it.name||'Video.mp4',{type:f.type||{video:'video/mp4',audio:'audio/mpeg',image:'image/jpeg'}[it.kind]});
  return navigator.canShare?.({files:[x]})&&btn('Teilen',async()=>{try{await navigator.share({files:[x]})}catch(e){if(e.name!=='AbortError'){note.className='err';note.textContent='Teilen hat nicht geklappt.'}}})}
async function play(it){
  mark();const t=++turn,p=it.src?parse(it.src):null;let f=null;
  if(!p){try{f=await blobOf(it)}catch{}if(t!==turn)return;if(!f){say('Diese Datei ist nicht mehr gespeichert. Bitte füge sie neu hinzu.',true);if(dlg.open)dlg.close();return}}
  const old=objUrl;objUrl='';const src=p?p.embed||p.url:objUrl=URL.createObjectURL(f),note=el('p',{role:'status'}),ser=seriesOf(it.sid),L=ser?eps(it.sid):loose(),i=L.indexOf(it),prev=L[i-1],next=L[i+1],media=it.kind==='video'||it.kind==='audio';
  const bad=()=>{note.className='err';note.textContent=it.kind==='image'?'Dieses Bildformat kennt der Browser nicht.':'Das lässt sich hier nicht abspielen. Der Browser kennt das Format nicht oder der Link ist abgelaufen. MP4 mit H.264 läuft fast überall.'};
  now=null;
  if(media){const tag=it.kind.toUpperCase();
    // Dasselbe Videofeld weiterverwenden, damit Vollbild und AirPlay beim Folgenwechsel bestehen bleiben
    if(P?.tagName!==tag){P?.pause?.();P?.remove();P=el(it.kind,{className:'player',controls:true,autoplay:true,playsInline:true,'x-webkit-airplay':'allow'})}
    let last=it.pos;P.onerror=bad;
    P.onloadedmetadata=()=>{if(isFinite(P.duration))it.dur=P.duration;if(it.pos>5&&it.pos<P.duration-10)P.currentTime=it.pos;now=it;it.seen=Date.now();keep(it)};
    P.ontimeupdate=()=>{if(now!==it)return;if(P.duration>60&&P.currentTime>P.duration*.95)it.done=true;if(Math.abs(P.currentTime-last)>5){last=P.currentTime;mark()}};
    P.onended=()=>{now=null;it.done=true;it.pos=0;keep(it);if(ser&&next&&(next.kind==='video'||next.kind==='audio'))play(next)};P.src=src}
  else{P?.pause?.();P?.remove();it.seen=Date.now();if(it.kind==='image')it.done=true;keep(it);
    P=it.kind==='image'?el('img',{className:'player',src,alt:title(it),onerror:bad}):it.kind==='embed'?el('iframe',{className:'player',src,title:title(it),allow:'autoplay; fullscreen; encrypted-media; picture-in-picture',allowFullscreen:true,referrerPolicy:'strict-origin-when-cross-origin',sandbox:'allow-scripts allow-same-origin allow-presentation'}):null}
  if(old)URL.revokeObjectURL(old);
  const info=[el('h2',{},title(it)),ser&&el('p',{},`${ser.name}, ${place(it)}`),note,el('div',{className:'bar'},tvBtn(it),prev&&btn('Vorherige',()=>play(prev)),next&&btn('Nächste',()=>play(next)),f&&shareBtn(f,it,note),
    p&&!media&&btn('Im Browser öffnen',()=>open(p.url,'_blank','noopener'),'main'),btn('Bearbeiten',()=>editDialog(it)),btn('Schließen',()=>dlg.close()))].filter(Boolean);
  dlg.className='play';dlg.setAttribute('aria-label','Player');
  if(P&&P.isConnected&&P.parentNode===dlg){while(P.nextSibling)P.nextSibling.remove();while(P.previousSibling)P.previousSibling.remove();dlg.append(...info)}else dlg.replaceChildren(...[P,...info].filter(Boolean));
  if(!dlg.open)dlg.showModal()}

/* ---------- Seiten ---------- */
const page=()=>{const id=location.hash.slice(1);return seriesOf(id)?id:''};
const go=id=>{if(location.hash.slice(1)===id)render();else location.hash=id};
let was='',season={};
addEventListener('hashchange',()=>{render();scrollTo(0,0)});
const picked=id=>{const l=seasons(id),z=season[id];return l.includes(z)?z:upNext(id)?.s??l[0]};
const hue=t=>{let h=7;for(const c of t)h=(h*31+c.charCodeAt(0))>>>0;return h};
const tools=()=>[btn('Hinzufügen',()=>addDialog(),'main'),btn('Aussehen',lookDialog)];
const empty=()=>el('div',{className:'empty'},el('p',{},'Noch nichts da. Füge direkte Videolinks oder eigene Dateien hinzu. Mehrere Folgen auf einmal werden automatisch zur Serie sortiert.'));

/* Look 1: Kassettenregal */
const BAND=['#d8322a','#1c63b7','#138a56','#ef7d1a','#7a3fa0'];
function spine(big,small,p,key,f,on){const b=el('button',{type:'button',className:'spine'+(on?' on':''),onclick:f,'aria-label':[big,small].filter(Boolean).join(', ')},el('span',{className:'lab'},el('b',{},big),small&&el('i',{},small)),el('span',{className:'tape'},el('u',{})));
  b.style.setProperty('--c',BAND[hue(key)%BAND.length]);b.style.setProperty('--h',(196+hue(key+big+small)%4*5)+'px');b.style.setProperty('--p',p*100+'%');return b}
// Die Spulen zeigen, wie viel Band schon durchgelaufen ist
function cassette(it){const p=part(it),ser=seriesOf(it.sid),r=x=>(15+Math.sqrt(x)*21).toFixed(1),b=el('button',{type:'button',className:'cass',onclick:()=>play(it),'aria-label':`${ser?ser.name+', '+place(it):title(it)} ${it.pos?'weiterschauen':'abspielen'}`});
  b.style.setProperty('--c',BAND[hue(ser?ser.id:it.id)%BAND.length]);
  b.append(el('span',{className:'sticker'},el('b',{},ser?ser.name:title(it)),ser&&el('i',{},place(it)+(it.name?': '+it.name:''))));
  const w=el('span',{className:'win'});w.innerHTML=`<svg viewBox="0 0 300 84" aria-hidden="true"><rect width="300" height="84" rx="6" fill="#0c0c0c"/>${[[70,1-p],[230,p]].map(([x,q])=>`<circle cx="${x}" cy="42" r="${r(q)}" fill="#3a2620"/><circle cx="${x}" cy="42" r="15" fill="#efefea"/><path d="M${x} 30v6M${x} 48v6M${x-12} 42h6M${x+6} 42h6" stroke="#0c0c0c" stroke-width="3"/>`).join('')}<path d="M118 14h64v56h-64z" fill="#1d1d1d"/></svg>`;
  b.append(w,el('span',{className:'go'},it.pos>5?'Weiterschauen':'Abspielen'));return b}
const kassette={
  home(){const it=resume(),L=loose();return[el('header',{},el('h1',{},'Stream'),el('div',{className:'bar'},tools())),!it&&!all().length&&empty(),it&&cassette(it),
    db.series.map(s=>{const l=eps(s.id);return el('section',{className:'shelf'},el('div',{className:'row'},seasons(s.id).map(n=>{const x=l.filter(y=>y.s===n);return spine(s.name,n?`Staffel ${n}`:'Extras',x.filter(y=>y.done).length/x.length,s.id,()=>{season[s.id]=n;go(s.id)})})),
      el('div',{className:'rail'},btn(s.name,()=>go(s.id)),el('span',{},plural(l.length,'Folge','Folgen'))))}),
    L.length>0&&el('section',{className:'shelf'},el('div',{className:'row'},L.map(x=>spine(title(x),'',part(x),x.id,()=>play(x)))),el('div',{className:'rail'},btn('Einordnen',sortDialog),el('span',{},plural(L.length,'einzelnes Video','einzelne Videos'))))]},
  serie(s){const n=picked(s.id),l=eps(s.id).filter(x=>x.s===n),nx=upNext(s.id);return[el('header',{},btn('Zurück zum Regal',()=>go(''),'back'),el('div',{className:'bar'},tools())),
    el('div',{className:'box'},el('div',{className:'row'},seasons(s.id).map(k=>{const x=eps(s.id).filter(y=>y.s===k);return spine(s.name,k?`Staffel ${k}`:'Extras',x.filter(y=>y.done).length/x.length,s.id,()=>{season[s.id]=k;render()},k===n)})),
      el('div',{className:'inlay'},el('h2',{},s.name),el('p',{},n?`Staffel ${n}`:'Extras'),el('ol',{},l.map(x=>el('li',{className:x.done?'seen':x===nx?'next':''},el('button',{type:'button',onclick:()=>play(x)},el('span',{className:'n'},x.e),el('span',{className:'t'},title(x)),el('span',{className:'m'},x.done?'gesehen':mins(x)?mins(x)+' min':''))))),btn('Serie bearbeiten',()=>seriesDialog(s),'quiet')))]}};

/* Look 2: Videotext mit Seitennummern wie früher: 101 bis 199 Serien, ab 300 einzelne Videos */
let clock;
const line=(t,no,f,c='')=>el('button',{type:'button',className:'line '+c,onclick:f},el('span',{className:'t'},t),el('span',{className:'dots','aria-hidden':'true'},'.'.repeat(60)),el('span',{className:'no'},no));
function openPage(n){const s=db.series[n-101],x=loose()[n-300];if(n===100)go('');else if(n>100&&n<300&&s)go(s.id);else if(n>=300&&x)play(x);else return false;return true}
function ttx(no,...body){
  const inp=el('input',{inputMode:'numeric',maxLength:3,value:no,'aria-label':'Seitennummer eingeben',onfocus(){this.value=''},onblur(){this.value=no},oninput(){if(/^\d{3}$/.test(this.value)&&!openPage(+this.value)){this.value='';say('Diese Seite gibt es nicht.')}}});
  const time=el('span',{className:'clock'}),tick=()=>{const d=new Date();time.textContent=`${two(d.getDate())}.${two(d.getMonth()+1)}. ${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`};tick();clearInterval(clock);clock=setInterval(()=>time.isConnected?tick():clearInterval(clock),1000);
  const it=resume();return[el('header',{},inp,el('span',{},'STREAM-Text'),time),...body,el('footer',{},btn('Neu',()=>addDialog(),'rot'),btn('Weiter',()=>it?play(it):say('Noch nichts zum Weiterschauen.'),'gruen'),btn('Übersicht',()=>go(''),'gelb'),btn('Aussehen',lookDialog,'blau'))]}
const text={
  home(){const it=resume(),L=loose(),ser=it&&seriesOf(it.sid);return ttx('100',el('h1',{},'Stream'),!all().length&&empty(),
    it&&el('button',{type:'button',className:'now',onclick:()=>play(it)},el('span',{},it.pos>5?'Hier geht es weiter':'Als Nächstes'),el('b',{},ser?ser.name:title(it)),ser&&el('span',{},place(it))),
    db.series.length>0&&el('h2',{},'Serien'),db.series.map((s,i)=>line(s.name,101+i,()=>go(s.id))),
    L.length>0&&el('h2',{},'Einzelne Videos'),L.map((x,i)=>line(title(x),300+i,()=>play(x),x.done?'seen':'')),L.length>0&&btn('Videos in eine Serie einordnen >',sortDialog,'cmd'))},
  serie(s){const all=seasons(s.id),n=picked(s.id),i=all.indexOf(n),nx=upNext(s.id),l=eps(s.id).filter(x=>x.s===n),turnTo=k=>{season[s.id]=all[(i+k+all.length)%all.length];render()};
    return ttx(String(101+db.series.indexOf(s)),el('h1',{},s.name),el('div',{className:'sub'},all.length>1?btn('<',()=>turnTo(-1)):'',el('span',{},`${n?'Staffel '+n:'Extras'}   ${i+1}/${all.length}`),all.length>1?btn('>',()=>turnTo(1)):''),
      l.map(x=>line(`${two(x.e)} ${title(x)}`,x.done?'gesehen':x.pos>5&&x.dur?Math.round(part(x)*100)+'%':mins(x)?mins(x)+' min':'',()=>play(x),x.done?'seen':x===nx?'cur':'')),btn('Serie bearbeiten >',()=>seriesDialog(s),'cmd'))}};
document.addEventListener('keydown',e=>{if(db.look!=='text'||dlg.open||!/^\d$/.test(e.key)||/INPUT|TEXTAREA/.test(document.activeElement.tagName))return;$('header input')?.focus()});

/* Look 3: Programmheft mit dem eigenen Abendprogramm ab jetzt */
function evening(){const r=recent(),out=[];for(let k=0;k<3&&out.length<6;k++)for(const x of r){const l=eps(x.s.id),y=l.slice(l.indexOf(x.n)).filter(z=>!z.done)[k];if(y&&out.length<6&&(k===0||r.length<4))out.push(y)}
  for(const x of loose())if(out.length<6&&!x.done&&(x.kind==='video'))out.push(x);
  const it=resume(),i=out.indexOf(it);if(i>0)out.unshift(...out.splice(i,1));
  let t=Date.now();return out.map(x=>{const at=t;t=t&&x.dur?t+Math.max(0,x.dur-(x.pos>5?x.pos:0))*1000:0;return{x,at}})}
const uhr=t=>{const d=new Date(t);return`${two(d.getHours())}.${two(d.getMinutes())}`};
const heft={
  home(){const e=evening(),L=loose(),day=new Date().toLocaleDateString('de-DE',{weekday:'long',day:'numeric',month:'long'});
    return[el('header',{},el('h1',{},'Stream'),el('p',{},day),el('div',{className:'bar'},tools())),!all().length&&empty(),
      e.length>0&&el('section',{className:'tonight'},el('h2',{},'Dein Programm'),e.map(({x,at},i)=>{const s=seriesOf(x.sid);return el('button',{type:'button',className:'show'+(i?'':' first'),onclick:()=>play(x)},el('span',{className:'time'},i?at?uhr(at):'danach':'Jetzt'),el('span',{className:'what'},el('b',{},s?s.name:title(x)),el('span',{},s?place(x)+(x.name?': '+x.name:''):'Film',mins(x)?`, ${x.pos>5?'noch '+Math.max(1,Math.round((x.dur-x.pos)/60)):mins(x)} min`:'')))})),
      el('div',{className:'cols'},db.series.length>0&&el('section',{},el('h2',{},'Serien'),[...db.series].sort((a,b)=>a.name.localeCompare(b.name,'de')).map(s=>{const l=eps(s.id),o=l.filter(x=>!x.done).length;return el('button',{type:'button',className:'entry',onclick:()=>go(s.id)},el('b',{},s.name),el('span',{},`${plural(seasons(s.id).length,'Staffel','Staffeln')}, ${o?o+' von '+l.length+' offen':'alles gesehen'}`))})),
        L.length>0&&el('section',{className:'b'},el('h2',{},'Einzeln'),L.map(x=>el('button',{type:'button',className:'entry'+(x.done?' seen':''),onclick:()=>play(x)},el('b',{},title(x)),el('span',{},x.done?'gesehen':mins(x)?mins(x)+' min':''))),btn('In Serie einordnen',sortDialog,'quiet')))]},
  serie(s){const l=eps(s.id),nx=upNext(s.id);return[el('header',{className:'small'},btn('Zurück zum Programm',()=>go(''),'back'),el('h1',{},s.name),el('div',{className:'bar'},tools(),btn('Serie bearbeiten',()=>seriesDialog(s)))),
    el('div',{className:'cols'},seasons(s.id).map((n,i)=>el('section',{className:i%2?'b':''},el('h2',{},n?`Staffel ${n}`:'Extras'),l.filter(x=>x.s===n).map(x=>el('button',{type:'button',className:'ep'+(x.done?' seen':x===nx?' next':''),onclick:()=>play(x)},el('span',{className:'time'},x.e),el('span',{className:'what'},el('b',{},title(x)),el('span',{},x.done?'gesehen':x.pos>5&&x.dur?`noch ${Math.max(1,Math.round((x.dur-x.pos)/60))} min`:mins(x)?mins(x)+' min':'')))))))]}};

function render(){document.documentElement.dataset.look=db.look;const id=page(),v={kassette,text,heft}[db.look],pos=[...document.querySelectorAll('.row')].map(x=>x.scrollLeft),key=db.look+id;
  document.title=id?seriesOf(id).name+' – Stream':'Stream';$('#main').className=id?'serie':'home';$('#main').replaceChildren(...(id?v.serie(seriesOf(id)):v.home()).flat(9).filter(Boolean));
  if(key===was)document.querySelectorAll('.row').forEach((x,i)=>x.scrollLeft=pos[i]||0);was=key}
loadDb();
tx('readonly',a=>a.getAll()).then(l=>{files=l.map(x=>({...norm({...x,name:x.fname?x.name:x.name.replace(/\.[^.]+$/,'')}),kind:x.kind,size:x.size,fname:x.fname||x.name}))},()=>say('Dieser Browser kann hier keine Dateien speichern.',true)).finally(()=>{loaded=true;render();probe(files.filter(x=>!x.dur))});
