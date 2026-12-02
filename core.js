// Formato condiviso da app e Apps Script.
const BACKUP_FORMAT = 'spese-personali';
const FILE_LIMIT = 8 * 1024 * 1024;
const DEFAULT_CATS = ['Casa','Auto','Cibo & Ristoranti','Vestiti','Viaggi','Salute','Spesa','Cura personale','Trasporti','Abbonamenti','Regali','Sport','Intrattenimento'];
const DEFAULT_INC_CATS = ['Stipendio','Freelance','Affitto percepito','Rimborso','Regalo ricevuto','Altro'];
const FREQ_LABELS = { weekly: 'Settimanale', monthly: 'Mensile', biannual: 'Ogni 6 mesi', annual: 'Annuale' };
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
  const expenses = uniqueIds(input.expenses.map((row, index) => {
    const label = 'movimento ' + (index + 1);
    requireData(record(row), label);
    const type = legacy && !row.type ? 'expense' : row.type;
    requireData(type === 'expense' || type === 'income', label + ' tipo');
    const item = {
      id: legacy && row.id == null ? null : identifier(row.id, label + ' ID'),
      date: dateValue(row.date, label + ' data', legacy),
      desc: textValue(row.desc, label + ' descrizione'),
      category: textValue(row.category, label + ' categoria', false, 500),
      amount: money(row.amount, label + ' importo'),
      type,
      note: textValue(row.note ?? '', label + ' nota', true)
    };
    item.method = textValue(row.method ?? '', label + ' metodo', true, 500);
    if (row.occurrenceDate != null) item.occurrenceDate = dateValue(row.occurrenceDate, label + ' scadenza');
    if (row.recurringId != null) item.recurringId = identifier(row.recurringId, label + ' ricorrenza');
    return item;
  }), legacy, 'movimento');
  const rawRecurring = get('recurring', []);
  requireData(Array.isArray(rawRecurring), 'elenco ricorrenti');
  const recurring = uniqueIds(rawRecurring.map((row, index) => {
    const label = 'ricorrente ' + (index + 1);
    requireData(record(row) && own(FREQ_LABELS, row.freq), label + ' frequenza');
    const day = legacy && typeof row.day === 'string' && /^\d+$/.test(row.day) ? Number(row.day) : row.day;
    requireData(Number.isInteger(day) && day >= 1 && day <= (row.freq === 'weekly' ? 7 : 28), label + ' giorno');
    const createdOn = legacy && !own(row, 'createdOn') && typeof row.createdAt === 'string' && !validDay(row.createdAt) && Number.isFinite(Date.parse(row.createdAt))
      ? localDay(new Date(row.createdAt)) : dateValue(row.createdOn ?? (legacy ? row.createdAt : undefined), label + ' inizio');
    const rec = {
      id: legacy && row.id == null ? null : identifier(row.id, label + ' ID'),
      desc: textValue(row.desc, label + ' descrizione'),
      amount: money(row.amount, label + ' importo'),
      freq: row.freq, day, category: textValue(row.category, label + ' categoria', false, 500),
      createdOn, lastApplied: row.lastApplied == null ? null : dateValue(row.lastApplied, label + ' ultima scadenza', legacy)
    };
    rec.paused = row.paused ?? false;
    requireData(typeof rec.paused === 'boolean', label + ' sospensione');
    rec.method = textValue(row.method ?? '', label + ' metodo', true, 500);
    if (row.createdAt != null) {
      requireData(typeof row.createdAt === 'string' && row.createdAt.length <= 40 && Number.isFinite(Date.parse(row.createdAt)), label + ' data di creazione');
      rec.createdAt = row.createdAt;
    }
    // Il vecchio motore poteva serializzare la mezzanotte locale come il giorno prima.
    if (legacy && !own(row,'createdOn') && rec.lastApplied && !scheduled(rec, rec.lastApplied)) {
      const after = nextDay(rec.lastApplied);
      if (validDay(after) && after > createdOn && scheduled(rec, after)) rec.lastApplied = after;
    }
    return rec;
  }), legacy, 'ricorrente');
  const cats = categories('categories', DEFAULT_CATS);
  const incCats = categories('incCategories', DEFAULT_INC_CATS);
  const currentType = get('currentType', 'expense');
  requireData(currentType === 'expense' || currentType === 'income', 'tipo selezionato');
  const selectedCat = textValue(get('selectedCat', ''), 'categoria selezionata', true, 500);
  const recSelectedCat = textValue(get('recSelectedCat', ''), 'categoria ricorrente selezionata', true, 500);
  const autoBackup = get('autoBackup', false);
  requireData(typeof autoBackup === 'boolean', 'backup automatico');
  const methods = categories('methods', ['Contanti','Carta','Bonifico']);
  const theme = get('theme','auto');
  requireData(['auto','light','dark'].includes(theme), 'tema');
  const rawBudgets = get('budgets', {});
  requireData(record(rawBudgets), 'budget categorie');
  const budgets = Object.fromEntries(Object.entries(rawBudgets).map(([name,value]) => [
    textValue(name,'categoria budget',false,500), money(value,'budget categoria',true)
  ]));
  const rawGoals = get('goals', []);
  requireData(Array.isArray(rawGoals), 'elenco obiettivi');
  const goals = uniqueIds(rawGoals.map(goal => {
    requireData(record(goal), 'obiettivo');
    return {id:identifier(goal.id,'ID obiettivo'), name:textValue(goal.name,'nome obiettivo',false,500),
      target:money(goal.target,'traguardo'), saved:money(goal.saved,'accantonato',true)};
  }), false, 'obiettivo');
  return {
    schema: 3, methods, theme, budgets, goals,
    expenses, categories: cats, incCategories: incCats, customEmoji, recurring,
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
    requireData(input.format === BACKUP_FORMAT && [1,2].includes(input.version) && record(input.data), 'formato o versione del backup');
    requireData(typeof input.exportDate === 'string' && Number.isFinite(Date.parse(input.exportDate)), 'data del backup');
    for (const key of ['expenses','categories','incCategories','customEmoji','recurring','monthlyBudget','currentType','selectedCat','recSelectedCat','autoBackup']) {
      requireData(own(input.data, key), 'campo ' + key);
    }
    if (input.version === 2) {
      for (const key of ['methods','theme','budgets','goals']) requireData(own(input.data,key), 'campo ' + key);
    }
    return { data: normalizeState(input.data), legacy: false };
  }
  requireData(allowLegacy, 'serve un backup completo di Spese');
  if (record(input) && own(input,'schema')) {
    requireData(input.schema === 3, 'versione archivio locale');
    return { data:normalizeState(input),legacy:false };
  }
  return { data: normalizeState(Array.isArray(input) ? { expenses: input } : input, base, true), legacy: true };
}
function backupText(data) {
  return JSON.stringify({ format: BACKUP_FORMAT, version: 2, exportDate: new Date().toISOString(), data });
}


