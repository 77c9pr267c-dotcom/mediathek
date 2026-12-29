'use strict';
// Bei jedem Update erhöhen, zusammen mit version.json und den ?v= in index.html
const VERSION=14,STAND='29.12.2026',NEWS=['Eigene APIs: Videos aus deinen eigenen Quellen anzeigen','Versionsnummer und Hinweis auf Updates','Bestätigung im Browser, wenn ein Server sie verlangt','Mehrere Quellen pro Video mit automatischem Wechsel','Knöpfe für 10 Sekunden zurück und 30 Sekunden vor'];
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
// Serienname aus dem Pfad: Text vor S01E02, vor „Staffel 1“ oder der Ordner darüber
function showName(path){const seg=path.split('/').filter(Boolean),i=seg.findIndex(x=>/(?:staffel|season)[ ._-]*\d/i.test(x)),last=seg.at(-1)||'';
  const a=last.split(/[ ._-]*(?:s\d{1,2}[ ._-]*e\d|(?<!\d)\d{1,2}x\d{2}|(?:staffel|season|folge|episode)[ ._-]*\d)/i)[0],b=i>=0?seg[i].split(/(?:staffel|season)/i)[0]:'',c=i>0?seg[i-1]:'';
  return[a!==last?a:'',b,c].map(tidy).find(x=>x.length>1&&!junk(x)&&!/^(videos?|media|files?|serien?|series|downloads?|stream)$/i.test(x))||''}
const same=t=>t.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
const tidy=t=>(/\s/.test(t)?t:t.replace(/-/g,' ')).replace(/[ ._-]*\b(2160p|1080p|720p|480p|x26[45]|h\.?26[45]|hevc|web[ -]?dl|webrip|bluray|german|deutsch)\b.*$/i,'').replace(/[._]+/g,' ').replace(/^[\s-]+|[\s-]+$/g,'').replace(/\s+/g,' ');
const junk=t=>!t||/^(master|index|playlist|video|stream|output|file|movie)\d*$/i.test(t)||/^(?=.*\d)[\w-]{8,}$/.test(t)&&!/\s/.test(t);

/* ---------- Speicher: Links und Serien im localStorage, Dateien in IndexedDB ---------- */
let db={links:[],series:[],wait:[]},files=[],busy=false,loaded=false;
const imgs={}; // Bilder von Serien und Videos, Schlüssel ist deren id
const norm=x=>({id:String(x.id||uid()),kind:x.kind||'tab',name:String(x.name||''),pos:+x.pos||0,dur:+x.dur||0,done:!!x.done,tried:!!x.tried,seen:+x.seen||0,added:+x.added||Date.now(),sid:String(x.sid||''),s:num(x.s),e:num(x.e),alts:(Array.isArray(x.alts)?x.alts:[]).map(String).filter(parse),cur:Math.max(0,parseInt(x.cur)||0)});
// Alle Quellen eines Videos: zuerst der eigene Link oder die Datei (null), dann die Ersatzlinks
const sources=x=>[x.src||null,...x.alts];
const urlsOf=x=>sources(x).filter(Boolean).map(y=>parse(y).url);
// Angaben zu Dateien aus einer Sicherung, die auf diesem Gerät noch fehlen
const waiting=x=>({...norm(x),fname:String(x.fname),size:+x.size||0});
// Intro einer Serie: von/bis in Sekunden, auto = ohne Nachfrage überspringen
const introOf=x=>x&&+x.to>+x.from&&+x.from>=0?{intro:{from:+x.from,to:+x.to,auto:x.auto!==false}}:{};
// Abspann: Sekunden bis zum Ende, damit er auch bei verschieden langen Folgen passt
const outroOf=x=>x&&+x.left>=3?{outro:{left:+x.left,auto:x.auto!==false}}:{};
function loadDb(){
  try{const d=JSON.parse(localStorage.getItem(KEY+'-2')||'null');
    if(d)db={wait:Array.isArray(d.wait)?d.wait.filter(x=>x?.fname).map(waiting):[],series:(d.series||[]).filter(x=>x?.id&&x.name).map(x=>({id:String(x.id),name:String(x.name),...introOf(x.intro),...outroOf(x.outro)})),links:(d.links||[]).filter(x=>x&&parse(String(x.src))).map(x=>({...norm(x),src:String(x.src),kind:parse(String(x.src)).kind}))};
    else{const old=JSON.parse(localStorage.getItem(KEY)||'[]'); // Links aus der ersten Version übernehmen
      if(Array.isArray(old))db.links=old.filter(x=>x&&parse(String(x.src||x.url))).map((x,i)=>{const src=String(x.src||x.url);return{...norm({name:x.name,added:Date.now()-i}),src,kind:parse(src).kind}})}}catch{}}
function saveDb(){try{localStorage.setItem(KEY+'-2',JSON.stringify(db));return true}catch{say('Hier kann nichts dauerhaft gespeichert werden.',true);return false}}
let dbp;
function openDb(){return dbp||=new Promise((ok,no)=>{const q=indexedDB.open(KEY,1);
  q.onupgradeneeded=()=>{q.result.createObjectStore('meta',{keyPath:'id'});q.result.createObjectStore('blob')};
  q.onsuccess=()=>ok(q.result);q.onerror=()=>{dbp=null;no(q.error)}})}
async function tx(mode,f){const d=await openDb();return new Promise((ok,no)=>{const t=d.transaction(['meta','blob'],mode),q=f(t.objectStore('meta'),t.objectStore('blob'));
  t.oncomplete=()=>ok(q?.result);t.onabort=()=>no(t.error||Error('Speicherfehler'))})}
function setImg(id,data){if(data)imgs[id]=data;else if(imgs[id])delete imgs[id];else return Promise.resolve();
  return tx('readwrite',(a,b)=>data?b.put(data,'img:'+id):b.delete('img:'+id)).catch(()=>{})}
