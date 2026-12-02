
const euro = new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'});
const fmt = n => euro.format(n);
const h = escapeHTML;
const today = () => localDay();
const sum = rows => rows.reduce((total,row) => total + Math.round(row.amount * 100),0)/100;
const totals = rows => ({income:sum(rows.filter(e=>e.type==='income')), expense:sum(rows.filter(e=>e.type==='expense'))});
const options = (values,actual) => values.map(([value,label]) =>
  '<option value="'+h(value)+'"'+(value===actual?' selected':'')+'>'+h(label)+'</option>').join('');
const pairs = values => values.map(value=>[value,value]);
const select = (name,label,values,actual) => '<label>'+label+'<select name="'+name+'">'+options(values,actual)+'</select></label>';
const input = (name,label,value='',attrs='') => '<label>'+label+'<input name="'+name+'" value="'+h(value)+'" '+attrs+'></label>';
const button = (label,action,id='',style='') => '<button type="button" class="'+style+'" data-action="'+action+'" data-id="'+h(id)+'">'+label+'</button>';
const amountInput = (name,label,value='',zero=false) => input(name,label,value,'required type="number" step="0.01" min="'+(zero?'0':'0.01')+'" max="999999999" inputmode="decimal"');
const card = (title,content) => '<section class="card stack"><h2>'+title+'</h2>'+content+'</section>';
const empty = label => '<p class="sub">'+label+'</p>';
const bar = (value,max) => '<progress aria-label="Avanzamento" max="'+Math.max(max,1)+'" value="'+Math.max(0,Math.min(value,max))+'"></progress>';
const typeOptions = [['expense','Uscita'],['income','Entrata']];
const fields = '<div class="fields">';
const periods = {month:today().slice(0,7),year:today().slice(0,4)};
const filter = {q:'',month:'',type:'',category:'',method:''};
let page = 'home';
let toastTimer;
function toast(message, duration = 3500) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('toast').hidden=true,duration);
}
function showDialog(title, body) {
  $('modal-title').textContent=title;
  $('modal-content').innerHTML=body;
  if (!$('modal').open) $('modal').showModal();
}
function showModal(title,msg,label,action) {
  showDialog(title,'<div class="stack"><p>'+h(msg)+'</p><div class="actions">'+button('Annulla','close')+'<button id="confirm" class="danger">'+h(label)+'</button></div></div>');
  $('confirm').onclick=()=>{$('modal').close(); action();};
}
function openForm(title, content, submit) {
  const expected = persistedRaw;
  showDialog(title,'<form class="stack">'+content+'<div class="actions"><button class="primary">Salva</button>'+button('Annulla','close')+'</div></form>');
  const form=$('modal-content').querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const saveButton=form.querySelector('button.primary');
    saveButton.disabled=true;
    try {
      const values=Object.fromEntries(new FormData(form));
      const changed=await commit(draft=>submit(draft,values),false,expected);
      if (changed !== null) {
        $('modal').close();
        refreshData();
        if (changed) {
          toast('Salvato');
          await applyRecurringPayments();
        }
      }
    } catch (error) { toast(error.message,6500); }
    finally { saveButton.disabled=false; }
  };
  return form;
}
function monthName(month) {
  return civil(month+'-01').toLocaleDateString('it-IT',{month:'long',year:'numeric',timeZone:'UTC'});
}
function heading(title,action='') { return '<div class="heading"><h1>'+title+'</h1>'+action+'</div>'; }
function sorted(rows) { return [...rows].sort((a,b)=>b.date.localeCompare(a.date)); }
function categoriesFor(type) { return state[type==='income'?'incCategories':'categories']; }
function entryList(rows,edit=true) {
  if (!rows.length) return empty('Nessun movimento.');
  return '<div class="list">'+rows.map(row=>{
    const nominal=row.type==='income'?'+':'−';
    return '<article class="row"><div class="entry-label"><h3>'+h(row.desc)+'</h3><p class="sub">'+
      h([row.date.split('-').reverse().join('/'),[state.customEmoji[row.category],row.category].filter(Boolean).join(' '),row.method,row.note].filter(Boolean).join(' · '))+'</p></div><span class="total '+row.type+'">'+nominal+fmt(row.amount)+'</span>'+
      (edit?button('Modifica','edit-entry',row.id):'')+'</article>';
  }).join('')+'</div>';
}
function budgetLine(label, value, max) {
  return '<div class="stack compact"><div class="row"><strong>'+h(label)+'</strong><span>'+fmt(value)+' / '+fmt(max)+'</span></div>'+bar(value,max)+
    (value>max?'<p class="expense">Oltre il limite di '+fmt(value-max)+'</p>':'')+'</div>';
}
function chart(rows) {
  const max=Math.max(1,...rows.flatMap(row=>[row.expense,row.income]));
  return '<div class="stack">'+rows.map(row=>'<div class="chart-row"><strong>'+h(row.label)+'</strong><div>'+
    ['income','expense'].map(type=>'<div class="chart-line"><progress class="'+type+'" aria-label="'+
    (type==='income'?'Entrate':'Uscite')+'" max="'+max+'" value="'+row[type]+'"></progress><span class="'+type+'">'+fmt(row[type])+'</span></div>').join('')+
    '</div></div>').join('')+'</div>';
}
function monthSeries(month,n) {
  const cursor=civil(month+'-01'); cursor.setUTCMonth(cursor.getUTCMonth()-(n-1));
  return Array.from({length:n},()=>{
    const ym=utcDay(cursor).slice(0,7);
    const label=cursor.toLocaleDateString('it-IT',{month:'short',timeZone:'UTC'});
    cursor.setUTCMonth(cursor.getUTCMonth()+1);
    return { label, ...totals(state.expenses.filter(e=>e.date.startsWith(ym))) };
  });
}
function upcoming(limit=3) {
  const now=today(), end=civil(now); end.setUTCFullYear(end.getUTCFullYear()+2);
  return state.recurring.flatMap(rec=>getDueDates({...rec,lastApplied:[now,rec.lastApplied].filter(Boolean).sort().at(-1)},utcDay(end),1)
    .map(date=>({date,rec}))).sort((a,b)=>a.date.localeCompare(b.date)).slice(0,limit);
}
function home() {
  const rows=state.expenses.filter(e=>e.date.startsWith(periods.month));
  const {income,expense}=totals(rows);
  const due=upcoming();
  const catBudgets=Object.entries(state.budgets).filter(([,limit])=>limit>0);
  return heading('Panoramica',button('+ Movimento','edit-entry','','primary'))+
    '<section class="hero"><p class="sub">'+h(monthName(periods.month))+' · Saldo del mese</p><p class="balance">'+fmt(income-expense)+'</p><div class="metrics">'+
    [['Entrate',fmt(income)],['Uscite',fmt(expense)],['Tasso di risparmio',income?new Intl.NumberFormat('it-IT',{style:'percent',maximumFractionDigits:1}).format((income-expense)/income):'—'],
    ['Uscite ricorrenti registrate',fmt(sum(rows.filter(e=>e.type==='expense' && e.recurringId)))]].
    map(([label,value])=>'<div class="metric"><span class="sub">'+label+'</span><strong>'+value+'</strong></div>').join('')+'</div></section>'+
    '<div class="grid">'+card('Budget',input('period-month','Mese',periods.month,'type="month"')+
      (state.monthlyBudget?budgetLine('Budget mensile',expense,state.monthlyBudget):'')+
      catBudgets.map(([name,limit])=>budgetLine(name,sum(rows.filter(e=>e.type==='expense'&&e.category===name)),limit)).join('')+
      (!state.monthlyBudget&&!catBudgets.length?empty('Imposta i limiti in Pianifica.'):''))+
    card('Prossime scadenze',due.length?due.map(({date,rec})=>'<div class="row"><span>'+h(rec.desc)+' <small>'+h(date.split('-').reverse().join('/'))+'</small></span><strong>'+fmt(rec.amount)+'</strong></div>').join(''):empty('Nessun ricorrente attivo.'))+'</div>'+
    '<div class="grid">'+card('Ultimi sei mesi',empty('Entrate in verde · Uscite in rosso')+chart(monthSeries(periods.month,6)))+
    card('Ultimi movimenti',entryList(sorted(rows).slice(0,5),false))+'</div>';
}
function matches(row) {
  const query=filter.q.trim().toLocaleLowerCase('it-IT');
  return (!filter.month||row.date.startsWith(filter.month))&&(!filter.type||row.type===filter.type)&&
    (!filter.category||row.category===filter.category)&&(!filter.method||row.method===filter.method)&&
    [row.desc,row.note,row.category,row.method].join(' ').toLocaleLowerCase('it-IT').includes(query);
}
function renderResults() {
  $('results').innerHTML=entryList(sorted(state.expenses.filter(matches)));
}
function entries() {
  const cats=[...new Set([...state.categories,...state.incCategories,...state.expenses.map(e=>e.category)])].sort();
  const methods=[...new Set([...state.methods,...state.expenses.map(e=>e.method).filter(Boolean)])];
  return heading('Movimenti',button('+ Movimento','edit-entry','','primary'))+
    '<section class="card stack" aria-label="Filtri"><div class="fields">'+input('q','Cerca',filter.q,'type="search"')+
    input('month','Mese',filter.month,'type="month"')+select('type','Tipo',[['','Tutti'],...typeOptions],filter.type)+
    select('category','Categoria',[['','Tutte'],...pairs(cats)],filter.category)+
    select('method','Metodo',[['','Tutti'],...pairs(methods)],filter.method)+'</div>'+button('Azzera filtri','reset-filters')+'</section>'+
    '<section class="card" id="results" aria-label="Risultati"></section>';
}
function editEntry(id) {
  const row=state.expenses.find(item=>item.id===id);
  if (id&&!row) return;
  const item=row??{desc:'',note:'',amount:'',date:today(),type:state.currentType,method:'',category:state.selectedCat};
  const form=openForm(row?'Modifica movimento':'Nuovo movimento',input('desc','Descrizione',item.desc,'required maxlength="8000"')+fields+
    amountInput('amount','Importo in euro',item.amount)+input('date','Data',item.date,'type="date" required')+
    select('type','Tipo',typeOptions,item.type)+select('category','Categoria',[],item.category)+'</div>'+
    select('method','Metodo',[['','Non indicato'],...pairs([...new Set([...state.methods,item.method].filter(Boolean))])],item.method)+
    input('note','Nota',item.note,'maxlength="8000"')+(row?button('Elimina movimento','delete-entry',id,'danger'):''),
    (draft,v)=>{
      const next={...row,...v,id:row?.id??genId(),desc:v.desc.trim(),amount:Number(v.amount)};
      if (row?.recurringId) next.occurrenceDate=row.occurrenceDate??row.date;
      if (row) draft.expenses[draft.expenses.findIndex(e=>e.id===id)]=next;
      else draft.expenses.push(next);
      draft.currentType=v.type; draft.selectedCat=v.category;
    });
  const syncCategories=()=>{
    const names=categoriesFor(form.elements.type.value);
    const current=form.elements.type.value===item.type?item.category:'';
    form.elements.category.innerHTML=options(pairs([...new Set([...names,current].filter(Boolean))]),current);
  };
  form.elements.type.onchange=syncCategories;
  syncCategories();
}
function removeItem(key,id,label) {
  const expected=persistedRaw;
  showModal('Elimina '+label,'Verrà salvata una copia recuperabile dell’archivio.','Elimina',async()=>{
    if (await commit(draft=>{ draft[key]=draft[key].filter(row=>row.id!==id); },true,expected)) {
      refreshData(); toast('Eliminato');
    }
  });
}
function plans() {
  const repeats=state.recurring.map(r=>'<article class="row"><div class="entry-label"><h3>'+h(r.desc)+'</h3><p class="sub">'+
    h(FREQ_LABELS[r.freq]+' · '+fmt(r.amount)+' · '+r.category+(r.paused?' · Sospeso':''))+'</p></div><div class="actions">'+
    button('Modifica','edit-rec',r.id)+button(r.paused?'Riprendi':'Sospendi','pause-rec',r.id)+'</div></article>').join('');
  const goals=state.goals.map(g=>'<article class="stack"><div class="row"><strong>'+h(g.name)+'</strong>'+button('Modifica','edit-goal',g.id)+'</div><p>'+
    fmt(g.saved)+' di '+fmt(g.target)+'</p>'+bar(g.saved,g.target)+'</article>').join('');
  const budgets=Object.entries(state.budgets).filter(([,amount])=>amount>0).map(([name,value])=>'<div class="row"><span>'+h(name)+'</span><strong>'+fmt(value)+'</strong></div>').join('');
  return heading('Pianifica')+card('Ricorrenti',button('+ Ricorrente','edit-rec','','primary')+
    (repeats?'<div class="list">'+repeats+'</div>':empty('Nessun ricorrente.')))+
    '<div class="grid">'+card('Budget mensili',empty(state.monthlyBudget?'Budget complessivo '+fmt(state.monthlyBudget):'Budget complessivo non impostato')+
      budgets+button('Imposta un limite','edit-budget'))+
    card('Obiettivi di risparmio',button('+ Obiettivo','edit-goal','','primary')+
      (goals?'<div class="list">'+goals+'</div>':empty('Nessun obiettivo.')))+'</div>';
}
function editRecurring(id) {
  const row=state.recurring.find(item=>item.id===id);
  if (id&&!row) return;
  const defaultDay=Math.min(Number(today().slice(8)),28);
  const item=row??{desc:'',amount:'',freq:'monthly',day:defaultDay,createdOn:today(),category:state.recSelectedCat,method:''};
  const form=openForm(row?'Modifica ricorrente':'Nuovo ricorrente',input('desc','Descrizione',item.desc,'required maxlength="8000"')+
    amountInput('amount','Importo in euro',item.amount)+select('freq','Frequenza',Object.entries(FREQ_LABELS),item.freq)+
    input('day','Giorno',item.day,'type="number" required min="1"')+'<p class="sub" id="repeat-help"></p>'+
    (!row?input('createdOn','Ripeti dopo il',item.createdOn,'type="date" required'):'')+
    select('category','Categoria',pairs([...new Set([...state.categories,item.category].filter(Boolean))]),item.category)+
    select('method','Metodo',[['','Non indicato'],...pairs([...new Set([...state.methods,item.method].filter(Boolean))])],item.method)+
    (row?button('Elimina ricorrente','delete-rec',id,'danger'):''),
    (draft,v)=>{
      const day=Number(v.day);
      const next={...item,...v,day,id:row?.id??genId(),desc:v.desc.trim(),amount:Number(v.amount)};
      if (row) {
        if (row.freq!==v.freq||row.day!==day) {
          next.lastApplied=[row.lastApplied,today()].filter(Boolean).sort().at(-1);
          if (row.freq!==v.freq) next.createdOn=today();
        }
        draft.recurring[draft.recurring.findIndex(r=>r.id===id)]=next;
      } else draft.recurring.push(next);
      draft.recSelectedCat=v.category;
    });
  const updateDay=()=>{
    const freq=form.elements.freq.value;
    form.elements.day.max=freq==='weekly'?7:28;
    $('repeat-help').textContent=freq==='weekly'?'1 lunedì · 7 domenica':freq==='annual'||freq==='biannual'?
      'Giorno da 1 a 28. Il mese deriva dalla data di partenza.':'Giorno del mese da 1 a 28.';
  };
  form.elements.freq.onchange=updateDay; updateDay();
}
function editBudget() {
  const form=openForm('Limite mensile',select('category','Limite per',[['','Tutte le uscite'],...pairs(state.categories)],'')+
    amountInput('limit','Importo in euro (0 per rimuovere)',state.monthlyBudget,true),(draft,v)=>{
      if (!v.category) draft.monthlyBudget=Number(v.limit);
      else if (Number(v.limit)) Object.defineProperty(draft.budgets,v.category,{value:Number(v.limit),enumerable:true,writable:true,configurable:true});
      else delete draft.budgets[v.category];
    });
  form.elements.category.onchange=()=>{
    const name=form.elements.category.value;
    form.elements.limit.value=name?(own(state.budgets,name)?state.budgets[name]:0):state.monthlyBudget;
  };
}
function editGoal(id) {
  const goal=state.goals.find(g=>g.id===id);
  if(id&&!goal)return;
  openForm(goal?'Modifica obiettivo':'Nuovo obiettivo',input('name','Nome',goal?.name,'required maxlength="500"')+
    amountInput('target','Traguardo in euro',goal?.target)+amountInput('saved','Già accantonato in euro',goal?.saved??0,true)+
    (goal?button('Elimina obiettivo','delete-goal',id,'danger'):''),(draft,v)=>{
      const value={id:goal?.id??genId(),name:v.name.trim(),target:Number(v.target),saved:Number(v.saved)};
      if(goal) draft.goals[draft.goals.findIndex(g=>g.id===id)]=value;
      else draft.goals.push(value);
    });
}
function stats() {
  const year=periods.year;
  const rows=state.expenses.filter(e=>e.date.startsWith(year+'-'));
  const all=totals(rows), previous=totals(state.expenses.filter(e=>e.date.startsWith(String(Number(year)-1)+'-')));
  const byCategory=[...new Set(rows.filter(e=>e.type==='expense').map(e=>e.category))].map(name=>
    [name,sum(rows.filter(e=>e.type==='expense'&&e.category===name))]).sort((a,b)=>b[1]-a[1]);
  const now=today();
  const eligible=year===now.slice(0,4)?Number(now.slice(5,7))-1:0;
  const forecast=eligible?sum(rows.filter(e=>e.type==='expense'&&e.date.slice(0,7)<now.slice(0,7)))*12/eligible:null;
  return heading('Statistiche')+card('Bilancio annuale',select('period-year','Anno',pairs([...new Set([now.slice(0,4),...state.expenses.map(e=>e.date.slice(0,4))])].sort().reverse()),year)+
    '<div class="row"><span class="income">Entrate '+fmt(all.income)+'</span><span class="expense">Uscite '+fmt(all.expense)+'</span><strong>Saldo '+fmt(all.income-all.expense)+'</strong></div>'+
    empty('Variazione del saldo sul '+(Number(year)-1)+' · '+fmt(all.income-all.expense-previous.income+previous.expense))+
    (forecast===null?'':empty('Stima uscite a fine anno · '+fmt(forecast)+' · Proiezione sulla media dei mesi conclusi')))+
    '<div class="grid">'+card('Andamento mensile',empty('Entrate in verde · Uscite in rosso')+chart(monthSeries(year+'-12',12)))+
    card('Uscite per categoria',byCategory.length?byCategory.map(([name,amount])=>'<div><div class="row"><strong>'+h(name)+'</strong><span>'+fmt(amount)+'</span></div>'+bar(amount,all.expense)+'</div>').join(''):empty('Nessuna uscita.'))+'</div>';
}
function editLists() {
  openForm('Aggiungi voce',select('list','Elenco',[['categories','Categorie uscite'],['incCategories','Categorie entrate'],['methods','Metodi di pagamento']],'categories')+
    input('name','Nome','', 'required maxlength="500"')+input('emoji','Emoji facoltativa per la categoria','','maxlength="30"'),(draft,v)=>{
      const name=v.name.trim();
      requireData(name&&!draft[v.list].includes(name),'nome mancante o già presente');
      draft[v.list].push(name);
      if(v.emoji.trim()&&v.list!=='methods') draft.customEmoji[name]=v.emoji.trim();
    });
}
function listSettings() {
  return ['categories','incCategories','methods'].map((key,i)=>
    '<details><summary>'+['Categorie uscite','Categorie entrate','Metodi di pagamento'][i]+'</summary><div class="list">'+
    state[key].map(name=>'<div class="row"><span>'+h([key==='methods'?'':state.customEmoji[name],name].filter(Boolean).join(' '))+'</span>'+
      button('Modifica','rename-list',JSON.stringify([key,name]))+button('Rimuovi','remove-list',JSON.stringify([key,name]))+'</div>').join('')+'</div></details>').join('');
}
function renameList(id) {
  const [key,name]=JSON.parse(id);
  openForm('Modifica voce',input('name','Nome',name,'required maxlength="500"')+(key==='methods'?'':input('emoji','Emoji',state.customEmoji[name]??'','maxlength="30"')),(draft,v)=>{
    const next=v.name.trim();
    requireData(next&&(next===name||!draft[key].includes(next)),'nome già presente');
    draft[key]=draft[key].map(value=>value===name?next:value);
    for(const entry of draft.expenses){
      if(key==='methods'&&entry.method===name) entry.method=next;
      if(key===(entry.type==='income'?'incCategories':'categories')&&entry.category===name) entry.category=next;
    }
    for(const rec of draft.recurring){
      if(key==='methods'&&rec.method===name) rec.method=next;
      if(key==='categories'&&rec.category===name) rec.category=next;
    }
    if(key==='categories'&&next!==name&&own(draft.budgets,name)){
      Object.defineProperty(draft.budgets,next,{value:draft.budgets[name],enumerable:true,configurable:true,writable:true});
      delete draft.budgets[name];
    }
    if(key!=='methods'&&v.emoji.trim()) draft.customEmoji[next]=v.emoji.trim();
    if(key!=='methods'&&!v.emoji.trim()) delete draft.customEmoji[next];
  });
}
function removeList(id) {
  const [key,name]=JSON.parse(id);
  const expected=persistedRaw;
  showModal('Rimuovi voce',name+' sarà tolta dall’elenco. I movimenti già registrati conservano l’etichetta.','Rimuovi',async()=>{
    if(await commit(draft=>{
      requireData(draft[key].length>1,'mantieni almeno una voce');
      const used=draft.recurring.some(rec=>key==='methods'?rec.method===name:key==='categories'&&rec.category===name);
      requireData(!used,'voce usata da un ricorrente');
      draft[key]=draft[key].filter(value=>value!==name);
    },true,expected))refreshData();
  });
}
function settings() {
  return heading('Impostazioni')+card('Preferenze',select('theme','Aspetto',[['auto','Come il dispositivo'],['light','Chiaro'],['dark','Scuro']],state.theme)+
    listSettings()+button('+ Categoria o metodo','edit-lists'))+
    card('Archivio locale','<div class="actions">'+button('Esporta backup JSON','export')+
    '<button data-action="recovery" id="recovery-download">Scarica copia di recupero</button>'+
    button('Scarica archivio originale 2.5','original')+'</div><label>Importa e ripristina un backup <input id="import" type="file" accept=".json,application/json"></label>'+
    button('Elimina tutti i movimenti','clear','','danger'))+
    card('Google Drive e Sheets',renderCloud());
}
function refreshData() {
  document.documentElement.dataset.theme=state.theme;
  document.querySelectorAll('nav button').forEach(button=>{
    if(button.dataset.page===page)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  const details=[...$('main').querySelectorAll('details')].map(e=>e.open);
  $('main').innerHTML=({home,entries,plans,stats,settings})[page]();
  if(page==='entries')renderResults();
  if(page==='settings'){
    $('main').querySelectorAll('details').forEach((e,i)=>e.open=details[i]??false);
    try { $('recovery-download').disabled=!localStorage.getItem(RECOVERY_KEY); } catch (_) {}
    updateCloudStatus();
  }
}
function refreshNetwork() {
  $('network').textContent=navigator.onLine?'Online':'Offline';
  if(navigator.onLine)scheduleCloud();
}
const actions={
  close:()=>$('modal').close(), 'edit-entry':editEntry,'delete-entry':id=>removeItem('expenses',id,'movimento'),
  'edit-rec':editRecurring,'delete-rec':id=>removeItem('recurring',id,'ricorrente'),
  'pause-rec':async id=>{
    if(await commit(draft=>{
      const row=draft.recurring.find(r=>r.id===id);
      row.paused=!row.paused;
      if(!row.paused)row.lastApplied=[row.lastApplied,today()].filter(Boolean).sort().at(-1);
    }))refreshData();
  },
  'reset-filters':()=>{Object.keys(filter).forEach(key=>filter[key]='');refreshData();},
  'edit-budget':editBudget,'edit-goal':editGoal,'delete-goal':id=>removeItem('goals',id,'obiettivo'),
  'edit-lists':editLists,'rename-list':renameList,'remove-list':removeList,export:exportJSON,recovery:downloadRecovery,
  original:()=>{const legacy=localStorage.getItem(MIGRATION_KEY);
    const current=stored();
    let schema;
    try { schema=JSON.parse(current)?.schema; } catch (_) {}
    const raw=legacy??(schema!==3?current:null)??localStorage.getItem('spese_v2');
    if(raw)downloadJSON(raw,'spese_originale_25');else toast('La copia originale sarà salvata alla prima modifica dei dati migrati.');},
  clear:clearAll
};
document.addEventListener('click',async event=>{
  const control=event.target.closest('button');
  if(!control)return;
  if(control.dataset.page){page=control.dataset.page;refreshData();window.scrollTo(0,0);}
  const action=control.dataset.action;
  if(action)try{await (actions[action]??cloudActions[action])(control.dataset.id);}
  catch(error){toast(error.message,6500);}
});
$('main').addEventListener('input',event=>{
  if(page==='entries'&&own(filter,event.target.name)){
    filter[event.target.name]=event.target.value;renderResults();
  }
});
$('main').addEventListener('change',async event=>{
  const field=event.target;
  const value=field.value;
  if(field.id==='import')return importFile(field);
  if(field.name==='period-month'&&validMonth(value)){periods.month=value;refreshData();}
  if(field.name==='period-year'){periods.year=value;refreshData();}
  if(field.name==='theme'||field.name==='autoBackup'){
    const key=field.name;
    await commit(draft=>{draft[key]=key==='theme'?value:field.checked;});
    if(!state.autoBackup)clearTimeout(cloudTimer);
    refreshData();
  }
});
window.addEventListener('storage',event=>{
  if(event.key===STORAGE_KEY||event.key===null){load();refreshData();scheduleCloud();}
});
window.addEventListener('online',refreshNetwork);
window.addEventListener('offline',refreshNetwork);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){applyRecurringPayments();scheduleCloud();}
});
load();
refreshData();
refreshNetwork();
applyRecurringPayments();
setInterval(()=>{if(document.visibilityState==='visible')applyRecurringPayments();},60000);
if('serviceWorker' in navigator&&location.protocol!=='file:'){
  navigator.serviceWorker.register('./sw.js').catch(()=>toast('Preparazione offline non riuscita. Riprova da HTTPS o localhost.',6500));
}