const STORAGE_KEY = 'spese_v3';
const RECOVERY_KEY = 'spese_v3_pre_ripristino';
const MIGRATION_KEY = 'spese_v3_originale_25';
const $ = id => document.getElementById(id);
let state = normalizeState({ expenses: [] });
let persistedRaw = null;
let damagedRaw = null;
let readOnly = false;
let cloudTimer;
const escapeHTML = value => String(value).replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
const stored = () => localStorage.getItem(STORAGE_KEY);
function load() {
  try {
    persistedRaw = stored();
    const raw = persistedRaw ?? localStorage.getItem('spese_v2');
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
      const original = expected ?? localStorage.getItem('spese_v2');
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
  if (!readOnly) downloadJSON(backupText(normalizeState(state)), 'spese_3.0');
  else {
    try {
      const raw = stored() ?? localStorage.getItem('spese_v2');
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
  const details = data.expenses.length + ' movimenti' + (backup.legacy
    ? '. Il file è in formato precedente. Le impostazioni e i ricorrenti assenti dal file restano quelli del dispositivo.'
    : ', ' + data.recurring.length + ' ricorrenti, categorie, budget e preferenze.');
  showModal('Ripristina backup', details + ' L’archivio corrente verrà sostituito dopo aver salvato una copia locale di recupero.', 'Ripristina', async () => {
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
function getDueDates(rec, today, limit = 366) {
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
async function applyRecurringPayments(today = localDay()) {
  if (readOnly || !state.recurring.some(rec => getDueDates(rec, today, 1).length)) return;
  let applied = 0;
  const changed = await commit(draft => {
    const existing = new Set(draft.expenses.filter(row => row.recurringId).map(row => JSON.stringify([row.recurringId, row.occurrenceDate ?? row.date])));
    for (const rec of draft.recurring) {
      const due = getDueDates(rec, today);
      for (const date of due) {
        if (existing.has(JSON.stringify([rec.id, date]))) continue;
        draft.expenses.push({ id: genId(), desc: rec.desc, amount: rec.amount, date, category: rec.category, note: 'Automatico', type: 'expense', recurringId: rec.id, occurrenceDate: date, method: rec.method });
        applied++;
      }
      if (due.length) rec.lastApplied = due[due.length - 1];
    }
  });
  if (changed) {
    refreshData();
    if (applied) toast(applied + ' movimenti ricorrenti registrati');
  }
}



