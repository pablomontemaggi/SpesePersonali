// Formato condiviso da app e Apps Script.
const BACKUP_VERSION = 3;
const BACKUP_FORMAT = 'spese-personali';
const FILE_LIMIT = 8 * 1024 * 1024;
const DEFAULT_CATS = ['Casa','Auto','Cibo & Ristoranti','Vestiti','Viaggi','Salute','Spesa','Cura personale','Trasporti','Abbonamenti','Regali','Sport','Intrattenimento'];
const DEFAULT_INC_CATS = ['Stipendio','Freelance','Affitto percepito','Rimborso','Regalo ricevuto','Altro'];
const LEGACY_FREQUENCIES = { weekly: 'Settimanale', monthly: 'Mensile', biannual: 'Ogni 6 mesi', annual: 'Annuale' };
const FREQ_LABELS = {...LEGACY_FREQUENCIES, fortnightly:'Ogni due settimane', bimonthly:'Ogni due mesi', quarterly:'Trimestrale'};
const MONTH_INTERVALS = {monthly:1,bimonthly:2,quarterly:3,biannual:6,annual:12};
const own = (value, key) => Object.prototype.hasOwnProperty.call(value, key);
const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const pad = value => String(value).padStart(2, '0');
const localDay = (date = new Date()) => [String(date.getFullYear()).padStart(4,'0'), pad(date.getMonth()+1), pad(date.getDate())].join('-');
const utcDay = date => date.toISOString().slice(0, 10);
const civil = day => new Date(day + 'T12:00:00Z');
const validMonth = value => typeof value === 'string' && /^(?!0000)\d{4}-(0[1-9]|1[0-2])$/.test(value);
function validDay(value) {
  if (typeof value !== 'string' || value.length !== 10 || !validMonth(value.slice(0,7)) || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = civil(value);
  return Number.isFinite(date.getTime()) && utcDay(date) === value;
}
function genId() { return globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + Math.random().toString(36).slice(2); }
function nextDay(value) {
  const date = civil(value);
  date.setUTCDate(date.getUTCDate() + 1);
  return utcDay(date);
}
function scheduled(rec, value) {
  const date = civil(value);
  if (rec.freq === 'weekly') return date.getUTCDay() === rec.day % 7;
  if (date.getUTCDate() !== rec.day) return false;
  if (rec.freq === 'monthly') return true;
  const origin = civil(rec.createdOn);
  const months = (date.getUTCFullYear() - origin.getUTCFullYear()) * 12 + date.getUTCMonth() - origin.getUTCMonth();
  const interval = rec.freq === 'annual' ? 12 : 6;
  return months >= interval && months % interval === 0;
}
function requireData(ok, label) {
  if (!ok) throw new Error('Dati non validi: ' + label + '.');
}
function textValue(value, label, empty = false, max = 8000) {
  requireData(typeof value === 'string' && value.length <= max && (empty || value.trim().length > 0) && !value.includes('\0'), label);
  return value;
}
function identifier(value, label) {
  if (typeof value === 'number' && Number.isSafeInteger(value)) value = String(value);
  return textValue(value, label, false, 300);
}
function money(value, label, allowZero = false) {
  if (typeof value === 'string' && /^\d+(?:\.\d+)?$/.test(value)) value = Number(value);
  requireData(typeof value === 'number' && Number.isFinite(value) && value <= Number.MAX_SAFE_INTEGER / 100 && (allowZero ? value >= 0 : value > 0), label);
  return value;
}
function dateValue(value, label, legacy = false) {
  if (legacy && typeof value === 'string' && /^\d{4}-\d\d-\d\dT/.test(value) && Number.isFinite(Date.parse(value))) value = value.slice(0,10);
  requireData(validDay(value), label);
  return value;
}
function uniqueIds(rows, legacy, label) {
  const reserved = new Set(rows.filter(row => row.id !== null).map(row => row.id));
  const seen = new Set();
  rows.forEach((row, i) => {
    if (row.id === null || seen.has(row.id)) {
      requireData(legacy, label + ' ripetuto o mancante');
      let candidate = 'legacy-' + label + '-' + (i+1);
      while (reserved.has(candidate) || seen.has(candidate)) candidate += '-x';
      row.id = candidate;
    }
    seen.add(row.id);
  });
  return rows;
}
function normalizeState(input, base = {}, legacy = false) {
  requireData(record(input) && Array.isArray(input.expenses), 'elenco movimenti');
  const get = (key, fallback) => own(input, key) ? input[key] : own(base, key) ? base[key] : fallback;
  function categories(key, fallback) {
    const values = get(key, fallback);
    requireData(Array.isArray(values) && values.length > 0 && values.length <= 5000, key);
    const names = values.map(value => textValue(value, key, false, 500));
    requireData(legacy || new Set(names).size === names.length, key + ' duplicate');
    return [...new Set(names)];
  }
  const rawEmoji = get('customEmoji', {});
  requireData(record(rawEmoji), 'emoji');
  const customEmoji = Object.create(null);
  Object.keys(rawEmoji).forEach(key => { customEmoji[textValue(key,'categoria emoji',false,500)] = textValue(rawEmoji[key],'emoji',false,500); });
  const rawAppearance = get('categoryAppearance', {});
  requireData(record(rawAppearance), 'aspetto categorie');
  const categoryAppearance = Object.create(null);
  Object.keys(rawAppearance).forEach(key=>{
    const name=textValue(key,'categoria aspetto',false,500);
    const appearance=rawAppearance[key];
    requireData(record(appearance),'aspetto categoria');
    const icon=appearance.icon??'', color=appearance.color??'';
    requireData(typeof icon==='string'&&/^[a-z0-9-]{0,40}$/.test(icon)&&typeof color==='string'&&/^[a-z0-9-]{0,40}$/.test(color),'icona o colore categoria');
    if(icon||color)categoryAppearance[name]={icon,color};
  });
  const expenses = uniqueIds(input.expenses.map((row, index) => {
    const label = 'movimento ' + (index + 1);
    requireData(record(row), label);
    const type = legacy && !row.type ? 'expense' : row.type;
    requireData(type === 'expense' || type === 'income', label + ' tipo');
    const item = {
      id: legacy && row.id == null ? null : identifier(row.id, label + ' ID'),
      date: dateValue(row.date, label + ' data', legacy),
      desc: textValue(row.desc ?? '', label + ' descrizione', true),
      category: textValue(row.category, label + ' categoria', false, 500),
      amount: money(row.amount, label + ' importo'),
      type,
      note: textValue(row.note ?? '', label + ' nota', true)
    };
    item.subcategory = textValue(row.subcategory ?? '', label + ' sottocategoria', true, 500);
    item.method = textValue(row.method ?? '', label + ' metodo', true, 500);
    if (row.occurrenceDate != null) item.occurrenceDate = dateValue(row.occurrenceDate, label + ' scadenza');
    if (row.recurringId != null) item.recurringId = identifier(row.recurringId, label + ' ricorrenza');
    if (row.installmentPayment === true) item.installmentPayment = true;
    if (row.settlementPlanId != null) item.settlementPlanId = identifier(row.settlementPlanId, label+' estinzione piano');
    return item;
  }), legacy, 'movimento');
  const rawRecurring = get('recurring', []);
  requireData(Array.isArray(rawRecurring), 'elenco ricorrenti');
  const recurring = uniqueIds(rawRecurring.map((row, index) => {
    const label = 'ricorrente ' + (index + 1);
    requireData(record(row) && own(FREQ_LABELS, row.freq), label + ' frequenza');
    const day = legacy && typeof row.day === 'string' && /^\d+$/.test(row.day) ? Number(row.day) : row.day;
    const firstDue = row.firstDue == null ? null : dateValue(row.firstDue,label+' prima scadenza');
    requireData(firstDue || own(LEGACY_FREQUENCIES,row.freq),label+' prima scadenza');
    requireData(Number.isInteger(day) && day >= 1 && day <= (firstDue ? 31 : row.freq === 'weekly' ? 7 : 28), label + ' giorno');
    const createdOn = legacy && !own(row, 'createdOn') && typeof row.createdAt === 'string' && !validDay(row.createdAt) && Number.isFinite(Date.parse(row.createdAt))
      ? localDay(new Date(row.createdAt)) : dateValue(row.createdOn ?? (legacy ? row.createdAt : undefined), label + ' inizio');
    const rec = {
      id: legacy && row.id == null ? null : identifier(row.id, label + ' ID'),
      desc: textValue(row.desc, label + ' descrizione'),
      amount: money(row.amount, label + ' importo'),
      freq: row.freq, day, category: textValue(row.category, label + ' categoria', false, 500),
      createdOn, lastApplied: row.lastApplied == null ? null : dateValue(row.lastApplied, label + ' ultima scadenza', legacy)
    };
    if (firstDue) {
      rec.firstDue = firstDue;
      rec.endDue = row.endDue ? dateValue(row.endDue,label+' fine') : '';
      rec.lastDay = row.lastDay ?? false;
      requireData(typeof rec.lastDay==='boolean' && (!rec.endDue || rec.endDue>=firstDue),label+' fine o ultimo giorno');
    }
    if (row.installments != null) {
      const plan=row.installments;
      requireData(record(plan) && firstDue && row.freq==='monthly',label+' piano rateale');
      const {count,paid}=plan;
      requireData(Number.isInteger(count) && count>=2 && count<=600 &&
        Number.isInteger(paid) && paid>=0 && paid<count,label+' numero rate');
      const advance=money(plan.advance ?? 0,label+' anticipo',true);
      const finalAmount=plan.finalAmount == null ? null : money(plan.finalAmount,label+' ultima rata');
      const cents=Math.round(rec.amount*100)*(count-1)+Math.round((finalAmount??rec.amount)*100)+Math.round(advance*100);
      requireData(Number.isSafeInteger(cents),label+' totale piano rateale');
      rec.installments={count,paid,advance,finalAmount};
      if (plan.closedOn != null) rec.installments.closedOn=dateValue(plan.closedOn,label+' data estinzione');
      rec.endDue=monthlyOccurrence(firstDue,count-paid-1);
    }
    rec.registration = row.registration ?? 'automatic';
    requireData(['automatic','confirm'].includes(rec.registration),label+' registrazione');
    rec.remindOn = row.remindOn ? dateValue(row.remindOn,label+' promemoria') : '';
    rec.paused = row.paused ?? false;
    requireData(typeof rec.paused === 'boolean', label + ' sospensione');
    rec.method = textValue(row.method ?? '', label + ' metodo', true, 500);
    if (row.createdAt != null) {
      requireData(typeof row.createdAt === 'string' && row.createdAt.length <= 40 && Number.isFinite(Date.parse(row.createdAt)), label + ' data di creazione');
      rec.createdAt = row.createdAt;
    }
    // Il vecchio motore poteva serializzare la mezzanotte locale come il giorno prima.
    if (legacy && !firstDue && !own(row,'createdOn') && rec.lastApplied && !scheduled(rec, rec.lastApplied)) {
      const after = nextDay(rec.lastApplied);
      if (validDay(after) && after > createdOn && scheduled(rec, after)) rec.lastApplied = after;
    }
    return rec;
  }), legacy, 'ricorrente');
  const cats = categories('categories', DEFAULT_CATS);
  const incCats = categories('incCategories', DEFAULT_INC_CATS);
  const rawSubcategories = get('subcategories', {});
  requireData(record(rawSubcategories), 'sottocategorie');
  const subcategories = Object.fromEntries(Object.entries(rawSubcategories).map(([name, values]) => {
    requireData(Array.isArray(values) && values.length <= 5000, 'elenco sottocategorie');
    return [textValue(name, 'categoria', false, 500), [...new Set(values.map(value => textValue(value, 'sottocategoria', false, 500)))]];
  }));
  const preferredMethod = textValue(get('preferredMethod', ''), 'metodo preferito', true, 500);
  const currentType = get('currentType', 'expense');
  requireData(currentType === 'expense' || currentType === 'income', 'tipo selezionato');
  const selectedCat = textValue(get('selectedCat', ''), 'categoria selezionata', true, 500);
  const recSelectedCat = textValue(get('recSelectedCat', ''), 'categoria ricorrente selezionata', true, 500);
  const autoBackup = get('autoBackup', false);
  requireData(typeof autoBackup === 'boolean', 'backup automatico');
  const methods = categories('methods', ['Contanti','Carta','Bonifico']);
  const showIncome = get('showIncome', expenses.some(row => row.type === 'income'));
  requireData(typeof showIncome === 'boolean', 'modalità movimenti');
  const theme = get('theme','auto');
  requireData(['auto','light','dark'].includes(theme), 'tema');
  const rawBudgets = get('budgets', {});
  requireData(record(rawBudgets), 'budget categorie');
  const budgets = Object.fromEntries(Object.entries(rawBudgets).map(([name,value]) => [
    textValue(name,'categoria budget',false,500), money(value,'budget categoria',true)
  ]));
  const rawOverrides = get('budgetOverrides', {});
  requireData(record(rawOverrides), 'eccezioni budget');
  const budgetOverrides = Object.fromEntries(Object.entries(rawOverrides).map(([month, limits]) => {
    requireData(validMonth(month) && record(limits), 'mese di budget');
    return [month, Object.fromEntries(Object.entries(limits).map(([category, amount]) =>
      [textValue(category, 'categoria budget', true, 500), money(amount, 'limite mensile', true)]))];
  }));
  const rawTemplates = get('quickTemplates', []);
  requireData(Array.isArray(rawTemplates) && rawTemplates.length<=100, 'spese rapide');
  const quickTemplates = uniqueIds(rawTemplates.map(template=>{
    requireData(record(template), 'spesa rapida');
    return {
      id:identifier(template.id,'ID spesa rapida'),
      name:textValue(template.name,'nome spesa rapida',false,120),
      amount:money(template.amount,'importo spesa rapida'),
      category:textValue(template.category,'categoria spesa rapida',false,500),
      subcategory:textValue(template.subcategory ?? '','sottocategoria spesa rapida',true,500),
      method:textValue(template.method ?? '','metodo spesa rapida',true,500),
      desc:textValue(template.desc ?? '','descrizione spesa rapida',true)
    };
  }),false,'spesa rapida');
  const rawGoals = get('goals', []);
  requireData(Array.isArray(rawGoals), 'elenco obiettivi');
  const goals = uniqueIds(rawGoals.map(goal => {
    requireData(record(goal), 'obiettivo');
    return {id:identifier(goal.id,'ID obiettivo'), name:textValue(goal.name,'nome obiettivo',false,500),
      target:money(goal.target,'traguardo'), saved:money(goal.saved,'accantonato',true),
      targetDate:goal.targetDate?dateValue(goal.targetDate,'data obiettivo'):''};
  }), false, 'obiettivo');
  const showCalendar=get('showCalendar',true);
  const showMonthlyTrend=get('showMonthlyTrend',true);
  requireData(typeof showCalendar==='boolean' && typeof showMonthlyTrend==='boolean','visibilit\u00e0 calendario e andamento');
  const showForecast=get('showForecast',true);
  requireData(typeof showForecast==='boolean','previsione fine mese');
  const showGoals=get('showGoals',goals.length>0);
  requireData(typeof showGoals==='boolean','visibilit\u00e0 obiettivi');
  return {
    schema: 3, showGoals, showForecast, showCalendar, showMonthlyTrend, methods, theme, budgets, goals, showIncome, subcategories, preferredMethod, budgetOverrides, quickTemplates,
    expenses, categories: cats, incCategories: incCats, customEmoji, categoryAppearance, recurring,
    monthlyBudget: money(get('monthlyBudget', 0), 'budget', true),
    currentType, selectedCat: (currentType === 'expense' ? cats : incCats).includes(selectedCat) ? selectedCat : '',
    recSelectedCat: cats.includes(recSelectedCat) ? recSelectedCat : '', autoBackup
  };
}
function parseBackup(text, base = {}, allowLegacy = true) {
  requireData(typeof text === 'string' && text.length <= FILE_LIMIT, 'dimensione del file');
  let input;
  try { input = JSON.parse(text.replace(/^\uFEFF/, '')); }
  catch (_) { throw new Error('Il file non contiene JSON valido.'); }
  if (record(input) && (own(input,'format') || own(input,'version') || own(input,'data'))) {
    requireData(input.format === BACKUP_FORMAT && [1,2,BACKUP_VERSION].includes(input.version) && record(input.data), 'formato o versione del backup');
    requireData(typeof input.exportDate === 'string' && Number.isFinite(Date.parse(input.exportDate)), 'data del backup');
    for (const key of ['expenses','categories','incCategories','customEmoji','recurring','monthlyBudget','currentType','selectedCat','recSelectedCat','autoBackup']) {
      requireData(own(input.data, key), 'campo ' + key);
    }
    if (input.version >= 2) {
      for (const key of ['methods','theme','budgets','goals']) requireData(own(input.data,key), 'campo ' + key);
    }
    return {data:normalizeState(input.data),legacy:false,exportDate:input.exportDate,version:input.version};
  }
  requireData(allowLegacy, 'serve un backup completo di Spese');
  if (record(input) && own(input,'schema')) {
    requireData(input.schema === 3, 'versione archivio locale');
    return { data:normalizeState(input),legacy:false };
  }
  return { data: normalizeState(Array.isArray(input) ? { expenses: input } : input, base, true), legacy: true };
}
function backupText(data) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: BACKUP_VERSION, exportDate: new Date().toISOString(), data });
}