// Verkleinern und als JPEG ablegen
function shrink(n,w,h,max=640){const k=Math.min(1,max/Math.max(w,h)),c=el('canvas',{width:Math.round(w*k),height:Math.round(h*k)});c.getContext('2d').drawImage(n,0,0,c.width,c.height);return c.toDataURL('image/jpeg',.75)}
const keep=it=>{if(it.temp)return;if(it.src)saveDb();else if(!it.file)tx('readwrite',a=>{if(files.includes(it))a.put(it)}).catch(()=>say('Die Änderung konnte nicht gespeichert werden.',true))};
async function drop(its){const f=its.filter(x=>!x.src&&!x.file);if(f.length)await tx('readwrite',(a,b)=>{for(const x of f){a.delete(x.id);b.delete(x.id)}});
  for(const x of its)setImg(x.id,'');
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
function choose(folder,sid){ // picker behalten, sonst räumt Safari das Feld vor der Auswahl weg
  picker=el('input',{type:'file',multiple:true,onchange(){const fs=[...this.files].filter(f=>kindOf(f.name,f.type));if(fs.length)addDialog(fs,sid);else if(this.files.length)say('Darin war kein Video, keine Musik und kein Bild.',true)}});
  if(folder)picker.webkitdirectory=true;else picker.accept='video/*,audio/*,image/*,.mkv,.m4v,.flac';picker.click()}
const canFolder='webkitdirectory'in HTMLInputElement.prototype&&matchMedia('(pointer:fine)').matches;
const field=(t,i)=>el('label',{},el('span',{},t),i);
// Auswahl Serie/Staffel/Folge. cand() liefert [{path,name}], plan() dazu die Einordnung
function sorter(cand,sid=''){
  const sel=el('select',{},el('option',{value:''},'Keine Serie, einzeln ablegen'),db.series.map(s=>el('option',{value:s.id},s.name)),el('option',{value:'neu'},'Neue Serie anlegen …'));sel.value=sid;
  const name=el('input',{autocomplete:'off',placeholder:'Name der Serie'}),s=el('input',{type:'number',min:0,max:99,inputMode:'numeric',value:1}),e=el('input',{type:'number',min:0,max:999,inputMode:'numeric',value:1}),auto=el('input',{type:'checkbox',checked:true});
  const autoL=el('label',{className:'check'},auto,'Staffel und Folge aus den Namen lesen'),nums=el('div',{className:'pair'},field('Staffel',s),field('Erste Folge',e)),nameL=field('Name der neuen Serie',name),list=el('ol',{className:'preview'}),err=el('p',{className:'err',role:'alert'});
  const merge=el('input',{type:'checkbox',checked:true,onchange:()=>paint()}),mergeL=el('label',{className:'check'},merge,'Vorhandene Folgen: als weitere Quelle speichern');
  const next=()=>{const l=eps(sel.value).filter(x=>x.s===num(s.value));e.value=l.length?l.at(-1).e+1:1};
  if(sid){s.value=seasons(sid).at(-1)??1;next()}
  // Selbst eingetippte Namen, gemerkt pro Video, damit sie Änderungen an Staffel oder Links überstehen
  const typed=new Map(),key=x=>x.src||x.path||x.name;
  const plan=()=>auto_plan().map((p,i)=>{const k=key(cand()[i]);return typed.has(k)?{...p,name:typed.get(k).trim()||(sel.value?'':p.name)}:p});
  const auto_plan=()=>{const c=cand();if(!sel.value)return c.map(x=>({name:x.own||(junk(tidy(x.name))?x.name:tidy(x.name)),s:1,e:1}));
    const f=c.map(x=>numbers(x.path)),use=auto.checked&&f.every(Boolean);
    return c.map((x,i)=>{const t=f[i]?tidy(f[i].rest):tidy(x.name);return{name:x.own||(junk(t)?'':t),s:use?f[i].s||num(s.value):num(s.value),e:use?f[i].e:num(e.value)+i}})};
  const paint=()=>{const c=cand(),can=!!sel.value&&c.length>0&&c.every(x=>numbers(x.path));nameL.hidden=sel.value!=='neu';autoL.hidden=!can;nums.hidden=!sel.value||can&&auto.checked;
    const p=plan(),old=eps(sel.value),at=(x,y)=>x.s===y.s&&x.e===y.e,hit=p.map((x,i)=>!!sel.value&&!!c[i].link&&(old.some(y=>at(x,y))||p.slice(0,i).some(y=>at(x,y))));mergeL.hidden=!hit.some(Boolean);list.hidden=!p.length;list.replaceChildren(...p.slice(0,200).map((x,i)=>{const k=key(c[i]),where=sel.value?`${x.s?'S'+x.s+' ':''}F${x.e}`:String(i+1);
      return el('li',{},el('span',{},where),hit[i]&&merge.checked?el('em',{},'Weitere Quelle'):el('input',{value:typed.get(k)??x.name,placeholder:sel.value?`Folge ${x.e}`:x.name,'aria-label':`Name für ${sel.value?`Staffel ${x.s}, Folge ${x.e}`:'Video '+(i+1)}`,autocomplete:'off',enterKeyHint:'done',oninput(){typed.set(k,this.value)},onkeydown(ev){if(ev.key==='Enter'){ev.preventDefault();this.blur()}}}))}),
      ...(p.length>200?[el('li',{},`und ${p.length-200} weitere`)]:[]))};
  let touched=!!sid;const change=()=>{if(seriesOf(sel.value)){s.value=seasons(sel.value).at(-1)??1;next()}else{s.value=1;e.value=1}err.textContent='';paint()};
  sel.onchange=()=>{touched=true;change();if(sel.value==='neu')name.focus()};name.addEventListener('input',()=>touched=true);
  // Heißen alle Videos gleich, die passende Serie vorschlagen, bis selbst gewählt wurde
  const suggest=()=>{if(touched)return paint();const c=cand(),n=c.map(x=>numbers(x.path)?showName(x.path):''),t=n[0]&&n.every(x=>same(x)===same(n[0]))?n[0]:'',old=t&&db.series.find(x=>same(x.name)===same(t)),v=old?old.id:t?'neu':'';
    if(v==='neu')name.value=t;if(sel.value!==v){sel.value=v;change()}else paint()};
  s.oninput=()=>{if(seriesOf(sel.value))next();paint()};e.oninput=auto.onchange=paint;paint();
  return{box:el('div',{},field('Wohin damit?',sel),nameL,autoL,nums,mergeL,el('p',{className:'hint'},'Namen kannst du direkt ändern:'),list,err),paint,suggest,plan,merge:()=>merge.checked,sid:()=>sel.value,
    target(){if(sel.value!=='neu')return sel.value;const n=name.value.trim();if(!n){err.textContent='Gib der Serie einen Namen.';name.focus();return null}
      const old=db.series.find(x=>x.name.toLowerCase()===n.toLowerCase());if(old)return old.id;const id=uid();db.series.push({id,name:n});return id}}}
// Eingefügter Text -> einzelne Links, egal ob mit Zeilenumbruch oder Leerzeichen getrennt
function splitLinks(t){const f=t.match(/<iframe[\s\S]*?(<\/iframe>|$)/gi)||[];return[...f,...t.replace(/<iframe[\s\S]*?(<\/iframe>|$)/gi,' ').split(/\s+/).flatMap(x=>x.split(/,(?=https?:)/))].map(x=>x.trim()).filter(Boolean)}
function linkCand(src){const p=parse(src),x=p&&new URL(p.url),seg=x?plain(x.pathname).split('/').filter(Boolean):[],direct=p&&(p.kind==='video'||p.kind==='audio');
  return p&&{src,p,link:true,path:direct?seg.join('/'):'',name:direct?seg.at(-1).replace(/\.[^.]+$/,''):x.host.replace(/^www\./,'')}}
async function readClip(){try{return await navigator.clipboard.readText()}catch{return null}}
// Ein Tipp: kopierte Links holen und gleich einordnen
async function pasteLinks(){const t=await readClip();if(t===null)return addDialog();addDialog(null,page(),t)}
// cands: schon fertige Einträge aus einer API
function addDialog(fs,sid=page(),text='',cands=null){
  const ta=el('textarea',{rows:5,placeholder:'https://…/folge-1.mp4\nhttps://…/folge-2.mp4',autocapitalize:'none',autocomplete:'off',spellcheck:false}),err=el('p',{className:'err',role:'alert'}),save=el('input',{type:'checkbox',checked:true});
  const good=()=>fs?fs.map(f=>({f,path:f.webkitRelativePath||f.name,name:f.name.replace(/\.[^.]+$/,'')})):cands||splitLinks(ta.value).map(linkCand).filter(Boolean);
  // Dateien natürlich sortieren, damit Folge 2 vor Folge 10 kommt
  if(fs)fs.sort((a,b)=>(a.webkitRelativePath||a.name).localeCompare(b.webkitRelativePath||b.name,'de',{numeric:true}));
  const so=sorter(good,seriesOf(sid)?sid:'');ta.oninput=()=>{err.textContent='';so.suggest()};
  show('Hinzufügen',el('form',{async onsubmit(ev){ev.preventDefault();if(busy)return;
      const c=good(),bad=fs||cands?0:splitLinks(ta.value).length-c.length;
      if(!c.length){err.textContent=ta.value.trim()?'Darin ist kein gültiger Link. Links beginnen mit https://.':'Füge zuerst einen Link ein.';ta.focus();return}
      if(bad){err.textContent=`${plural(bad,'Eintrag ist','Einträge sind')} kein gültiger Link. Bitte korrigieren oder entfernen.`;return}
      const plan=so.plan(),id=so.target();if(id===null)return;
      dlg.close();fs?await addFiles(c,plan,id,save.checked):addLinks(c,plan,id,so.merge())}},
    fs?el('p',{},plural(fs.length,'Datei','Dateien')+' ausgewählt'):cands?el('p',{},plural(cands.length,'Video','Videos')+' ausgewählt'):[field('Direkte Links zu Videos, einer pro Zeile',ta),err,
      el('div',{className:'bar'},navigator.clipboard?.readText&&btn('Einfügen',async()=>{const t=await readClip();if(!t?.trim()){err.textContent=t===null?'Tippe ins Feld und halte gedrückt, um einzufügen.':'Die Zwischenablage ist leer.';return}ta.value=[ta.value.trim(),t.trim()].filter(Boolean).join('\n');ta.oninput()}),btn('Dateien wählen',()=>choose(false,so.sid())),canFolder&&btn('Ordner wählen',()=>choose(true,so.sid())))],
    so.box,fs&&el('label',{className:'check'},save,'In der App speichern (sonst nur bis zum Schließen)'),
    el('div',{className:'bar end'},el('button',{className:'main'},'Hinzufügen'),btn('Abbrechen',()=>dlg.close()))));
  if(fs||cands)so.suggest();else if(text){ta.value=text.trim();ta.oninput();if(!good().length)err.textContent='In der Zwischenablage ist kein Link.'}else ta.focus()}
function done(ok,skip,id,err,extra=0){say(err||[ok&&`${ok} hinzugefügt`,extra&&plural(extra,'weitere Quelle gespeichert','weitere Quellen gespeichert'),skip&&`${skip} schon vorhanden`].filter(Boolean).join(', ')+'.',!!err);if(id&&eps(id).length)go(id);else render()}
function addLinks(c,plan,id,merge){let ok=0,skip=0,extra=0;const neu=[];
  c.forEach((x,i)=>{if(all().some(l=>urlsOf(l).includes(x.p.url))){skip++;return}
    const hit=merge&&id&&eps(id).find(y=>y.s===plan[i].s&&y.e===plan[i].e);if(hit){hit.alts.push(x.src);keep(hit);extra++;return}
    const it={...norm({...plan[i],sid:id,kind:x.p.kind,added:Date.now()-i}),src:x.src};db.links.push(it);if(x.cover)setImg(it.id,x.cover);neu.push(it);ok++});
  if(id&&!eps(id).length)db.series=db.series.filter(s=>s.id!==id);
  if(saveDb())done(ok,skip,id,'',extra);else render();probe(neu)}
async function addFiles(c,plan,id,store){
  busy=true;let ok=0,skip=0,err='';const neu=[];if(store)try{await navigator.storage?.persist?.()}catch{}
  for(const[i,x]of c.entries()){const f=x.f,same=y=>y.size===f.size&&y.fname===f.name;
    if(files.some(y=>same(y)&&(!store||!y.file))){skip++;continue}
    say(`Datei ${i+1} von ${c.length} wird geladen …`);
    const w=db.wait.find(same),m={...norm({...(w&&!id?w:plan[i]),...(w&&{pos:w.pos,dur:w.dur,done:w.done,seen:w.seen}),sid:id||w?.sid||'',kind:kindOf(f.name,f.type),added:Date.now()-i}),size:f.size,fname:f.name};
    if(store)try{await tx('readwrite',(a,b)=>{b.put(f,m.id);a.put(m)})}
      catch(e){err=e?.name==='QuotaExceededError'?'Dafür ist nicht genug Speicher frei.':'Speichern hat nicht geklappt: '+(e?.message||e);break}
    files=files.filter(y=>!same(y));db.wait=db.wait.filter(y=>!same(y));const it=store?m:{...m,file:f};files.push(it);neu.push(it);ok++}
  if(id&&!eps(id).length)db.series=db.series.filter(s=>s.id!==id);saveDb();busy=false;done(ok,skip,id,err);probe(neu)}
// Längen im Hintergrund auslesen, eine nach der anderen
const blobOf=async it=>it.file||tx('readonly',(a,b)=>b.get(it.id));
let probing=Promise.resolve();
// Liest Länge und ein Standbild. Bei fremden Links klappt das Bild nur, wenn deren Server es erlaubt.
function peek(url,cors){return new Promise(ok=>{const v=el('video',{preload:'auto',muted:true,playsInline:true});let dur=0,t=setTimeout(()=>end(''),9000);if(cors)v.crossOrigin='anonymous';
  const end=(img,err)=>{clearTimeout(t);v.onerror=v.onloadeddata=v.onseeked=v.onloadedmetadata=null;v.removeAttribute('src');v.load();ok({dur,img,err})};
  v.onerror=()=>end('',true);v.onloadedmetadata=()=>{dur=isFinite(v.duration)?v.duration:0;if(!v.videoWidth)end('')};
  v.onloadeddata=()=>{v.onseeked=()=>{let i='';try{i=shrink(v,v.videoWidth,v.videoHeight)}catch{}end(i)};v.currentTime=dur?Math.min(dur*.12,240):.1};v.src=url;v.load()})}
function probe(its){probing=probing.then(async()=>{let hit=0;
  for(const it of its){if(it.tried||!all().includes(it))continue;let u='';
    try{if(it.kind==='image'){const b=await createImageBitmap(await blobOf(it));await setImg(it.id,shrink(b,b.width,b.height))}
      else if(it.kind==='video'||it.kind==='audio'){u=it.src?parse(it.src).url:URL.createObjectURL(await blobOf(it));let x=await peek(u,!!it.src);if(x.err&&it.src)x=await peek(u,false);if(x.dur&&!it.dur)it.dur=x.dur;if(x.img&&!imgs[it.id])await setImg(it.id,x.img)}}catch{}
    it.tried=true;keep(it);hit++;if(u.startsWith('blob:'))URL.revokeObjectURL(u)}
  if(hit&&!dlg.open)render()})}
// Schon vorhandene einzelne Videos nachträglich einordnen
function sortDialog(){const L=loose().sort((a,b)=>title(a).localeCompare(title(b),'de',{numeric:true})),on=new Set(),raw=x=>x.fname||(x.src&&linkCand(x.src)?.path)||x.name;
  const so=sorter(()=>L.filter(x=>on.has(x)).map(x=>{const n=x.fname?x.fname.replace(/\.[^.]+$/,''):x.src?linkCand(x.src)?.name||'':'';return{src:x.id,path:raw(x),name:x.name,own:x.name===n||x.name===tidy(n)?'':x.name}})),err=el('p',{className:'err',role:'alert'});
  show('In Serie einordnen',el('form',{onsubmit(ev){ev.preventDefault();const p=L.filter(x=>on.has(x));if(!p.length){err.textContent='Wähle mindestens ein Video aus.';return}
      const plan=so.plan(),id=so.target();if(id===null)return;if(!id){err.textContent='Wähle eine Serie aus oder lege eine neue an.';return}
      saveDb();p.forEach((x,i)=>{Object.assign(x,plan[i],{sid:id,name:plan[i].name});keep(x)});dlg.close();go(id)}},
    el('div',{className:'checks'},L.map(x=>el('label',{className:'check'},el('input',{type:'checkbox',onchange(){this.checked?on.add(x):on.delete(x);err.textContent='';so.paint()}}),title(x)))),
    so.box,err,el('div',{className:'bar end'},el('button',{className:'main'},'Einordnen'),btn('Abbrechen',()=>dlg.close()))))}
// Eigenes Titelbild für Serie oder Video. Die Auswahl gilt sofort, auch ohne „Sichern“
function coverBar(id,err){const box=el('div',{className:'cover'}),paint=()=>box.replaceChildren(...[imgs[id]&&el('img',{src:imgs[id],alt:'Aktuelles Titelbild'}),
    btn(imgs[id]?'Anderes Titelbild':'Titelbild wählen',()=>{picker=el('input',{type:'file',accept:'image/*',async onchange(){if(!this.files[0])return;try{const b=await createImageBitmap(this.files[0]);await setImg(id,shrink(b,b.width,b.height,1000));err.textContent='';paint()}catch{err.textContent='Dieses Bild kann der Browser nicht lesen.'}}});picker.click()}),
    imgs[id]&&btn('Entfernen',()=>{setImg(id,'');paint()})].filter(Boolean));paint();return box}
// Sicherung: Links, Serien, Cover und Fortschritt. Die Videodateien selbst wären dafür zu groß.
const fileInfo=x=>({...norm(x),fname:x.fname,size:x.size});
async function backup(note){
  const ids=new Set([...db.series,...all()].map(x=>x.id)),d={app:'stream',v:1,date:new Date().toISOString(),links:db.links,series:db.series,files:[...files.filter(x=>x.fname).map(fileInfo),...db.wait],imgs:Object.fromEntries(Object.entries(imgs).filter(([k])=>ids.has(k)))};
  const f=new File([JSON.stringify(d)],`Stream-Sicherung-${d.date.slice(0,10)}.json`,{type:'application/json'});
  if(matchMedia('(pointer:coarse)').matches&&navigator.canShare?.({files:[f]})){try{await navigator.share({files:[f]});return}catch(e){if(e.name==='AbortError')return}}
  const u=URL.createObjectURL(f);el('a',{href:u,download:f.name}).click();setTimeout(()=>URL.revokeObjectURL(u),60000);note.textContent='Die Sicherung wurde heruntergeladen.'}
// Lädt dazu, ohne Vorhandenes zu löschen. Bei Doppeltem gewinnt, was zuletzt gesehen wurde.
async function restore(d){
  if(d?.app!=='stream'||!Array.isArray(d.links)||!Array.isArray(d.series))throw Error('falsch');
  const sid={},id={},arr=x=>Array.isArray(x)?x:[];let n=0;
  for(const x of d.series){if(!x?.id||!x.name)continue;const name=String(x.name),old=db.series.find(y=>y.id===x.id)||db.series.find(y=>y.name.toLowerCase()===name.toLowerCase());sid[x.id]=old?old.id:String(x.id);if(!old)db.series.push({id:sid[x.id],name,...introOf(x.intro),...outroOf(x.outro)});else Object.assign(old,!old.intro&&introOf(x.intro),!old.outro&&outroOf(x.outro))}
  const merge=(old,x)=>{const have=urlsOf(old);for(const y of arr(x.alts)){const p=parse(String(y));if(p&&!have.includes(p.url)){have.push(p.url);old.alts.push(String(y))}}const seen=+x.seen||0;if(seen>old.seen)Object.assign(old,{pos:+x.pos||0,done:!!x.done,seen});if(!seriesOf(old.sid)&&sid[x.sid])Object.assign(old,{sid:sid[x.sid],s:num(x.s),e:num(x.e)})};
  for(const x of d.links){const src=String(x?.src||''),p=parse(src);if(!p)continue;const old=db.links.find(y=>parse(y.src).url===p.url);if(old){merge(old,x);id[x.id]=old.id;continue}
    const it={...norm({...x,sid:sid[x.sid]||''}),src,kind:p.kind};if(all().some(y=>y.id===it.id))it.id=uid();id[x.id]=it.id;db.links.push(it);n++}
  for(const x of arr(d.files)){if(!x?.fname)continue;const same=y=>y.fname===x.fname&&y.size===x.size,old=files.find(same);if(old){merge(old,x);id[x.id]=old.id;keep(old)}else if(!db.wait.some(same))db.wait.push(waiting({...x,sid:sid[x.sid]||''}))}
  for(const[k,v]of Object.entries(d.imgs||{})){const t=sid[k]||id[k];if(t&&!imgs[t]&&/^(data:image\/(jpeg|png|webp);base64,|https?:\/\/)/.test(v))await setImg(t,v)}
  if(!saveDb())throw Error('voll');return n}
function backupDialog(){const note=el('p',{role:'status'}),err=el('p',{className:'err',role:'alert'});
  show('Sicherung',el('p',{},'Enthält deine Links, Serien, Cover und den Fortschritt. Die Videodateien sind nicht dabei. Fügst du sie später wieder hinzu, landen sie automatisch in ihrer Serie.'),
    el('div',{className:'bar'},btn('Sicherung speichern',()=>backup(note),'main'),btn('Sicherung laden',()=>{picker=el('input',{type:'file',accept:'.json,application/json',async onchange(){const f=this.files[0];if(!f)return;note.textContent=err.textContent='';
      try{const n=await restore(JSON.parse(await f.text())),w=db.wait.length;note.textContent=`Geladen. ${plural(n,'neuer Link','neue Links')}.`+(w?` ${plural(w,'Videodatei fehlt','Videodateien fehlen')} noch auf diesem Gerät.`:'')}
      catch(e){err.textContent=e.message==='voll'?'Dafür ist nicht genug Speicher frei.':'Das ist keine Stream-Sicherung.'}}});picker.click()})),note,err,el('div',{className:'bar end'},btn('Schließen',()=>dlg.close())))}
function editDialog(it){const n=el('input',{value:it.name,placeholder:title(it),autocomplete:'off'}),sel=el('select',{},el('option',{value:''},'Keine Serie'),db.series.map(s=>el('option',{value:s.id},s.name))),s=el('input',{type:'number',min:0,max:99,value:it.s}),e=el('input',{type:'number',min:0,max:999,value:it.e}),d=el('input',{type:'checkbox',checked:it.done}),err=el('p',{className:'err',role:'alert'}),pair=el('div',{className:'pair'},field('Staffel',s),field('Folge',e));
  const box=el('div',{className:'sources'}),row=(v,n)=>el('input',{value:v,placeholder:'https://…','aria-label':`Link für Quelle ${n}`,autocomplete:'off',autocapitalize:'none',spellcheck:false}),
    addRow=(v='')=>{const i=row(v,box.childElementCount+1);box.append(el('label',{},el('span',{},`Quelle ${box.childElementCount+1}`),i));return i};
  sources(it).forEach(x=>x===null?box.append(el('p',{},'Quelle 1: Datei auf diesem Gerät')):addRow(x));
  // Leere Felder zählen als entfernt, die erste Quelle eines Links muss bleiben
  const readSources=()=>{const v=[...box.querySelectorAll('input')].map(x=>x.value.trim()).filter(Boolean),p=v.map(parse);if(it.src&&!v.length)return'Mindestens eine Quelle muss bleiben.';if(p.some(x=>!x))return'Eine Quelle ist kein gültiger Link. Links beginnen mit https://.';
    if(new Set(p.map(x=>x.url)).size<p.length)return'Zwei Quellen haben denselben Link.';const before=sources(it).join();if(it.src){it.src=v[0];it.kind=p[0].kind;it.alts=v.slice(1)}else it.alts=v;if(sources(it).join()!==before)it.cur=0;return''};
  sel.value=seriesOf(it.sid)?it.sid:'';const upd=()=>pair.hidden=!sel.value;sel.onchange=upd;upd();
  show('Bearbeiten',el('form',{onsubmit(ev){ev.preventDefault();const f=readSources();if(f){err.textContent=f;return}Object.assign(it,{name:n.value.trim(),sid:sel.value,s:num(s.value),e:num(e.value)});if(d.checked!==it.done){it.done=d.checked;it.pos=0}keep(it);dlg.close()}},
    field('Name',n),field('Serie',sel),pair,el('label',{className:'check'},d,'Schon gesehen'),coverBar(it.id,err),box,btn('Weitere Quelle',()=>addRow().focus()),err,
    el('div',{className:'bar end'},el('button',{className:'main'},'Sichern'),btn('Abbrechen',()=>dlg.close()),btn('Löschen',async()=>{if(!confirm(`„${title(it)}“ aus der App löschen?${it.src?'':' Das Original bleibt erhalten.'}`))return;
      try{await drop([it]);dlg.close()}catch{err.textContent='Löschen hat nicht geklappt.'}}))))}
function seriesDialog(s){const n=el('input',{value:s.name,required:true,autocomplete:'off'}),err=el('p',{className:'err',role:'alert'}),c=eps(s.id).length;
  show('Serie bearbeiten',el('form',{onsubmit(ev){ev.preventDefault();if(!n.value.trim())return;s.name=n.value.trim();saveDb();dlg.close()}},field('Name',n),
    coverBar(s.id,err),err,
    el('div',{className:'bar end'},el('button',{className:'main'},'Sichern'),btn('Abbrechen',()=>dlg.close()),btn('Serie löschen',async()=>{if(!confirm(`„${s.name}“ mit ${plural(c,'Folge','Folgen')} aus der App löschen? Originaldateien bleiben erhalten.`))return;
      try{await drop(eps(s.id));setImg(s.id,'');db.series=db.series.filter(x=>x!==s);saveDb();dlg.close();go('')}catch{err.textContent='Löschen hat nicht geklappt.'}}))))}

/* ---------- Player ---------- */
function show(name,...kids){stop();dlg.className='';dlg.setAttribute('aria-label',name);dlg.replaceChildren(el('h2',{},name),...kids.flat().filter(Boolean));if(!dlg.open)dlg.showModal();dlg.scrollTop=0}
let P=null,now=null,objUrl='',turn=0;
function free(){if(objUrl)URL.revokeObjectURL(objUrl);objUrl=''}
function stop(){turn++;mark();now=null;if(P){P.onerror=P.ontimeupdate=P.onended=P.onloadedmetadata=null;P.pause?.();P.remove();P=null}free()}
function mark(){if(!now||!P||!P.duration||!P.currentTime)return;now.pos=P.currentTime;keep(now)}
dlg.onclose=()=>{if(dlg.open)return;stop();dlg.replaceChildren();render()};
document.addEventListener('visibilitychange',()=>{if(document.hidden)mark()});
// AirPlay gibt die Adresse an den Fernseher weiter, er spielt dann selbst. Das geht nur mit Links, nicht mit Dateien aus dem Browser.
const tvBtn=link=>link&&P?.webkitShowPlaybackTargetPicker&&btn('Auf Fernseher abspielen',()=>P.webkitShowPlaybackTargetPicker(),'main');
const down=new Set(); // Server, die in dieser Sitzung schon versagt haben
const hostOf=x=>x?new URL(parse(x).url).host:'';
function shareBtn(f,it,note){const x=new File([f],it.fname||it.name||'Video.mp4',{type:f.type||{video:'video/mp4',audio:'audio/mpeg',image:'image/jpeg'}[it.kind]});
  return navigator.canShare?.({files:[x]})&&btn('Teilen',async()=>{try{await navigator.share({files:[x]})}catch(e){if(e.name!=='AbortError'){note.className='err';note.textContent='Teilen hat nicht geklappt.'}}})}
const leap=(d,label)=>{const b=btn('',()=>{if(P?.duration)P.currentTime=Math.max(0,Math.min(P.duration,P.currentTime+d))});b.setAttribute('aria-label',label);b.append(icon(d<0?'zurueck':'vor'),`${Math.abs(d)} Sek.`);return b};
const leaps=()=>el('div',{className:'leaps'},leap(-10,'10 Sekunden zurück'),leap(30,'30 Sekunden vor'));
const clock=t=>`${Math.floor(t/60)}:${two(Math.floor(t%60))}`;
// Knopf und Einstellung für Intro und Abspann. tick() läuft bei jeder Zeitmeldung des Players mit.
function introUI(ser,onNext){
  let jumped=false,from=null,was=0;const note=el('p',{role:'status'}),auto=el('input',{type:'checkbox',onchange(){if(ser.intro){ser.intro.auto=this.checked;saveDb();jumped=false}}}),autoL=el('label',{className:'check'},auto,'Automatisch überspringen, auch im Vollbild');
  const jump=()=>{jumped=true;P.currentTime=Math.min(ser.intro.to,P.duration||ser.intro.to);skip.hidden=true},skip=btn('Intro überspringen',jump,'main skip');skip.hidden=true;
  const nextB=btn('Nächste Folge',()=>onNext?.(),'main skip');nextB.hidden=true;
  const outNote=el('p',{role:'status'}),outAuto=el('input',{type:'checkbox',onchange(){if(ser.outro){ser.outro.auto=this.checked;saveDb()}}}),outAutoL=el('label',{className:'check'},outAuto,'Danach automatisch die nächste Folge starten'),
    outClear=btn('Abspann löschen',()=>{delete ser.outro;saveDb();paint()}),outSet=btn('Abspann beginnt hier',()=>{const left=P.duration-P.currentTime;if(!(left>=3&&left<P.duration/2)){outNote.className='err';outNote.textContent='Spul dafür an den Anfang des Abspanns, kurz vor dem Ende der Folge.';return}
    ser.outro={left,auto:ser.outro?.auto??true};was=P.duration;saveDb();paint()});
  const clear=btn('Intro löschen',()=>{delete ser.intro;from=null;saveDb();paint()});
  const paint=()=>{const x=ser.intro;autoL.hidden=clear.hidden=!x;auto.checked=!!x?.auto;const o=ser.outro;outAutoL.hidden=outClear.hidden=!o;outAuto.checked=!!o?.auto;nextB.hidden=true;outNote.className='';outNote.textContent=o?`Der Abspann beginnt ${clock(o.left)} vor dem Ende. Gilt für alle Folgen von ${ser.name}.`:'Spul an den Anfang des Abspanns und tippe auf „Abspann beginnt hier“.';skip.hidden=true;note.className='';
    note.textContent=from!==null?`Beginnt bei ${clock(from)}. Spul jetzt ans Ende des Intros und tippe auf „Endet hier“.`:x?`Das Intro geht von ${clock(x.from)} bis ${clock(x.to)}. Gilt für alle Folgen von ${ser.name}.`:'Spul an den Anfang des Intros und tippe auf „Beginnt hier“.'};
  const panel=el('div',{className:'intro',hidden:true},el('h3',{},'Intro'),note,el('div',{className:'bar'},btn('Beginnt hier',()=>{from=P.currentTime<2?0:P.currentTime;paint()}),btn('Endet hier',()=>{const a=from??ser.intro?.from??0,b=P.currentTime;if(b<a+2){note.className='err';note.textContent='Das Ende muss nach dem Anfang liegen. Spul weiter und tippe noch einmal.';return}
    ser.intro={from:a,to:b,auto:ser.intro?.auto??true};from=null;jumped=true;saveDb();paint()}),clear),autoL,el('h3',{},'Abspann'),outNote,el('div',{className:'bar'},outSet,outClear),outAutoL);paint();
  return{skip,nextB,panel,open:btn('Intro und Abspann',()=>{panel.hidden=!panel.hidden;if(!panel.hidden)panel.scrollIntoView({block:'nearest'})}),
    tick(){const x=ser.intro,t=P.currentTime,on=!!x&&panel.hidden&&t>=x.from&&t<x.to-1;if(on&&x.auto&&!jumped)jump();else skip.hidden=!on;
      // Nur beim normalen Durchlaufen weiterschalten. Wer selbst in den Abspann spult, bekommt den Knopf.
      const o=ser.outro,at=o&&P.duration>o.left*2?P.duration-o.left:Infinity,end=!!onNext&&panel.hidden&&t>=at,ran=was<at&&t-was<3;was=t;nextB.hidden=!end;if(end&&ran&&o.auto)onNext()}}}
async function play(it,pick,tried=new Set(),why=''){
  mark();const t=++turn,S=sources(it);let n=pick??Math.min(it.cur,S.length-1);
  if(pick===undefined&&down.has(hostOf(S[n])))n=Math.max(0,S.findIndex(x=>!down.has(hostOf(x))));
  const p=S[n]?parse(S[n]):null,kind=p?p.kind:it.kind,manual=tried.size>=S.length;let f=null,ready=false;
  // Nächste Quelle versuchen, die in diesem Durchgang noch nicht dran war
  const other=()=>{tried.add(n);if(p)down.add(hostOf(S[n]));const k=S.findIndex((_,i)=>!tried.has(i));if(k<0)return false;play(it,k,tried,`Quelle ${n+1} geht gerade nicht. `);return true};
  if(!p){try{f=await blobOf(it)}catch{}if(t!==turn)return;if(!f){if(other())return;say('Diese Datei ist nicht mehr gespeichert. Bitte füge sie neu hinzu.',true);if(dlg.open)dlg.close();return}}
  const old=objUrl;objUrl='';const src=p?p.embed||p.url:objUrl=URL.createObjectURL(f),note=el('p',{role:'status'},why&&`${why}Jetzt läuft Quelle ${n+1}.`),ser=seriesOf(it.sid),L=it.temp?[]:ser?eps(it.sid):loose(),i=L.indexOf(it),prev=L[i-1],next=L[i+1],media=kind==='video'||kind==='audio',skipTo=next&&(next.kind==='video'||next.kind==='audio')?()=>{now=null;it.done=true;it.pos=0;keep(it);play(next)}:null,intro=ser&&media?introUI(ser,skipTo):null;
  // Manche Server wollen erst eine Bestätigung im Browser. Die macht man dort selbst, danach hier noch einmal versuchen.
  const help=media&&p?el('div',{className:'help',hidden:true},el('p',{},'Vielleicht möchte der Server erst eine Bestätigung von dir. Öffne den Link im Browser und bestätige dort, dass du ein Mensch bist. Startet das Video hier danach nicht, schau es direkt im Browser.'),
    el('div',{className:'bar'},btn('Im Browser öffnen',()=>open(p.url,'_blank','noopener'),'main'),btn('Nochmal versuchen',()=>{down.delete(hostOf(S[n]));play(it,n,new Set(S.keys()))}))):null;
  const bad=()=>{if(t!==turn||other())return;if(help)help.hidden=false;note.className='err';note.textContent=manual&&S.length>1?`Quelle ${n+1} lässt sich gerade nicht abspielen. Wähle eine andere.`:S.length>1?'Keine der Quellen lässt sich gerade abspielen. Versuch es später noch einmal oder ändere sie unter „Bearbeiten“.':kind==='image'?'Dieses Bildformat kennt der Browser nicht.':'Das lässt sich hier nicht abspielen. Der Browser kennt das Format nicht oder der Link ist abgelaufen. MP4 mit H.264 läuft fast überall. '+(it.temp?'':'Unter „Bearbeiten“ kannst du eine zweite Quelle hinzufügen.')};
  now=null;
  if(media){const tag=kind.toUpperCase();
    // Dasselbe Videofeld weiterverwenden, damit Vollbild und AirPlay beim Folgenwechsel bestehen bleiben
    if(P?.tagName!==tag){P?.pause?.();P?.remove();P=el(kind,{className:'player',controls:true,autoplay:true,playsInline:true,'x-webkit-airplay':'allow'})}
    let last=it.pos;P.onerror=bad;
    P.onloadedmetadata=()=>{ready=true;if(help&&!help.hidden){help.hidden=true;note.className='';note.textContent=''}if(p)down.delete(hostOf(S[n]));it.cur=n;if(isFinite(P.duration))it.dur=P.duration;if(it.pos>5&&it.pos<P.duration-10)P.currentTime=it.pos;now=it;it.seen=Date.now();keep(it)};
    P.ontimeupdate=()=>{if(now!==it)return;intro?.tick();if(P.duration>60&&P.currentTime>P.duration*.95)it.done=true;if(Math.abs(P.currentTime-last)>5){last=P.currentTime;mark()}};
    P.onended=()=>{now=null;it.done=true;it.pos=0;keep(it);if(ser&&next&&(next.kind==='video'||next.kind==='audio'))play(next)};P.src=src;
    if(S.length>1)setTimeout(()=>{if(!ready&&t===turn)bad()},12000)}
  else{P?.pause?.();P?.remove();it.seen=Date.now();it.cur=n;if(kind==='image')it.done=true;keep(it);
    P=kind==='image'?el('img',{className:'player',src,alt:title(it),onerror:bad}):kind==='embed'?el('iframe',{className:'player',src,title:title(it),allow:'autoplay; fullscreen; encrypted-media; picture-in-picture',allowFullscreen:true,referrerPolicy:'strict-origin-when-cross-origin',sandbox:'allow-scripts allow-same-origin allow-presentation'}):null}
  if(old)URL.revokeObjectURL(old);
  const info=[media&&leaps(),el('h2',{},title(it)),ser&&el('p',{},`${ser.name}, ${place(it)}`),S.length>1&&el('div',{className:'tabs src',role:'group','aria-label':'Quelle'},S.map((x,i)=>{const b=btn(x?`Quelle ${i+1}`:'Datei',()=>{if(i!==n||!ready)play(it,i,new Set(S.keys()))});b.setAttribute('aria-pressed',String(i===n));return b})),note,help,intro?.skip,intro?.nextB,el('div',{className:'bar'},media&&tvBtn(p),prev&&btn('Vorherige',()=>play(prev)),next&&btn('Nächste',()=>play(next)),intro?.open,f&&shareBtn(f,it,note),
    p&&!media&&btn('Im Browser öffnen',()=>open(p.url,'_blank','noopener'),'main'),it.temp?[btn('Hinzufügen',it.temp.add),btn('Zurück',it.temp.back)]:btn('Bearbeiten',()=>editDialog(it)),btn('Schließen',()=>dlg.close())),intro?.panel].filter(Boolean);
  dlg.className='play';dlg.setAttribute('aria-label','Player');
  if(P&&P.isConnected&&P.parentNode===dlg){while(P.nextSibling)P.nextSibling.remove();while(P.previousSibling)P.previousSibling.remove();dlg.append(...info)}else dlg.replaceChildren(...[P,...info].filter(Boolean));
  if(!dlg.open)dlg.showModal()}

/* ---------- Eigene APIs ----------
   Zugangsdaten liegen nur in localStorage auf diesem Gerät und kommen nicht in die Sicherung. */
let apis=[];
const FELDER=[['link','Videolink'],['title','Titel'],['cover','Titelbild'],['series','Serie'],['season','Staffel'],['episode','Folge']];
const pathOk=p=>Array.isArray(p)&&p.every(x=>typeof x==='string'||Number.isInteger(x));
function apiOf(x){const map={};for(const[k]of FELDER)if(pathOk(x.map?.[k]))map[k]=x.map[k];
  return{id:String(x.id||uid()),name:String(x.name||''),url:String(x.url||''),auth:['bearer','header','url'].includes(x.auth)?x.auth:'',header:String(x.header||''),key:String(x.key||''),list:pathOk(x.list)?x.list:[],map}}
function loadApis(){try{const d=JSON.parse(localStorage.getItem(KEY+'-apis')||'[]');if(Array.isArray(d))apis=d.filter(x=>x?.url&&x.map?.link).map(apiOf)}catch{}}
function saveApis(){try{localStorage.setItem(KEY+'-apis',JSON.stringify(apis));return true}catch{return false}}
const dig=(o,p)=>p.reduce((x,k)=>x===null||x===undefined?undefined:x[k],o);
const hatSuche=a=>/\{suche\}/i.test(a.url),hatSeite=a=>/\{seite\}/i.test(a.url);
function apiUrl(a,q,n){const enc=x=>()=>encodeURIComponent(x);
  const x=web(a.url.trim().replace(/\{suche\}/gi,enc(q)).replace(/\{seite\}/gi,enc(n)).replace(/\{key\}/gi,enc(a.key)));
  if(!x)throw Error('Das ist keine gültige Adresse. Sie beginnt mit https://.');
  if(x.protocol==='http:'&&location.protocol==='https:')throw Error('Die Adresse muss mit https:// beginnen. http blockiert der Browser.');return x.href}
async function callApi(a,q='',n=1){const url=apiUrl(a,q,n),headers={};
  if(a.key&&/[^\x21-\x7e\x20]/.test(a.key))throw Error('Im Schlüssel steckt ein ungültiges Zeichen. Kopier ihn noch einmal.');
  if(a.auth==='bearer')headers.Authorization='Bearer '+a.key;
  if(a.auth==='header'){if(!/^[\w-]+$/.test(a.header))throw Error('Trag ein, wie der Header heißt, zum Beispiel X-API-Key.');headers[a.header]=a.key}
  let r;try{r=await fetch(url,{headers,credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(15000)})}
  catch(e){throw Error(e.name==='TimeoutError'?'Die API hat nach 15 Sekunden nicht geantwortet.':navigator.onLine===false?'Gerade keine Internetverbindung.':'Keine Antwort. Entweder stimmt die Adresse nicht oder die API erlaubt keinen Zugriff von anderen Websites (CORS). Das kann nur der Anbieter ändern.')}
  if(!r.ok)throw Error(r.status===401||r.status===403?`Die API lehnt den Zugriff ab (Fehler ${r.status}). Prüf den Schlüssel und wie er gesendet wird.`:r.status===429?'Zu viele Anfragen. Warte kurz und versuch es noch einmal.':r.status===404||r.status===410?`Unter dieser Adresse gibt es nichts (Fehler ${r.status}).`:`Die API meldet Fehler ${r.status}.`);
  try{return{json:await r.json(),url}}catch{throw Error('Die Antwort ist kein JSON. Wahrscheinlich ist das eine normale Webseite und keine API.')}}
// Alle Listen mit Objekten in der Antwort, die längste zuerst
function findLists(o,p=[],out=[]){if(p.length>5||!o||typeof o!=='object')return out;
  if(Array.isArray(o)){if(o.some(x=>x&&typeof x==='object'&&!Array.isArray(x)))out.push({p,n:o.length});return out}
  for(const k of Object.keys(o).slice(0,60))findLists(o[k],[...p,k],out);return out.sort((a,b)=>b.n-a.n)}
// Alle Felder eines Eintrags mit einem Beispielwert
function findFields(items){const out=new Map(),walk=(o,p)=>{if(o===null||o===undefined||o===''||p.length>5||out.size>150)return;
    if(typeof o==='object'){for(const k of Array.isArray(o)?[...o.keys()].slice(0,3):Object.keys(o))walk(o[k],[...p,k])}
    else if(p.length&&!out.has(JSON.stringify(p)))out.set(JSON.stringify(p),{p,v:String(o)})};
  items.slice(0,8).forEach(x=>walk(x,[]));return[...out.values()]}
const absUrl=(v,base)=>{if(typeof v!=='string'||!v.trim()||v.includes('<'))return'';try{return web(new URL(v.trim(),base).href)?.href||''}catch{return''}};
// Rät, welches Feld was ist: nach dem Namen und danach, wie der Wert aussieht
function guess(fields,base){const leaf=f=>String(f.p.findLast(x=>typeof x==='string')||''),best=score=>{let b=null,top=0;for(const f of fields){const x=score(leaf(f),f.v)-f.p.length*.1;if(x>top){top=x;b=f.p}}return b||undefined},isNum=v=>/^\d{1,3}$/.test(v),isUrl=v=>/^(https?:)?\/|^[\w-]+\/.*\.\w+$/.test(v);
  return{link:best((k,v)=>{const u=isUrl(v)&&absUrl(v,base),x=u&&parse(u);return!x?0:x.kind==='video'?6+/mp4|m3u8/i.test(v):x.kind==='embed'?5:x.kind==='audio'?4:/video|stream|file|src/i.test(k)&&!kindOf(new URL(u).pathname)?2:0}),
    title:best((k,v)=>isUrl(v)?0:/^(title|name|titel)$/i.test(k)?4:/title|titel|name/i.test(k)&&!/series|show|serie/i.test(k)?2:0),
    cover:best((k,v)=>!isUrl(v)?0:/thumb|cover|poster|image|img|picture|bild/i.test(k)?4:/\.(jpe?g|png|webp)(\?|$)/i.test(v)?3:0),
    series:best((k,v)=>isNum(v)||isUrl(v)?0:/^(series|show|serie)([_-]?(name|title))?$/i.test(k)?4:0),
    season:best((k,v)=>isNum(v)&&/^(season|staffel)([_-]?(number|nr|no|num))?$/i.test(k)?4:0),
    episode:best((k,v)=>isNum(v)&&/^(episode|folge|ep)([_-]?(number|nr|no|num))?$/i.test(k)?4:0)}}
// Eintrag der API -> Kandidat wie bei eingefügten Links, damit das Einordnen gleich funktioniert
function apiItem(a,o,base){const g=k=>{const v=a.map[k]&&dig(o,a.map[k]);return v===null||v===undefined||typeof v==='object'?'':String(v).trim()};
  const src=absUrl(g('link'),base),p=src&&parse(src);if(!p)return null;
  const clean=t=>t.replace(/\s*\/\s*/g,' ').trim(),name=g('title')||linkCand(src).name,series=clean(g('series')),e=g('episode'),s=g('season')||'1',nr=/^\d{1,3}$/.test(e)&&/^\d{1,2}$/.test(s);
  return{src,p,link:true,name,cover:absUrl(g('cover'),base),info:[series,nr&&`Staffel ${+s}, Folge ${+e}`].filter(Boolean).join(', '),...(nr?{path:`${series} S${two(+s)}E${two(+e)}`,own:name}:{path:clean(name)})}}
const known=u=>all().find(x=>urlsOf(x).includes(u));

function apisDialog(){show('Eigene APIs',el('p',{className:'dim'},apis.length?'Tippe auf eine API, um ihre Videos zu sehen.':'Trag die Adresse einer API ein, die eine Liste mit direkten Videolinks liefert. Stream zeigt die Videos dann hier an.'),
    el('div',{className:'apis'},apis.map(a=>el('div',{className:'eprow'},el('button',{type:'button',className:'ep',onclick:()=>browse(a)},el('span',{className:'t'},el('b',{},a.name),el('small',{},web(a.url.replace(/[{}]/g,''))?.host||''))),round('mehr',`${a.name} bearbeiten`,()=>apiDialog(a),'more')))),
    el('div',{className:'bar end'},btn('API hinzufügen',()=>apiDialog(),'main'),btn('Schließen',()=>dlg.close())))}

function apiDialog(old){const a=old?structuredClone(old):apiOf({}),inp=(v,ph='',o={})=>el('input',{value:v,placeholder:ph,autocomplete:'off',autocapitalize:'none',spellcheck:false,...o});
  const name=inp(a.name,'Zum Beispiel Mein Server',{autocapitalize:'sentences'}),url=el('textarea',{rows:3,value:a.url,placeholder:'https://api.beispiel.de/videos?q={suche}',autocomplete:'off',autocapitalize:'none',spellcheck:false}),
    auth=el('select',{},[['','Kein Schlüssel'],['bearer','Als Bearer-Token'],['header','In einem eigenen Header'],['url','In der Adresse']].map(([v,t])=>el('option',{value:v},t))),
    header=inp(a.header,'X-API-Key'),key=inp(a.key,'',{type:'password'}),test=inp('','Ein Suchwort zum Testen'),headerL=field('Name des Headers',header),keyL=field('Schlüssel',key),testL=field('Testsuche',test),
    err=el('p',{className:'err',role:'alert'}),st=el('p',{role:'status'}),mapBox=el('div',{hidden:true}),go=el('button',{className:'main'},'Verbinden'),save=btn('Sichern',()=>store(),'main');
  auth.value=a.auth;save.hidden=true;let res=null,run=0;
  const put=t=>btn(t.label,()=>{const i=url.selectionStart??url.value.length;url.setRangeText(t.v,i,url.selectionEnd??i,'end');url.focus();paint();reset()});
  const urlKey=btn('Schlüssel',()=>{url.setRangeText('{key}',url.selectionStart,url.selectionEnd,'end');url.focus();reset()});
  const paint=()=>{headerL.hidden=auth.value!=='header';keyL.hidden=!auth.value;urlKey.hidden=auth.value!=='url';testL.hidden=!hatSuche({url:url.value})};
  // Geänderte Zugangsdaten müssen erst wieder geprüft werden
  const reset=()=>{run++;res=null;mapBox.hidden=save.hidden=true;go.hidden=false;go.disabled=false;err.textContent=st.textContent=''};
  const read=()=>{Object.assign(a,{url:url.value.trim(),auth:auth.value,header:header.value.trim(),key:auth.value?key.value.trim():''});a.name=name.value.trim()||web(a.url.replace(/[{}]/g,''))?.host||'API'};
  for(const x of[url,header,key])x.addEventListener('input',()=>{paint();reset()});auth.onchange=()=>{paint();reset()};
  // Zuordnung: Liste wählen, dann Feld für Feld mit Beispielwert
  function mapping(first){const lists=findLists(res.json),items=()=>[dig(res.json,a.list)].flat();
    const j=JSON.stringify,ls=el('select',{onchange(){a.list=JSON.parse(this.value);a.map=guess(findFields(items()),res.url);fields()}},lists.map(l=>el('option',{value:j(l.p)},`${l.p.join(' › ')||'Ganze Antwort'} (${plural(l.n,'Eintrag','Einträge')})`)));
    const keepMap=first&&a.map.link&&lists.some(l=>j(l.p)===j(a.list));
    if(!keepMap){const best=lists.map(l=>({l,m:guess(findFields(dig(res.json,l.p)),res.url)})),b=best.find(x=>x.m.link)||best[0];a.list=b.l.p;a.map=b.m}
    ls.value=j(a.list);const box=el('div'),pre=el('div',{className:'help apipre'});
    const preview=()=>{const l=items().filter(x=>x&&typeof x==='object'),ok=l.map(x=>apiItem(a,x,res.url)).filter(Boolean),z=ok[0];save.hidden=!z;pre.replaceChildren(...(z?[apiRow(z),el('p',{className:'dim'},`${ok.length} von ${plural(l.length,'Eintrag hat','Einträgen haben')} einen Videolink.`+(ok.every(x=>x.p.kind==='tab')?' Die Links zeigen aber auf Webseiten und nicht direkt auf Videos. Sie öffnen sich nur im Browser.':''))]:[el('p',{},'Wähle das Feld mit dem Videolink aus.')]))};
    const fields=()=>{const f=findFields(items());for(const k in a.map)if(a.map[k]&&!f.some(x=>j(x.p)===j(a.map[k]))&&!keepMap)delete a.map[k];
      box.replaceChildren(...FELDER.map(([k,t])=>{const s=el('select',{onchange(){if(this.value)a.map[k]=JSON.parse(this.value);else delete a.map[k];preview()}},el('option',{value:''},k==='link'?'Bitte wählen':'Nicht vorhanden'),f.map(x=>el('option',{value:j(x.p)},`${x.p.join(' › ')}: ${x.v.length>40?x.v.slice(0,40)+'…':x.v}`)));
        if(a.map[k]&&!f.some(x=>j(x.p)===j(a.map[k])))s.append(el('option',{value:j(a.map[k])},a.map[k].join(' › ')));s.value=a.map[k]?j(a.map[k]):'';return field(t,s)}));preview()};
    mapBox.replaceChildren(el('h3',{},'So liest Stream die Antwort'),pre,el('details',{},el('summary',{},'Zuordnung ändern'),lists.length>1&&field('Liste mit den Videos',ls),box));fields();
    if(!a.map.link)mapBox.querySelector('details').open=true;mapBox.hidden=false}
  const connect=async()=>{read();reset();if(a.auth&&!a.key){err.textContent='Trag deinen Schlüssel ein.';key.focus();return}if(a.auth==='url'&&!/\{key\}/i.test(a.url)){err.textContent='Setz den Schlüssel in die Adresse: Tippe an die richtige Stelle und dann auf „Schlüssel“.';return}
    if(hatSuche(a)&&!test.value.trim()){err.textContent='Gib ein Suchwort zum Testen ein.';test.focus();return}
    const t=run;go.disabled=true;st.textContent='Verbinde …';
    try{const r=await callApi(a,test.value.trim());if(t!==run||!st.isConnected)return;if(!findLists(r.json).length)throw Error('Die API antwortet, aber ohne eine Liste mit Einträgen.');res=r;st.textContent='Verbunden.';go.hidden=true;mapping(true)}
    catch(e){if(t!==run)return;st.textContent='';err.textContent=e.message}go.disabled=false};
  function store(){read();const x=apiOf(a),i=apis.findIndex(y=>y.id===a.id),before=apis.slice();if(i<0)apis.push(x);else apis[i]=x;if(!saveApis()){apis=before;err.textContent='Hier kann nichts dauerhaft gespeichert werden.';return}browse(x)}
  show(old?'API bearbeiten':'API hinzufügen',el('form',{onsubmit(ev){ev.preventDefault();if(!res)connect()}},field('Name',name),field('Adresse',url),
    el('p',{className:'hint'},'Platzhalter an der Schreibmarke einsetzen:'),el('div',{className:'bar'},put({label:'Suche',v:'{suche}'}),put({label:'Seite',v:'{seite}'}),urlKey),
    field('Zugang',auth),headerL,keyL,testL,el('p',{className:'dim'},'Der Schlüssel bleibt unverschlüsselt auf diesem Gerät und kommt nicht in die Sicherung. Er geht nur an diese API.'),st,err,mapBox,
    el('div',{className:'bar end'},go,save,btn('Zurück',apisDialog),old&&btn('Löschen',()=>{if(!confirm(`„${old.name}“ löschen? Schon hinzugefügte Videos bleiben erhalten.`))return;apis=apis.filter(x=>x.id!==old.id);saveApis();apisDialog()}))));paint()}

function apiRow(x,onplay,onadd){const pic=el('span',{className:'pic'});pic.style.background=flat(x.src);if(x.cover)pic.append(el('img',{src:x.cover,alt:'',loading:'lazy',referrerPolicy:'no-referrer',onerror(){this.remove()}}));
  const t=el('span',{className:'t'},el('b',{},x.name),el('small',{},[x.info,x.p.kind==='tab'&&'Öffnet im Browser'].filter(Boolean).join(' · '))),has=known(x.p.url);
  return el('div',{className:'apirow'},onplay?el('button',{type:'button',className:'ep',onclick:onplay},pic,t):el('div',{className:'ep'},pic,t),onadd&&(has?el('span',{className:'has',role:'img','aria-label':'Schon in deiner Sammlung'},icon('ok')):round('plus',`${x.name} hinzufügen`,onadd,'go')))}
// Ergebnisse einer API. z hält Suche, Seite und Treffer, damit „Zurück“ aus dem Player wieder hier landet
function browse(a,z={q:'',n:0,items:[],more:false,asked:false,top:0}){let run=0;
  const list=el('div',{className:'apis'}),st=el('p',{role:'status'}),err=el('p',{className:'err',role:'alert'}),more=btn('Mehr laden',()=>load(z.n+1)),addAll=btn('Alle hinzufügen',()=>addDialog(null,'','',z.items.filter(x=>!known(x.p.url))));
  const watch=x=>{z.top=dlg.scrollTop;play({...norm({name:x.name,kind:x.p.kind}),src:x.src,temp:{back:()=>browse(a,z),add:()=>addDialog(null,'','',[x])}})};
  const paint=()=>{list.replaceChildren(...z.items.map(x=>apiRow(x,()=>watch(x),()=>addDialog(null,'','',[x]))));more.hidden=!z.more;addAll.hidden=z.items.filter(x=>!known(x.p.url)).length<2;st.textContent=!z.asked?'Gib oben ein Suchwort ein.':z.items.length?'':'Keine Videos gefunden.'};
  async function load(n){const t=++run;err.textContent='';st.textContent='Lade …';more.disabled=true;
    try{const r=await callApi(a,z.q,n);if(t!==run||!list.isConnected)return;const l=dig(r.json,a.list),raw=Array.isArray(l)?l:[],seen=new Set(n>1?z.items.map(x=>x.src):[]),neu=raw.slice(0,300).map(o=>o&&typeof o==='object'?apiItem(a,o,r.url):null).filter(x=>x&&!seen.has(x.src)&&seen.add(x.src));
      z.items=n>1?[...z.items,...neu]:neu;z.n=n;z.asked=true;z.more=hatSeite(a)&&neu.length>0;paint();if(raw.length&&!neu.length&&n===1)st.textContent='Die API liefert Einträge, aber keinen lesbaren Videolink. Prüf die Zuordnung unter „API bearbeiten“.'}
    catch(e){if(t!==run||!list.isConnected)return;paint();st.textContent='';err.textContent=e.message}more.disabled=false}
  const f=el('input',{type:'search',value:z.q,placeholder:'Suchen','aria-label':'Suchen',enterKeyHint:'search'});
  show(a.name,hatSuche(a)&&el('form',{className:'apisuche',onsubmit(ev){ev.preventDefault();const q=f.value.trim();if(!q)return;f.blur();z.q=q;z.items=[];z.more=false;list.replaceChildren();more.hidden=addAll.hidden=true;load(1)}},f,el('button',{className:'main'},'Suchen')),st,err,list,el('div',{className:'bar end'},more,addAll,btn('API bearbeiten',()=>apiDialog(a)),btn('Zurück',apisDialog),btn('Schließen',()=>dlg.close())));
  paint();dlg.scrollTop=z.top;if(!z.asked&&!hatSuche(a))load(1)}

/* ---------- Version ---------- */
let newest=0;
// Fragt immer direkt beim Server nach. null heißt: nicht erreichbar
async function checkVersion(){try{const q=await fetch('version.json?t='+Date.now(),{cache:'no-store',signal:AbortSignal.timeout(8000)}),v=q.ok&&+(await q.json()).version;if(!v)return null;newest=v;const b=$('#update');if(b)b.hidden=newest<=VERSION;return v}catch{return null}}
const reload=()=>location.reload();
async function versionDialog(){const st=el('p',{role:'status'},'Suche nach Updates …'),b=btn('Update laden',reload,'main');b.hidden=true;
  show(`Version ${VERSION}`,el('p',{className:'dim'},`Stand ${STAND}`),st,b,el('h3',{},'Zuletzt neu'),el('ul',{},NEWS.map(x=>el('li',{},x))),el('div',{className:'bar end'},btn('Schließen',()=>dlg.close())));
  const v=await checkVersion();if(!st.isConnected)return;b.hidden=!(v>VERSION);st.textContent=v===null?'Gerade keine Verbindung. Ob es ein Update gibt, lässt sich nicht prüfen.':v>VERSION?`Version ${v} ist da, du nutzt noch Version ${VERSION}.`:'Du hast die neueste Version.'}
document.addEventListener('visibilitychange',()=>{if(!document.hidden)checkVersion()});

/* ---------- Seiten ---------- */
const page=()=>{const id=location.hash.slice(1);return seriesOf(id)?id:''};
const go=id=>{if(location.hash.slice(1)===id)render();else location.hash=id};
let season={};
// Klappt darüber eine lange Serie zu, rutscht die neue sonst aus dem Bild
addEventListener('hashchange',()=>{render();const x=page()&&$('#s-'+page());if(x&&x.getBoundingClientRect().top<0)x.scrollIntoView()});
const picked=id=>{const l=seasons(id),z=season[id];return l.includes(z)?z:upNext(id)?.s??l[0]};
const ICON={zurueck:'<path d="M4 4v5h5M4.6 9A8 8 0 1 1 4 13"/>',vor:'<path d="M20 4v5h-5M19.4 9A8 8 0 1 0 20 13"/>',mehr:'<path d="M5 12h.01M12 12h.01M19 12h.01" stroke-width="3.4"/>',kopie:'<path d="M9 4H6a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V5a1 1 0 0 0-1-1h-3"/><path d="M9 2.8h6v3.4H9zM12 10v7M9 14l3 3 3-3"/>',plus:'<path d="M12 4v16M4 12h16"/>',play:'<path d="M7 4.5v15l12-7.5z" fill="currentColor" stroke-linejoin="round"/>',ok:'<path d="M5 12.5l4.5 4.5L19 7"/>'};
const icon=n=>{const x=el('span',{className:'ico','aria-hidden':'true'});x.innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">${ICON[n]}</svg>`;return x};
const round=(n,label,f,c='')=>{const b=btn('',f,'round '+c);b.setAttribute('aria-label',label);b.append(icon(n));return b};
const wide=(n,t,f,c='')=>{const b=btn('',f,c);b.append(icon(n),t);return b};
const FARBE=['#7c2d3a','#1f4e5f','#5b4a8a','#2f5d3a','#8a4b1c','#27406e'];
const hue=t=>{let h=7;for(const c of t)h=(h*31+c.charCodeAt(0))>>>0;return h};
const flat=id=>FARBE[hue(id)%FARBE.length];
// Bild einer Serie oder eines Videos: eigenes Titelbild, sonst ein Standbild, sonst live das erste Bild des Links, sonst Farbe
function picture(id,its){const has=imgs[id]?id:its.find(x=>imgs[x.id])?.id,box=el('span',{className:'pic'});box.style.background=flat(id);
  if(has){box.append(el('img',{src:imgs[has],alt:'',draggable:false}))}
  else{const v=its.find(x=>x.src&&x.kind==='video');if(v)box.append(el('video',{src:parse(v.src).url+'#t='+Math.max(5,Math.round(v.dur*.12)),muted:true,playsInline:true,preload:'metadata',tabIndex:-1,onerror(){this.remove()}}))}
  return box}
const bar=p=>{const b=el('span',{className:'prog'},el('i'));b.firstChild.style.width=p*100+'%';return b};
const state=x=>x.done?'Gesehen':x.pos>5&&x.dur?`Noch ${Math.max(1,Math.round((x.dur-x.pos)/60))} min`:mins(x)?mins(x)+' min':'';
const ordered=()=>[...db.series].map(s=>({s,l:eps(s.id)})).sort((a,b)=>(lastSeen(b.l)?.seen||0)-(lastSeen(a.l)?.seen||0));
const verb=x=>x.pos>5&&!x.done?'Weiterschauen':'Abspielen';
const tabs=(s,onpick)=>{const l=seasons(s.id),n=picked(s.id);return l.length<2?null:el('div',{className:'tabs',role:'group','aria-label':'Staffel'},l.map(k=>{const b=btn(k?`Staffel ${k}`:'Extras',()=>{season[s.id]=k;render()});b.setAttribute('aria-pressed',String(k===n));return b}))};
const empty=()=>el('div',{className:'empty'},el('h2',{},'Hier landen deine Serien und Filme'),el('p',{},'Füge direkte Videolinks oder Dateien vom iPhone hinzu. Mehrere Folgen auf einmal werden zur Serie.'),wide('plus','Hinzufügen',()=>addDialog(),'cta'));
const more=x=>round('mehr',`${title(x)} bearbeiten`,()=>editDialog(x),'more');
const epRow=(x,nx)=>el('div',{className:'eprow'},el('button',{type:'button',className:'ep'+(x.done?' seen':x===nx?' next':''),onclick:()=>play(x)},el('span',{className:'n'},x.done?icon('ok'):x.e),el('span',{className:'t'},el('b',{},title(x)),el('small',{},state(x)),x.pos>5&&!x.done?bar(part(x)):null)),more(x));

/* Liste: alles auf einer Seite, Serien klappen auf */
let search='';
function view(id){const S=ordered(),L=loose(),box=el('div',{className:'list'});
    const paint=()=>{const q=search.trim().toLowerCase(),hit=t=>t.toLowerCase().includes(q),A=S.filter(({s,l})=>!q||hit(s.name)||l.some(x=>hit(title(x)))),B=L.filter(x=>!q||hit(title(x)));
      box.replaceChildren(...A.map(({s,l})=>{const nx=upNext(s.id),on=id===s.id,b=el('button',{type:'button',className:'open','aria-expanded':String(on),onclick:()=>go(on?'':s.id)},picture(s.id,l),el('span',{className:'t'},el('b',{},s.name),el('small',{},nx?place(nx):l.length?'Alles gesehen':'Noch leer'),nx&&nx.pos>5?bar(part(nx)):null));
          return el('section',{className:on?'item on':'item',id:'s-'+s.id},el('div',{className:'line'},b,nx?round('play',`${s.name} ${verb(nx)}`,()=>play(nx),'go'):null),on?el('div',{className:'inner'},tabs(s),l.filter(x=>x.s===picked(s.id)).map(x=>epRow(x,nx)),el('div',{className:'bar'},btn('Folgen hinzufügen',()=>addDialog(),'soft'),btn('Serie bearbeiten',()=>seriesDialog(s),'soft'))):null)}),
        ...(B.length?[el('h2',{},'Einzelne Videos'),...B.map(x=>el('section',{className:'item'},el('div',{className:'line film'},el('button',{type:'button',className:'open',onclick:()=>play(x)},picture(x.id,[x]),el('span',{className:'t'},el('b',{},title(x)),el('small',{},state(x)),x.pos>5&&!x.done?bar(part(x)):null)),more(x)))),btn('In Serie einordnen',sortDialog,'soft')]:[]),...(q&&!A.length&&!B.length?[el('p',{className:'none'},`Nichts gefunden für „${search}“.`)]:[]))};
    paint();const f=el('input',{type:'search',value:search,placeholder:'Suchen','aria-label':'Suchen',oninput(){search=this.value;paint()}});
    const up=btn('Neue Version da. Tippe hier zum Laden.',reload,'update');up.id='update';up.hidden=newest<=VERSION;
    return[up,el('header',{},el('h1',{},'Stream'),el('div',{className:'bar'},navigator.clipboard?.readText&&round('kopie','Kopierte Links einfügen',pasteLinks,'go'),round('plus','Hinzufügen',()=>addDialog(),'dark'))),all().length||S.length?[f,box]:empty(),el('div',{className:'foot'},btn('APIs',apisDialog,'soft'),btn('Sicherung',backupDialog,'soft'),btn(`Version ${VERSION}`,versionDialog,'soft'))]}

function render(){const id=page();document.title=id?seriesOf(id).name+' – Stream':'Stream';$('#main').replaceChildren(...view(id).flat(9).filter(Boolean))}
loadDb();loadApis();
async function start(){try{files=(await tx('readonly',a=>a.getAll())).map(x=>{if(x.thumb)imgs[x.id]=x.thumb;return{...norm({...x,name:x.fname?x.name:x.name.replace(/\.[^.]+$/,'')}),kind:x.kind,size:x.size,fname:x.fname||x.name}});
    const R=IDBKeyRange.bound('img:','img:\uffff'),k=await tx('readonly',(a,b)=>b.getAllKeys(R)),v=await tx('readonly',(a,b)=>b.getAll(R));k.forEach((x,i)=>imgs[x.slice(4)]=v[i])}
  catch{say('Dieser Browser kann hier keine Dateien speichern.',true)}
  loaded=true;render();checkVersion();
  // Nach einem Update einmal Bescheid sagen
  try{const o=+localStorage.getItem(KEY+'-version')||0;if(o!==VERSION){localStorage.setItem(KEY+'-version',VERSION);if(o||all().length)say(`Stream ist jetzt auf Version ${VERSION}.`)}}catch{}
  probe(all().filter(x=>!x.tried))}
start();
if('serviceWorker'in navigator&&isSecureContext)navigator.serviceWorker.register('sw.js').catch(()=>{});
