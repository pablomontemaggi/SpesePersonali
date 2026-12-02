
const DRIVE_SCOPE='https://www.googleapis.com/auth/drive.file';
const DRIVE='https://www.googleapis.com/drive/v3';
const SHEETS='https://sheets.googleapis.com/v4/spreadsheets';
const GOOGLE_SETTINGS='spese_30_google';
const kinds={folder:'application/vnd.google-apps.folder',sheet:'application/vnd.google-apps.spreadsheet'};
const idPattern=/^[\w-]{1,250}$/;
let cloud={};
try { cloud=JSON.parse(localStorage.getItem(GOOGLE_SETTINGS))??{}; } catch (_) {}
let expiryTimer;
let session=null, cloudBusy=false, oauthBusy=false, googleReady=false, scriptLoad=null, pickerLoad=null;
let cloudMessage='', backupReceipt='', sheetReceipt='', remoteHistory=[], lastAuto='';
function saveGoogle(next) {
  localStorage.setItem(GOOGLE_SETTINGS,JSON.stringify(next)); cloud=next;
}
function cloudStatus(message){cloudMessage=message;updateCloudStatus();}
function updateCloudStatus(){
  if(!$('google-status'))return;
  $('google-status').textContent=(liveToken()?'Google connesso. ':'Google scollegato o sessione scaduta. ')+cloudMessage;
  $('google-backup-receipt').textContent=backupReceipt;
  $('google-sheet-receipt').textContent=sheetReceipt;
  const history=$('google-history');
  history.innerHTML=options(remoteHistory.map(file=>[file.id,file.name]),history.value);
  $('google-folder').textContent=cloud.folder?.name??'Da scegliere';
  $('google-sheet').textContent=cloud.sheet?.name??'Da scegliere';
  for(const control of document.querySelectorAll('[data-google]')){
    control.disabled=cloudBusy||oauthBusy||
      (control.dataset.action==='authorize'?!googleReady:control.dataset.action!=='prepare-google'&&!liveToken());
  }
}
function renderCloud(){
  const cloudButton=(label,action)=>'<button type="button" data-google data-action="'+action+'">'+label+'</button>';
  return '<details><summary>Configurazione Google</summary><form id="google-config" class="stack">'+
    input('clientId','ID client OAuth Web',cloud.clientId??'','required autocomplete="off"')+
    input('project','Numero progetto Google Cloud',cloud.project??'','required inputmode="numeric"')+
    input('apiKey','Chiave API Picker con restrizioni',cloud.apiKey??'','required autocomplete="off"')+
    '<button>Salva configurazione</button></form></details><div class="actions">'+cloudButton('Carica accesso Google','prepare-google')+
    cloudButton('Collega o rinnova Google','authorize')+cloudButton('Scollega sessione','disconnect-google')+'</div>'+
    '<p role="status" id="google-status" class="sub"></p>'+
    '<div class="row"><span>Cartella Drive · <strong id="google-folder"></strong></span>'+cloudButton('Scegli cartella','pick-folder')+'</div>'+
    '<div class="row"><span>Foglio · <strong id="google-sheet"></strong></span>'+cloudButton('Scegli foglio','pick-sheet')+'</div>'+
    '<div class="actions">'+cloudButton('Salva e verifica in Drive','backup-now')+cloudButton('Aggiorna e verifica Sheets','sheet-now')+'</div>'+
    '<p id="google-backup-receipt" class="sub"></p><p id="google-sheet-receipt" class="sub"></p>'+
    '<label class="check"><input type="checkbox" name="autoBackup" '+(state.autoBackup?'checked':'')+'> Backup e aggiornamento automatici con app aperta e Google collegato</label>'+
    '<div class="actions">'+cloudButton('Carica storico 3.0','load-history')+cloudButton('Scegli JSON precedente da Drive','pick-legacy')+'</div>'+
    '<label>Storico backup 3.0<select id="google-history"></select></label>'+
    '<div class="actions">'+cloudButton('Scarica copia verificata','download-cloud')+cloudButton('Ripristina copia verificata','restore-cloud')+'</div>';
}
document.addEventListener('submit',event=>{
  if(event.target.id!=='google-config')return;
  event.preventDefault();
  if(cloudBusy||oauthBusy){toast('Attendi il completamento dell’operazione Google.');return;}
  try {
    const next=Object.fromEntries([...new FormData(event.target)].map(([k,v])=>[k,v.trim()]));
    requireData(/^[\w.-]+\.apps\.googleusercontent\.com$/.test(next.clientId)&&/^\d+$/.test(next.project)&&/^[\w-]{15,100}$/.test(next.apiKey),'configurazione Google');
    const changed=cloud.clientId!==next.clientId||cloud.project!==next.project;
    saveGoogle(changed?next:{...cloud,...next});
    if(changed)disconnectGoogle(false);
    toast('Configurazione salvata');refreshData();
  } catch(error){toast(error.message,6500);}
});
function liveToken(){return session&&Date.now()<session.until?session.token:null;}
function loadScript(url){
  return new Promise((resolve,reject)=>{
    const script=document.createElement('script');
    const timer=setTimeout(()=>fail(),15000);
    function fail(){clearTimeout(timer);script.remove();reject(new Error('Caricamento Google fallito. Controlla la rete e riprova.'));}
    script.src=url;script.async=true;script.onerror=fail;
    script.onload=()=>{clearTimeout(timer);resolve();}; document.head.append(script);
  });
}
async function prepareGoogle(){
  if(!cloud.clientId)throw new Error('Salva prima la configurazione Google.');
  scriptLoad??=loadScript('https://accounts.google.com/gsi/client').catch(error=>{scriptLoad=null;throw error;});
  await scriptLoad;
  googleReady=true;cloudStatus('Premi Collega o rinnova Google.');
}
function authorize(){
  if(!googleReady||!cloud.clientId)throw new Error('Carica prima l’accesso Google.');
  if(oauthBusy||cloudBusy)return;
  oauthBusy=true;
  const finish=message=>{oauthBusy=false;cloudStatus(message);};
  try {
    google.accounts.oauth2.initTokenClient({
      client_id:cloud.clientId,scope:DRIVE_SCOPE,include_granted_scopes:false,
      callback:response=>{
        if(response.error||!response.access_token||!response.scope?.split(' ').includes(DRIVE_SCOPE)){
          finish('Autorizzazione Drive non concessa.');return;
        }
        session={token:response.access_token,until:Date.now()+Number(response.expires_in)*1000-15000};
        clearTimeout(expiryTimer);
        expiryTimer=setTimeout(()=>{disconnectGoogle(false);cloudStatus('Sessione scaduta. Rinnova Google.');},Math.max(0,session.until-Date.now()));
        lastAuto='';finish('Scegli le destinazioni oppure avvia una verifica.');scheduleCloud();
      },
      error_callback:()=>finish('Finestra Google chiusa o bloccata. Riprova da Safari o Chrome.')
    }).requestAccessToken({prompt:'select_account'});
    updateCloudStatus();
  } catch(error){finish(error.message);}
}
function disconnectGoogle(update=true){
  clearTimeout(expiryTimer);
  session=null;remoteHistory=[];backupReceipt='';sheetReceipt='';lastAuto='';clearTimeout(cloudTimer);
  if(update)cloudStatus('Sessione locale chiusa.');
}
async function request(url, init={}, as='json'){
  const token=liveToken();
  if(!token)throw new Error('Rinnova l’accesso Google con il pulsante dedicato.');
  const response=await fetch(url,{...init,cache:'no-store',signal:AbortSignal.timeout(30000),
    headers:{...init.headers,Authorization:'Bearer '+token}});
  if(response.status===401){disconnectGoogle(false);throw new Error('Sessione Google scaduta o revocata. Ricollega Google.');}
  if(!response.ok)throw new Error('Google HTTP '+response.status+(
    [403,404].includes(response.status)?' · verifica account, API e selezione in Google Picker.':' · riprova dalla schermata Impostazioni.'));
  return as==='text'?response.text():response.json();
}
const jsonPost=body=>({method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
async function onceCloud(task){
  if(cloudBusy||oauthBusy)return false;
  cloudBusy=true;cloudStatus('Operazione in corso…');
  try{await task();cloudStatus('Operazione completata.');return true;}
  catch(error){cloudStatus(error.message);return false;}
  finally{cloudBusy=false;updateCloudStatus();}
}
function assertPrivate(meta){
  requireData(!meta.trashed&&meta.ownedByMe===true&&!meta.shared&&!meta.driveId,'destinazione: usa un file o una cartella privata di tua proprietà');
}
function fileMeta(id){
  requireData(idPattern.test(id),'ID Drive');
  return request(DRIVE+'/files/'+id+'?fields=id,name,mimeType,parents,size,trashed,shared,ownedByMe,driveId,capabilities(canEdit,canAddChildren),appProperties');
}
async function picker(){
  pickerLoad??=loadScript('https://apis.google.com/js/api.js').then(()=>new Promise((resolve,reject)=>
    gapi.load('picker',{callback:resolve,onerror:reject,ontimeout:reject,timeout:12000}))).catch(()=>{
      pickerLoad=null;throw new Error('Google Picker non disponibile. Riprova.');
    });
  await pickerLoad;
  return google.picker;
}
async function pickFile(kind){
  await onceCloud(async()=>{
    const p=await picker();
    const token=liveToken();
    if(!token)throw new Error('Ricollega Google prima di scegliere un file.');
    const view=new p.DocsView(kind==='folder'?p.ViewId.FOLDERS:p.ViewId.DOCS);
    view.setIncludeFolders(true);
    view.setSelectFolderEnabled(kind==='folder');
    if(kinds[kind])view.setMimeTypes(kinds[kind]);
    const doc=await new Promise((resolve,reject)=>{
      new p.PickerBuilder().addView(view).setAppId(cloud.project).setOAuthToken(token).setDeveloperKey(cloud.apiKey)
        .setOrigin(location.origin).setTitle(kind==='folder'?'Scegli la cartella privata':kind==='sheet'?'Scegli il foglio privato':'Scegli un backup JSON')
        .setCallback(data=>{
          if(data.action===p.Action.PICKED)resolve(data.docs[0]);
          if(data.action===p.Action.CANCEL)resolve(null);
          if(data.action==='error')reject(new Error('Picker non autorizzato. Verifica le impostazioni Google.'));
        }).build().setVisible(true);
    });
    if(!doc)return;
    const meta=await fileMeta(doc.id);
    requireData(!meta.trashed,'file nel cestino');
    if(kind==='legacy'){
      const raw=await readRemote(meta);
      if(meta.appProperties?.sha256) await verifyText(raw,meta.appProperties.sha256);
      const parsed=parseBackup(raw,state);
      showModal('Backup selezionato',meta.name+' · '+parsed.data.expenses.length+' movimenti. '+
        (meta.appProperties?.sha256?'Impronta SHA-256 verificata.':'Impronta originale non disponibile. Il contenuto JSON è stato validato.'),
        'Continua al ripristino',()=>reviewRestore(raw));
      return;
    }
    assertPrivate(meta);
    requireData(meta.mimeType===kinds[kind],'tipo di file selezionato');
    if(kind==='folder'){
      requireData(meta.capabilities?.canAddChildren,'cartella senza permesso di scrittura');
      saveGoogle({...cloud,folder:{id:meta.id,name:meta.name}});backupReceipt='';remoteHistory=[];
    } else {
      requireData(meta.capabilities?.canEdit,'foglio senza permesso di scrittura');
      const old=cloud.sheet?.id===meta.id?cloud.sheet:null;
      saveGoogle({...cloud,sheet:{id:meta.id,name:meta.name,tab:old?.tab??'Spese 3.0 '+genId().slice(0,8)}});sheetReceipt='';
    }
    lastAuto='';
  });
}
async function digest(raw){
  requireData(!!globalThis.crypto?.subtle,'serve HTTPS o localhost per calcolare SHA-256');
  const bytes=new TextEncoder().encode(raw);
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(x=>x.toString(16).padStart(2,'0')).join('');
}
async function verifyText(raw, expected){
  if(await digest(raw)!==expected)throw new Error('Verifica Drive fallita. Il contenuto riletto differisce dalla copia prevista.');
}
function driveQuery(query, fields, pageToken=''){
  return DRIVE+'/files?'+new URLSearchParams({q:query,fields,orderBy:'createdTime desc',pageSize:'100',...(pageToken?{pageToken}:{})});
}
function backupQuery(folder){
  requireData(folder&&idPattern.test(folder.id),'scegli una cartella Drive');
  return "'"+folder.id+"' in parents and trashed = false and appProperties has { key='format' and value='spese30' }";
}
async function readRemote(meta){
  requireData(meta.size&&Number(meta.size)<=FILE_LIMIT,'dimensione della copia Drive');
  return request(DRIVE+'/files/'+meta.id+'?alt=media',{},'text');
}
async function verifyRemote(meta,expected){
  const raw=await readRemote(meta);
  await verifyText(raw,expected);
  parseBackup(raw,{},false);
  return raw;
}
async function saveDrive(snapshot,folder=cloud.folder){
  const query=backupQuery(folder);
  const parent=await fileMeta(folder.id);
  assertPrivate(parent);
  requireData(parent.mimeType===kinds.folder&&parent.capabilities?.canAddChildren,'cartella senza permesso di scrittura');
  const stateHash=await digest(JSON.stringify(snapshot));
  const result=await request(driveQuery(query+" and appProperties has { key='stateHash' and value='"+stateHash+"' }",'files(id,name,size,appProperties)'));
  let file=result.files?.[0];
  let hash;
  if(file) hash=file.appProperties?.sha256;
  else {
    const raw=backupText(snapshot);
    const rawBytes=new TextEncoder().encode(raw);
    requireData(rawBytes.length<=FILE_LIMIT,'backup oltre 8 MiB');
    hash=await digest(raw);
    const mark='spese_'+genId().replace(/-/g,'');
    const stamp=new Date().toISOString().replaceAll(':','-');
    const metadata={name:'Spese-3.0_'+stamp+'.json',mimeType:'application/json',parents:[folder.id],
      appProperties:{format:'spese30',stateHash,sha256:hash}};
    const body=['--'+mark,'Content-Type: application/json; charset=UTF-8','',JSON.stringify(metadata),'--'+mark,
      'Content-Type: application/json; charset=UTF-8','',raw,'--'+mark+'--',''].join('\r\n');
    file=await request('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,name,size,appProperties',
      {method:'POST',headers:{'Content-Type':'multipart/related; boundary='+mark},body});
  }
  const verified=await verifyRemote(file,hash);
  requireData(await digest(JSON.stringify(parseBackup(verified,{},false).data))===stateHash,'la copia Drive non corrisponde allo stato locale');
  return 'Drive verificato · '+file.name;
}
async function readHistory(){
  const query=backupQuery(cloud.folder);
  const rows=[];let cursor='';
  do {
    const response=await request(driveQuery(query,'nextPageToken,files(id,name,size,appProperties)',cursor));
    rows.push(...(response.files??[]));cursor=response.nextPageToken;
  }while(cursor);
  remoteHistory=rows;
}
function sheetRows(snapshot){
  return [['ID','Data','Descrizione','Categoria','Importo EUR','Tipo','Nota','Metodo','ID ricorrente'],
    ...[...snapshot.expenses].sort((a,b)=>a.date.localeCompare(b.date)||a.id.localeCompare(b.id)).map(e=>
      [e.id,e.date,e.desc,e.category,e.amount,e.type==='income'?'Entrata':'Uscita',e.note,e.method,e.recurringId??''])];
}
function gridRows(values){
  return values.map(row=>({values:row.map(value=>({userEnteredValue:typeof value==='number'?{numberValue:value}:{stringValue:value}}))}));
}
async function syncSheet(snapshot,target=cloud.sheet){
  requireData(target&&idPattern.test(target.id)&&/^Spese 3\.0 [\w-]{1,20}$/.test(target.tab),'scegli un foglio Google');
  const meta=await fileMeta(target.id);
  assertPrivate(meta);
  requireData(meta.mimeType===kinds.sheet&&meta.capabilities?.canEdit,'foglio senza permesso di scrittura');
  const url=SHEETS+'/'+target.id;
  const {sheets=[]}=await request(url+'?fields=sheets(properties,developerMetadata)');
  const match=sheets.find(sheet=>sheet.properties.title===target.tab);
  if(match&&!match.developerMetadata?.some(m=>m.metadataKey==='spese30'&&m.metadataValue===target.tab)){
    throw new Error('Il nome della scheda è già in uso. Scegli un altro foglio o scollega la destinazione nelle impostazioni del browser.');
  }
  const tab=match?.properties;
  const rows=sheetRows(snapshot);
  const rowCount=Math.max(rows.length,tab?.gridProperties.rowCount??100);
  const sheetId=tab?.sheetId??(1+Math.floor(Math.random()*2000000000));
  const requests=[];
  if(!tab){
    requests.push({addSheet:{properties:{sheetId,title:target.tab,gridProperties:{rowCount,columnCount:9,frozenRowCount:1}}}});
    requests.push({createDeveloperMetadata:{developerMetadata:{metadataKey:'spese30',metadataValue:target.tab,location:{sheetId},visibility:'DOCUMENT'}}});
  }else if(tab.gridProperties.rowCount<rows.length||tab.gridProperties.columnCount<9){
    requests.push({updateSheetProperties:{properties:{sheetId,gridProperties:{rowCount,columnCount:Math.max(9,tab.gridProperties.columnCount)}},
      fields:'gridProperties.rowCount,gridProperties.columnCount'}});
  }
  requests.push({updateCells:{range:{sheetId,startRowIndex:0,endRowIndex:rowCount,startColumnIndex:0,endColumnIndex:9},
    rows:gridRows(rows),fields:'userEnteredValue'}});
  const body=jsonPost({requests});
  requireData(new TextEncoder().encode(body.body).length<=2*1024*1024,'archivio oltre il limite di invio Sheets (2 MiB)');
  await request(url+':batchUpdate',body);
  const response=await request(url+'/values/'+encodeURIComponent("'"+target.tab+"'!A:I")+'?valueRenderOption=UNFORMATTED_VALUE');
  const actual=response.values??[];
  const same=actual.length===rows.length&&rows.every((row,i)=>row.every((value,j)=>value===(actual[i][j]??'')));
  if(!same)throw new Error('Verifica Sheets fallita. Le righe rilette differiscono dall’archivio inviato.');
  return 'Sheets verificato · '+target.tab+' · '+snapshot.expenses.length+' movimenti';
}
function scheduleCloud(){
  clearTimeout(cloudTimer);
  if(readOnly||!state.autoBackup||!liveToken()||!navigator.onLine||document.visibilityState!=='visible'||!cloud.folder)return;
  const snapshot=normalizeState(state);
  const key=JSON.stringify([snapshot,cloud.folder,cloud.sheet]);
  if(key===lastAuto)return;
  cloudTimer=setTimeout(async()=>{
    if(!liveToken()||!navigator.onLine||document.visibilityState!=='visible'||readOnly)return;
    if(cloudBusy||oauthBusy){scheduleCloud();return;}
    const done=await onceCloud(async()=>{
      backupReceipt='';if(cloud.sheet)sheetReceipt='';
      backupReceipt=await saveDrive(snapshot);
      if(cloud.sheet)sheetReceipt=await syncSheet(snapshot);
    });
    if(done)lastAuto=key;
  },8000);
}
function getCloudCopy(restore){
  const file=remoteHistory.find(entry=>entry.id===$('google-history')?.value);
  if(!file)throw new Error('Carica lo storico e seleziona una copia.');
  return onceCloud(async()=>{
    const raw=await verifyRemote(file,file.appProperties?.sha256);
    if(restore)reviewRestore(raw);
    else downloadJSON(raw,'spese_drive_verificato');
  });
}
const cloudActions={
  'prepare-google':prepareGoogle,authorize,'disconnect-google':()=>disconnectGoogle(),
  'pick-folder':async()=>{await pickFile('folder');scheduleCloud();},
  'pick-sheet':async()=>{await pickFile('sheet');scheduleCloud();},
  'pick-legacy':()=>pickFile('legacy'),
  'backup-now':()=>onceCloud(async()=>{
    requireData(!readOnly,'archivio locale bloccato');
    backupReceipt='';backupReceipt=await saveDrive(normalizeState(state));
  }),
  'sheet-now':()=>onceCloud(async()=>{
    requireData(!readOnly,'archivio locale bloccato');
    sheetReceipt='';sheetReceipt=await syncSheet(normalizeState(state));
  }),
  'load-history':()=>onceCloud(readHistory),
  'download-cloud':()=>getCloudCopy(false),'restore-cloud':()=>getCloudCopy(true)
};