const LEGACY_STORAGE_KEY = 'spese_v2';
const PREVIOUS_STORAGE_KEY = 'spese_v3';
const STORAGE_KEY = 'spese_v4';
const previousArchive = () => localStorage.getItem(PREVIOUS_STORAGE_KEY) ?? localStorage.getItem(LEGACY_STORAGE_KEY);
const RECOVERY_KEY = 'spese_v4_pre_ripristino';
const MIGRATION_KEY = 'spese_v3_originale_25';
const $ = id => document.getElementById(id);
let state = normalizeState({ expenses: [] });
let persistedRaw = null;
let archivePresent = false;
let damagedRaw = null;
let readOnly = false;
let cloudTimer;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const stored = () => localStorage.getItem(STORAGE_KEY);
function load() {
  try {
    persistedRaw = stored();
    const raw = persistedRaw ?? previousArchive();
    archivePresent = raw !== null;
    damagedRaw = raw;
    state = raw === null ? normalizeState({ expenses: [] }) : parseBackup(raw).data;
    damagedRaw = null;
    readOnly = false;
    $('storage-warning').hidden = true;
  } catch (error) {
    readOnly = true;
    $('storage-warning').textContent = 'Archivio locale bloccato. I dati esistenti sono ancora nel browser. ' + error.message;
    $('storage-warning').hidden = false;
  }
}
async function commit(change, protect = false, expected = persistedRaw, automatic = true, repair = false) {
  const write = () => {
    if (readOnly && (!repair || damagedRaw === null)) throw new Error('Archivio locale bloccato.');
    if (stored() !== expected) throw new Error('I dati sono cambiati in un’altra scheda. Riapri l’operazione.');
    const current = normalizeState(state);
    const next = normalizeState(change(current) ?? current);
    const raw = JSON.stringify(next);
    if (raw === expected && !protect) return false;
    if (localStorage.getItem(MIGRATION_KEY) === null) {
      const original = expected ?? previousArchive();
      if (original !== null) {
        let version;
        try { version = JSON.parse(original)?.schema; } catch (_) {}
        if (version !== 3) localStorage.setItem(MIGRATION_KEY, original);
      }
    }
    if (protect) {
      localStorage.setItem(RECOVERY_KEY, damagedRaw ?? backupText(state));
      if ($('recovery-download')) $('recovery-download').disabled = false;
    }
    localStorage.setItem(STORAGE_KEY, raw);
    persistedRaw = raw;
    archivePresent = true;
    state = next;
    damagedRaw = null;
    readOnly = false;
    $('storage-warning').hidden = true;
    if (automatic) scheduleCloud();
    return true;
  };
  try {
    return await (navigator.locks ? navigator.locks.request(STORAGE_KEY, write) : write());
  } catch (error) {
    const msg = error.name === 'QuotaExceededError' ? 'Spazio locale insufficiente. Operazione interrotta. Esporta i dati prima di liberare spazio.' : error.message;
    toast(msg, 6500);
    return null;
  }
}
function downloadJSON(text, prefix) {
  const url = URL.createObjectURL(new Blob([text], {type:'application/json'}));
  const a = document.createElement('a');
  a.href = url;
  a.download = prefix + '_' + localDay() + '.json';
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
function exportJSON() {
  if (!readOnly) downloadJSON(backupText(normalizeState(state)), 'spese_4.0');
  else {
    try {
      const raw = stored() ?? previousArchive();
      if (raw !== null) downloadJSON(raw, 'spese_archivio_originale');
    } catch (error) { toast(error.message, 6000); }
  }
}
function downloadRecovery() {
  try {
    const raw = localStorage.getItem(RECOVERY_KEY);
    if (raw) downloadJSON(raw, 'spese_prima_del_ripristino');
  } catch (error) { toast(error.message, 6000); }
}
async function readFile(file) {
  requireData(file.size <= FILE_LIMIT, 'file oltre 8 MiB');
  return file.text();
}
function reviewRestore(raw) {
  const before = persistedRaw;
  const backup = parseBackup(raw, state);
  const data = backup.data;
  showRestorePreview(backup,state,async () => {
    if (!(await commit(() => data, true, before, false, true))) return;
    clearTimeout(cloudTimer);
    refreshData();
    updateCloudStatus();
    toast('Ripristino completato. La copia precedente è nelle Impostazioni.', 5500);
  });
}
async function importFile(input) {
  const file = input.files[0];
  input.value = '';
  if (!file) return;
  try { reviewRestore(await readFile(file)); }
  catch (error) { toast(error.message, 5500); }
}
function clearAll() {
  const before = persistedRaw;
  showModal('Elimina tutti i movimenti', 'Verrà salvata una copia locale di recupero. Le prossime scadenze dei ricorrenti continueranno a essere registrate.', 'Elimina movimenti', async () => {
    if (!(await commit(draft => { draft.expenses = []; }, true, before, false))) return;
    clearTimeout(cloudTimer);
    refreshData();
    toast('Movimenti eliminati. Copia di recupero disponibile.');
  });
}
function monthlyOccurrence(firstDue, months, lastDay = false) {
  const first=civil(firstDue);
  const target=new Date(first);
  target.setUTCMonth(first.getUTCMonth()+months+1,0);
  if (!lastDay) target.setUTCDate(Math.min(target.getUTCDate(),first.getUTCDate()));
  return utcDay(target);
}
function anchoredDueDates(rec, through, limit) {
  const end = rec.endDue && rec.endDue < through ? rec.endDue : through;
  if (rec.paused || end < rec.firstDue || (rec.lastApplied && end <= rec.lastApplied)) return [];
  const first = civil(rec.firstDue);
  const after = rec.lastApplied && rec.lastApplied >= rec.firstDue ? civil(rec.lastApplied) : null;
  const throughDate = civil(end);
  const days = rec.freq==='weekly' ? 7 : rec.freq==='fortnightly' ? 14 : 0;
  const months = MONTH_INTERVALS[rec.freq];
  const elapsedMonths = after ? (after.getUTCFullYear()-first.getUTCFullYear())*12+after.getUTCMonth()-first.getUTCMonth() : 0;
  let index = !after ? 0 : days ? Math.floor((after-first)/(86400000*days))+1 : Math.floor(elapsedMonths/months);
  const due = [];
  while (due.length < limit) {
    const date = new Date(first);
    if (days) date.setUTCDate(first.getUTCDate()+index*days);
    else if (index>0) date.setTime(civil(monthlyOccurrence(rec.firstDue,index*months,rec.lastDay)).getTime());
    if (date > throughDate) break;
    if (!after || date>after) due.push(utcDay(date));
    index++;
  }
  return due;
}
function getDueDates(rec, today, limit = 366) {
  if (rec.installments?.closedOn) return [];
  if (rec.firstDue) return anchoredDueDates(rec,today,limit);
  const start = rec.lastApplied && rec.lastApplied > rec.createdOn ? rec.lastApplied : rec.createdOn;
  const due = [];
  if (rec.paused || start >= today) return due;
  const end = civil(today);
  const cursor = civil(start);
  if (rec.freq === 'weekly') {
    const offset = (rec.day % 7 - cursor.getUTCDay() + 7) % 7 || 7;
    cursor.setUTCDate(cursor.getUTCDate() + offset);
    while (cursor <= end && due.length < limit) {
      due.push(utcDay(cursor));
      cursor.setUTCDate(cursor.getUTCDate() + 7);
    }
    return due;
  }
  cursor.setUTCDate(rec.day);
  if (cursor <= civil(start)) cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  while (cursor <= end && due.length < limit) {
    const day = utcDay(cursor);
    if (scheduled(rec, day)) due.push(day);
    cursor.setUTCMonth(cursor.getUTCMonth() + 1);
  }
  return due;
}
function pendingRecurringPayments(rows, today = localDay()) {
  return rows.flatMap(rec => {
    if (rec.registration!=='confirm' || rec.remindOn>today) return [];
    const [date] = getDueDates(rec,today,1);
    return date ? [{rec,date}] : [];
  }).sort((a,b)=>a.date.localeCompare(b.date));
}
function recurringAmountForDate(rec, date) {
  return rec.installments && date===rec.endDue ? rec.installments.finalAmount??rec.amount : rec.amount;
}
function recurringPaymentKey(id, date) { return JSON.stringify([id,date]); }
function registerRecurringPayment(draft, rec, date, amount, recorded) {
  const key = recurringPaymentKey(rec.id,date);
  const exists = recorded ? recorded.has(key) : draft.expenses.some(row=>row.recurringId===rec.id && (row.occurrenceDate??row.date)===date);
  if (exists) return false;
  recorded?.add(key);
  draft.expenses.push({id:genId(),desc:rec.desc,amount,date,category:rec.category,
    note:rec.registration==='confirm'?'':'Automatico',type:'expense',recurringId:rec.id,occurrenceDate:date,method:rec.method,installmentPayment:Boolean(rec.installments)});
  return true;
}
async function applyRecurringPayments(today = localDay()) {
  if (readOnly || !state.recurring.some(rec => rec.registration!=='confirm' && getDueDates(rec, today, 1).length)) return;
  let applied = 0;
  const changed = await commit(draft => {
    const recorded = new Set(draft.expenses.filter(row=>row.recurringId).map(row=>recurringPaymentKey(row.recurringId,row.occurrenceDate??row.date)));
    for (const rec of draft.recurring) {
      if (rec.registration==='confirm') continue;
      const due = getDueDates(rec,today);
      for (const date of due) {
        if (registerRecurringPayment(draft,rec,date,recurringAmountForDate(rec,date),recorded)) applied++;
      }
      if (due.length) rec.lastApplied = due[due.length - 1];
    }
  });
  if (changed) {
    refreshData();
    if (applied) toast(applied + ' movimenti ricorrenti registrati');
  }
}



