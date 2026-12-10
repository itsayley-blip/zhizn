/* Local backups contain all records, preferences and original file bytes. */
const BACKUP_KEYS=['kim-v1','kim-tab','kim-snd','kim-dark'];
const blobData=blob=>new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);reader.readAsDataURL(blob)});
async function allFiles(){const db=await idb();return new Promise((resolve,reject)=>{const tx=db.transaction('f'),store=tx.objectStore('f'),rows=[];const request=store.openCursor();request.onsuccess=()=>{const cursor=request.result;if(cursor){rows.push([cursor.key,cursor.value]);cursor.continue()}};tx.oncomplete=()=>resolve(rows);tx.onerror=()=>reject(tx.error)})}
async function backup(){try{
 const files=await allFiles(),data={format:'zhizn-backup',version:1,created:new Date().toISOString(),storage:Object.fromEntries(BACKUP_KEYS.map(k=>[k,localStorage.getItem(k)])),files:await Promise.all(files.map(async([key,value])=>({key,data:await blobData(value)})))};
 const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='zhizn-'+new Date().toISOString().slice(0,10)+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),60000);localStorage.setItem('zhizn-backup-at',Date.now());toast('Копия скачана. Сохраните её в надёжном месте');
 }catch(e){toast('Не удалось сохранить копию. Проверьте свободное место',6000)}
}
function validateState(s){return s&&s.v===1&&['events','thoughts','docs','scans','sections'].every(k=>Array.isArray(s[k]))&&s.sections.length>0&&s.sections.every(x=>typeof x.id==='string'&&typeof x.name==='string')&&s.fired&&typeof s.fired==='object'}
async function restore(file){try{
 const data=JSON.parse(await file.text());
 if(data.format!=='zhizn-backup'||data.version!==1||!data.storage||!Array.isArray(data.files))throw Error('format');
 const state=JSON.parse(data.storage['kim-v1']);if(!validateState(state))throw Error('state');
 if(data.files.some(f=>typeof f.key!=='string'||typeof f.data!=='string'||!/^data:[^,]*;base64,/.test(f.data)))throw Error('files');
 const rows=data.files.map(f=>{const [header,base64]=f.data.split(',');const raw=atob(base64),bytes=new Uint8Array(raw.length);for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);return [f.key,new Blob([bytes],{type:header.slice(5,-7)})]});
 if(new Set(rows.map(r=>r[0])).size!==rows.length)throw Error('duplicate');
 if(!confirm('Восстановить копию? Нынешние записи и файлы на этом телефоне будут заменены. Сначала сохраните их копию.'))return;
 const before=Object.fromEntries(BACKUP_KEYS.map(k=>[k,localStorage.getItem(k)]));
 try{
  BACKUP_KEYS.forEach(k=>{if(data.storage[k]==null)localStorage.removeItem(k);else{if(typeof data.storage[k]!=='string')throw Error('storage');localStorage.setItem(k,data.storage[k])}});
  const db=await idb();await new Promise((resolve,reject)=>{const tx=db.transaction('f','readwrite'),store=tx.objectStore('f');store.clear();rows.forEach(([k,v])=>store.put(v,k));tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});
 }catch(e){BACKUP_KEYS.forEach(k=>before[k]==null?localStorage.removeItem(k):localStorage.setItem(k,before[k]));throw e}
 MEM.clear();location.reload();
 }catch(e){toast('Не удалось восстановить копию. Проверьте файл и свободное место',7000)}
}
document.addEventListener('click',e=>{if(e.target.closest('[data-a="backup"]'))backup()});
document.addEventListener('change',e=>{if(e.target.id==='restore-file'&&e.target.files[0])restore(e.target.files[0])});
(async()=>{try{if(!localStorage.getItem('zhizn-persist-requested')){await navigator.storage?.persist?.();localStorage.setItem('zhizn-persist-requested','1')}}catch(e){};
 try{const last=Number(localStorage.getItem('zhizn-backup-at'));if(!last)localStorage.setItem('zhizn-backup-at',Date.now());else if(Date.now()-last>=14*86400000){setTimeout(()=>toast('Пора сохранить резервную копию: «?» → «Сохранить копию»',9000),5000)}}catch(e){}})();
let pendingWorker=null,refreshing=false;
function updateToast(worker){pendingWorker=worker;if(document.getElementById('pwa-update'))return;const box=document.createElement('div');box.id='pwa-update';box.className='toast';box.append(document.createTextNode('Есть новая версия '));const button=document.createElement('button');button.className='btn';button.textContent='Обновить';button.onclick=()=>{if(E?.dirty&&!confirm('Обновить приложение? Несохранённые изменения документа будут потеряны.'))return;worker.postMessage({type:'SKIP_WAITING'})};box.append(button);HOST().append(box)}
if('serviceWorker' in navigator){
 navigator.serviceWorker.addEventListener('controllerchange',()=>{if(pendingWorker&&!refreshing){refreshing=true;location.reload()}});
 navigator.serviceWorker.register('./sw.js').then(reg=>{
  if(reg.waiting&&navigator.serviceWorker.controller)updateToast(reg.waiting);
  reg.addEventListener('updatefound',()=>{const worker=reg.installing;worker.addEventListener('statechange',()=>{if(worker.state==='installed'){if(navigator.serviceWorker.controller)updateToast(worker);else toast('Приложение готово к работе без интернета',6000)}})});
 }).catch(()=>toast('Офлайн-копия пока не готова. Откройте сайт с интернетом ещё раз',7000));
}
