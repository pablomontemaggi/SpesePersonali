
const euro = new Intl.NumberFormat('it-IT',{style:'currency',currency:'EUR'});
const PRIVACY_KEY = 'spese_v4_privacy';
let privacyActive = false;
try { privacyActive=globalThis.sessionStorage?.getItem(PRIVACY_KEY)==='true'; } catch (_) {}
const fmt = n => privacyActive?'\u2022\u2022\u2022 \u20ac':euro.format(n);
const hiddenChart = () => '<p class="sub">Grafico oscurato</p>';
const h = escapeHTML;
const today = () => localDay();
const sum = rows => rows.reduce((total,row) => total + Math.round(row.amount * 100),0)/100;
const totals = rows => ({income:sum(rows.filter(e=>e.type==='income')), expense:sum(rows.filter(e=>e.type==='expense'))});
const options = (values,actual) => values.map(([value,label]) =>
  '<option value="'+h(value)+'"'+(value===actual?' selected':'')+'>'+h(label)+'</option>').join('');
const pairs = values => values.map(value=>[value,value]);
const select = (name,label,values,actual) => '<label>'+label+'<select name="'+name+'">'+options(values,actual)+'</select></label>';
const preferenceSelect = (name,label,values,actual,icon) => '<label class="preference-row"><span class="preference-label">'+icon+'<span>'+label+'</span></span><select name="'+name+'">'+options(values,actual)+'</select></label>';
const visibilityToggle = (name,label,checked) => '<label class="visibility-toggle"><span>'+label+'</span><input type="checkbox" role="switch" name="'+name+'"'+(checked?' checked':'')+'></label>';
const input = (name,label,value='',attrs='') => '<label>'+label+'<input name="'+name+'" value="'+h(value)+'" '+attrs+'></label>';
const button = (label,action,id='',style='') => '<button type="button" class="'+style+'" data-action="'+action+'" data-id="'+h(id)+'">'+label+'</button>';
const iconButton = (icon,label,action,id) => '<button type="button" class="icon-action" data-action="'+action+'" data-id="'+h(id)+'" aria-label="'+h(label)+'" title="'+h(label)+'"><span aria-hidden="true">'+icon+'</span></button>';
const editIcon = '<i class="edit-sliders" aria-hidden="true"><i></i><i></i><i></i></i>';
const mobileLayout = matchMedia('(max-width: 540px)');
const rowMenu = (label,buttons) => '<details class="row-menu"><summary class="icon-action" aria-label="'+h(label)+'" title="'+h(label)+'"><span aria-hidden="true">&#8943;</span></summary><div class="row-menu-items">'+buttons+'</div></details>';
const amountInput = (name,label,value='',zero=false) => input(name,label,value,'required type="number" step="0.01" min="'+(zero?'0':'0.01')+'" max="999999999" inputmode="decimal"');
const card = (title,content) => '<section class="card stack"><h2>'+title+'</h2>'+content+'</section>';
const empty = label => '<p class="sub">'+label+'</p>';
const bar = (value,max) => privacyActive?'':'<progress aria-label="Avanzamento" max="'+Math.max(max,1)+'" value="'+Math.max(0,Math.min(value,max))+'"></progress>';
const typeOptions = [['expense','Uscita'],['income','Entrata']];
const fields = '<div class="fields">';
const periods = {month:today().slice(0,7),year:today().slice(0,4)};
const filter = {q:'',month:'',type:'',category:'',method:'',from:'',to:'',subcategory:'',kind:'',minimum:'',maximum:'',sort:''};
let page = 'home';
let welcome = false;
let statsTab = 'summary';
let calendarDate = today();
let calendarMonthly = false;
let statsPeriod = 'month';
let customComparison = false;
const statsDates = {from:today().slice(0,7)+'-01',to:today(),compareFrom:'',compareTo:''};
let toastTimer;
let pwaRegistration;
let updateRequested = false;
let postponedWorker = null;
function toast(message, duration = 3500) {
  $('toast').textContent = message;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>$('toast').hidden=true,duration);
}
function showDialog(title, body, editing = false) {
  const modal = $('modal');
  modal.classList.toggle('editing', editing);
  $('modal-title').textContent=title;
  $('modal-content').innerHTML=body;
  if (!modal.open) modal.showModal();
  modal.scrollTop = 0;
  if (editing && mobileLayout.matches) modal.querySelector('.modal-back').focus({preventScroll:true});
}
function confirmDialog(title,content,label,action) {
  showDialog(title,'<div class="stack">'+content+'<div class="actions">'+button('Annulla','close')+
    '<button id="confirm" class="danger">'+h(label)+'</button></div></div>');
  $('confirm').onclick=()=>{$('modal').close();action();};
}
function showModal(title,msg,label,action) {
  confirmDialog(title,'<p>'+h(msg)+'</p>',label,action);
}
function showRestorePreview(backup,current,apply) {
  const {data,exportDate,legacy,version}=backup;
  const summary=totals(data.expenses);
  const local=totals(current.expenses);
  const rows=[
    ['Movimenti',String(data.expenses.length),String(current.expenses.length)],
    ['Spese',fmt(summary.expense),fmt(local.expense)],
    ['Entrate',fmt(summary.income),fmt(local.income)],
    ['Ricorrenze',String(data.recurring.filter(rec=>!rec.installments).length),String(current.recurring.filter(rec=>!rec.installments).length)],
    ['Piani rateali',String(data.recurring.filter(rec=>rec.installments).length),String(current.recurring.filter(rec=>rec.installments).length)]
  ];
  const format=legacy?'Archivio precedente':version===BACKUP_VERSION?'Backup Spese 4.0':'Archivio Spese compatibile';
  const date=exportDate?' \u00b7 '+new Intl.DateTimeFormat('it-IT',{dateStyle:'short',timeStyle:'short'}).format(new Date(exportDate)):'';
  const table='<table class="restore-summary"><thead><tr><th scope="col">Dati</th><th scope="col">Backup</th><th scope="col">Qui</th></tr></thead><tbody>'+
    rows.map(([name,value,existing])=>'<tr><th scope="row">'+h(name)+'</th><td>'+h(value)+'</td><td>'+h(existing)+'</td></tr>').join('')+'</tbody></table>';
  confirmDialog('Controlla il backup',empty(h(format+date))+table+
    (legacy?empty('Le impostazioni e le ricorrenze assenti dal file restano quelle di questo dispositivo.'):'')+
    '<p>Il ripristino sostituisce i dati di questo dispositivo. Prima viene salvata una copia locale di recupero.</p>','Ripristina backup',apply);
}
function openForm(title, content, submit, saveLabel = 'Salva') {
  if (privacyActive && /name="(?:amount|limit|target|saved|advance|finalAmount)"/.test(content)) {
    toast('Mostra gli importi per aprire il modulo.');
    return null;
  }
  const expected = persistedRaw;
  showDialog(title,'<form class="stack">'+content+'<div class="actions"><button class="primary">'+h(saveLabel)+'</button>'+button('Annulla','close')+'</div></form>',true);
  const form=$('modal-content').querySelector('form');
  form.onsubmit=async event=>{
    event.preventDefault();
    const saveButton=form.querySelector('button.primary');
    if (saveButton.disabled) return;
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
function monthSelect(name, month, allMonths = false) {
  const thisYear = Number(today().slice(0,4));
  const years = new Set([thisYear, Number(month.slice(0,4)) || thisYear]);
  for (let year = Math.max(1,thisYear-5); year <= Math.min(9999,thisYear+2); year++) years.add(year);
  for (const row of state.expenses) years.add(Number(row.date.slice(0,4)));
  const months = [...years].sort((a,b)=>b-a).flatMap(year=>
    Array.from({length:12},(_,index)=>{
      const value = String(year).padStart(4,'0')+'-'+pad(12-index);
      return [value,monthName(value)];
    }));
  const items = allMonths ? [['','Tutti i mesi'],...months] : months;
  return select(name,'Mese',items,month);
}
function heading(title,action='') { return '<div class="heading"><h1>'+title+'</h1>'+action+'</div>'; }
function sorted(rows) { return [...rows].sort((a,b)=>b.date.localeCompare(a.date)); }

/* Category SVGs: Lucide Icons (https://github.com/lucide-icons/lucide)
Source revision: a0a9aa6f81ba6d9edce3d93eef9ca1326d24b3a0; bike, music-2 and square-parking from 0.511.0.

ISC License

Copyright (c) 2026 Lucide Icons and Contributors

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

---

The following Lucide icons are derived from the Feather project:

airplay, alert-circle, alert-octagon, alert-triangle, aperture, arrow-down-circle, arrow-down-left, arrow-down-right, arrow-down, arrow-left-circle, arrow-left, arrow-right-circle, arrow-right, arrow-up-circle, arrow-up-left, arrow-up-right, arrow-up, at-sign, calendar, cast, check, chevron-down, chevron-left, chevron-right, chevron-up, chevrons-down, chevrons-left, chevrons-right, chevrons-up, circle, clipboard, clock, code, columns, command, compass, corner-down-left, corner-down-right, corner-left-down, corner-left-up, corner-right-down, corner-right-up, corner-up-left, corner-up-right, crosshair, database, divide-circle, divide-square, dollar-sign, download, external-link, feather, frown, hash, headphones, help-circle, info, italic, key, layout, life-buoy, link-2, link, loader, lock, log-in, log-out, maximize, meh, minimize, minimize-2, minus-circle, minus-square, minus, monitor, moon, more-horizontal, more-vertical, move, music, navigation-2, navigation, octagon, pause-circle, percent, plus-circle, plus-square, plus, power, radio, rss, search, server, share, shopping-bag, sidebar, smartphone, smile, square, table-2, tablet, target, terminal, trash-2, trash, triangle, tv, type, upload, x-circle, x-octagon, x-square, x, zoom-in, zoom-out

The MIT License (MIT) (for the icons listed above)

Copyright (c) 2013-present Cole Bemis

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.

--- License for the three 0.511.0 icons ---
ISC License

Copyright (c) for portions of Lucide are held by Cole Bemis 2013-2022 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2022.

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.

*/
const categoryIcons = new Map([["tag","Altro","gray","<path d=\"M12.586 2.586A2 2 0 0 0 11.172 2H4a2 2 0 0 0-2 2v7.172a2 2 0 0 0 .586 1.414l8.704 8.704a2.426 2.426 0 0 0 3.42 0l6.58-6.58a2.426 2.426 0 0 0 0-3.42z\"/><circle cx=\"7.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>"],["home","Casa","ochre","<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>"],["car","Auto","blue","<path d=\"m21 8-2 2-1.5-3.7A2 2 0 0 0 15.646 5H8.4a2 2 0 0 0-1.903 1.257L5 10 3 8\"/><path d=\"M7 14h.01\"/><path d=\"M17 14h.01\"/><rect width=\"18\" height=\"8\" x=\"3\" y=\"10\" rx=\"2\"/><path d=\"M5 18v2\"/><path d=\"M19 18v2\"/>"],["cart","Alimentari","green","<path d=\"m2.05 2.05 1.099-.028a1 1 0 0 1 1.008.815l2.69 14.347A1 1 0 0 0 7.83 18H18\"/><path d=\"M4.563 5h16.435a1 1 0 0 1 .981 1.204l-1.026 6.226A2 2 0 0 1 18.962 14H6.25\"/><circle cx=\"18\" cy=\"20\" r=\"2\"/><circle cx=\"8\" cy=\"20\" r=\"2\"/>"],["utensils","Ristoranti","orange","<path d=\"M3 2v7c0 1.1.9 2 2 2h4a2 2 0 0 0 2-2V2\"/><path d=\"M7 2v20\"/><path d=\"M21 15V2a5 5 0 0 0-5 5v6c0 1.1.9 2 2 2zm0 0v7\"/>"],["coffee","Bar","pink","<path d=\"M10 2v2\"/><path d=\"M14 2v2\"/><path d=\"M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1\"/><path d=\"M6 2v2\"/>"],["shirt","Vestiti","purple","<path d=\"M20.38 3.46 16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23\"/>"],["plane","Viaggi","teal","<path d=\"M17.8 19.2 16 11l3.5-3.5C21 6 21.5 4 21 3c-1-.5-3 0-4.5 1.5L13 8 4.8 6.2c-.5-.1-.9.1-1.1.5l-.3.5c-.2.5-.1 1 .3 1.3L9 12l-2 3H4l-1 1 3 2 2 3 1-1v-3l3-2 3.5 5.3c.3.4.8.5 1.3.3l.5-.2c.4-.3.6-.7.5-1.2\"/>"],["health","Salute","red","<path d=\"M2 9.5a5.5 5.5 0 0 1 9.591-3.676.56.56 0 0 0 .818 0A5.49 5.49 0 0 1 22 9.5c0 2.29-1.5 4-3 5.5l-5.492 5.313a2 2 0 0 1-3 .019L5 15c-1.5-1.5-3-3.2-3-5.5\"/><path d=\"M3.22 13H9.5l.5-1 2 4.5 2-7 1.5 3.5h5.27\"/>"],["personal","Cura personale","pink","<path d=\"m12 19 8-3\"/><path d=\"M14 6h-2\"/><path d=\"M18 8.172V5a1 1 0 0 0-1-1h-2a1 1 0 0 0-1 1v3.172\"/><path d=\"m20 11-8 3\"/><path d=\"M20 20a2 2 0 0 1-2 2h-4a2 2 0 0 1-2-2v-9a3 3 0 0 1 3-3h2a3 3 0 0 1 3 3z\"/><path d=\"M4 10h.01\"/><path d=\"M4 2h.01\"/><path d=\"M4 6h.01\"/><path d=\"M8 4h.01\"/><path d=\"M8 8h.01\"/>"],["bus","Trasporti","blue","<path d=\"M4 6 2 7\"/><path d=\"M10 6h4\"/><path d=\"m22 7-2-1\"/><rect width=\"16\" height=\"16\" x=\"4\" y=\"3\" rx=\"2\"/><path d=\"M4 11h16\"/><path d=\"M8 15h.01\"/><path d=\"M16 15h.01\"/><path d=\"M6 19v2\"/><path d=\"M18 21v-2\"/>"],["phone","Abbonamenti","blue","<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>"],["gift","Regali","orange","<path d=\"M12 7v14\"/><path d=\"M20 11v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8\"/><path d=\"M7.5 7a1 1 0 0 1 0-5A4.8 8 0 0 1 12 7a4.8 8 0 0 1 4.5-5 1 1 0 0 1 0 5\"/><rect x=\"3\" y=\"7\" width=\"18\" height=\"4\" rx=\"1\"/>"],["sport","Sport","green","<path d=\"M17.596 12.768a2 2 0 1 0 2.829-2.829l-1.768-1.767a2 2 0 0 0 2.828-2.829l-2.828-2.828a2 2 0 0 0-2.829 2.828l-1.767-1.768a2 2 0 1 0-2.829 2.829z\"/><path d=\"m2.5 21.5 1.4-1.4\"/><path d=\"m20.1 3.9 1.4-1.4\"/><path d=\"M5.343 21.485a2 2 0 1 0 2.829-2.828l1.767 1.768a2 2 0 1 0 2.829-2.829l-6.364-6.364a2 2 0 1 0-2.829 2.829l1.768 1.767a2 2 0 0 0-2.828 2.829z\"/><path d=\"m9.6 14.4 4.8-4.8\"/>"],["game","Svago","purple","<line x1=\"6\" x2=\"10\" y1=\"11\" y2=\"11\"/><line x1=\"8\" x2=\"8\" y1=\"9\" y2=\"13\"/><line x1=\"15\" x2=\"15.01\" y1=\"12\" y2=\"12\"/><line x1=\"18\" x2=\"18.01\" y1=\"10\" y2=\"10\"/><path d=\"M17.32 5H6.68a4 4 0 0 0-3.978 3.59l-.017.152C2.604 9.416 2 14.456 2 16a3 3 0 0 0 3 3c1 0 1.5-.5 2-1l1.414-1.414A2 2 0 0 1 9.828 16h4.344a2 2 0 0 1 1.414.586L17 18c.5.5 1 1 2 1a3 3 0 0 0 3-3c0-1.545-.604-6.584-.685-7.258q-.01-.075-.017-.151A4 4 0 0 0 17.32 5\"/>"],["briefcase","Lavoro","blue","<path d=\"M12 12h.01\"/><path d=\"M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2\"/><path d=\"M22 13a18.15 18.15 0 0 1-20 0\"/><rect width=\"20\" height=\"14\" x=\"2\" y=\"6\" rx=\"2\"/>"],["laptop","Freelance","teal","<path d=\"M18 5a2 2 0 0 1 2 2v8.526a2 2 0 0 0 .212.897l1.068 2.127a1 1 0 0 1-.9 1.45H3.62a1 1 0 0 1-.9-1.45l1.068-2.127A2 2 0 0 0 4 15.526V7a2 2 0 0 1 2-2z\"/><path d=\"M20.054 15.987H3.946\"/>"],["money","Entrate","green","<rect width=\"20\" height=\"12\" x=\"2\" y=\"6\" rx=\"2\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M6 12h.01M18 12h.01\"/>"],["refund","Rimborsi","green","<path d=\"M9 14 4 9l5-5\"/><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5 5.5 5.5 0 0 1-5.5 5.5H11\"/>"],["key","Affitto","ochre","<path d=\"M2.586 17.414A2 2 0 0 0 2 18.828V21a1 1 0 0 0 1 1h3a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h1a1 1 0 0 0 1-1v-1a1 1 0 0 1 1-1h.172a2 2 0 0 0 1.414-.586l.814-.814a6.5 6.5 0 1 0-4-4z\"/><circle cx=\"16.5\" cy=\"7.5\" r=\".5\" fill=\"currentColor\"/>"],["dog","Animali","ochre","<circle cx=\"11\" cy=\"4\" r=\"2\"/><circle cx=\"18\" cy=\"8\" r=\"2\"/><circle cx=\"20\" cy=\"16\" r=\"2\"/><path d=\"M9 10a5 5 0 0 1 5 5v3.5a3.5 3.5 0 0 1-6.84 1.045q-.64-2.065-2.7-2.705A3.5 3.5 0 0 1 5.5 10Z\"/>"],["school","Istruzione","purple","<path d=\"M21.42 10.922a1 1 0 0 0-.019-1.838L12.83 5.18a2 2 0 0 0-1.66 0L2.6 9.08a1 1 0 0 0 0 1.832l8.57 3.908a2 2 0 0 0 1.66 0z\"/><path d=\"M22 10v6\"/><path d=\"M6 12.5V16a6 3 0 0 0 12 0v-3.5\"/>"],["wrench","Manutenzione","gray","<path d=\"M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.106-3.105c.32-.322.863-.22.983.218a6 6 0 0 1-8.259 7.057l-7.91 7.91a1 1 0 0 1-2.999-3l7.91-7.91a6 6 0 0 1 7.057-8.259c.438.12.54.662.219.984z\"/>"],["fuel","Carburante","blue","<path d=\"M14 13h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6.998a2 2 0 0 0-.59-1.42L18 5\"/><path d=\"M14 21V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v16\"/><path d=\"M2 21h13\"/><path d=\"M3 9h11\"/>"],["bolt","Bollette","ochre","<path d=\"M15.914 4a1.5 1.5 0 0 0-2.474-1.561l-9 9A1.5 1.5 0 0 0 5.5 14h4.002a.5.5 0 0 1 .471.666L8.086 20a1.5 1.5 0 0 0 2.475 1.56l9-9A1.5 1.5 0 0 0 18.5 10h-3.997a.5.5 0 0 1-.472-.667z\"/>"],["music","Musica","purple","<circle cx=\"8\" cy=\"18\" r=\"4\"/><path d=\"M12 18V2l7 4\"/>"],["book","Libri","ochre","<path d=\"M12 5v16\"/><path d=\"M20.001 19A2 2 0 0 0 22 17V5a2 2 0 0 0-1.999-2L16 3.002A5 5 0 0 0 12 5a5 5 0 0 0-4-2H4a2 2 0 0 0-2 2v12a2 2 0 0 0 1.999 2H8a5 5 0 0 1 4 2 5 5 0 0 1 4-2z\"/>"],["movie","Cinema","purple","<path d=\"m12.296 3.464 3.02 3.956\"/><path d=\"M20.2 6 3 11l-.9-2.4c-.3-1.1.3-2.2 1.3-2.5l13.5-4c1.1-.3 2.2.3 2.5 1.3z\"/><path d=\"M3 11h18v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/><path d=\"m6.18 5.276 3.1 3.899\"/>"],["camera","Fotografia","gray","<path d=\"M13.997 4a2 2 0 0 1 1.76 1.05l.486.9A2 2 0 0 0 18.003 7H20a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2h1.997a2 2 0 0 0 1.759-1.048l.489-.904A2 2 0 0 1 10.004 4z\"/><circle cx=\"12\" cy=\"13\" r=\"3\"/>"],["bike","Bicicletta","teal","<circle cx=\"18.5\" cy=\"17.5\" r=\"3.5\"/><circle cx=\"5.5\" cy=\"17.5\" r=\"3.5\"/><circle cx=\"15\" cy=\"5\" r=\"1\"/><path d=\"M12 17.5V14l-3-3 4-3 2 3h2\"/>"],["train","Treno","blue","<path d=\"M8 3.1V7a4 4 0 0 0 8 0V3.1\"/><path d=\"m9 15-1-1\"/><path d=\"m15 15 1-1\"/><path d=\"M9 19c-2.8 0-5-2.2-5-5v-4a8 8 0 0 1 16 0v4c0 2.8-2.2 5-5 5Z\"/><path d=\"m8 19-2 3\"/><path d=\"m16 19 2 3\"/>"],["parking","Parcheggio","blue","<rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"/><path d=\"M9 17V7h4a3 3 0 0 1 0 6H9\"/>"],["hotel","Hotel","teal","<path d=\"M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8\"/><path d=\"M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4\"/><path d=\"M12 4v6\"/><path d=\"M2 18h20\"/>"],["map","Escursioni","green","<path d=\"M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z\"/><path d=\"M15 5.764v15\"/><path d=\"M9 3.236v15\"/>"],["globe","Internet","teal","<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20\"/><path d=\"M2 12h20\"/>"],["wifi","Connessione","blue","<path d=\"M12 20h.01\"/><path d=\"M2 8.82a15 15 0 0 1 20 0\"/><path d=\"M5 12.859a10 10 0 0 1 14 0\"/><path d=\"M8.5 16.429a5 5 0 0 1 7 0\"/>"],["water","Acqua","teal","<path d=\"M12 22a7 7 0 0 0 7-7c0-2-1-3.9-3-5.5s-3.5-4-4-6.5c-.5 2.5-2 4.9-4 6.5S5 13 5 15a7 7 0 0 0 7 7\"/>"],["fire","Gas","orange","<path d=\"M12 3q1 4 4 6.5t3 5.5a1 1 0 0 1-14 0 5 5 0 0 1 1-3 1 1 0 0 0 5 0c0-2-1.5-3-1.5-5q0-2 2.5-4\"/>"],["leaf","Giardino","green","<path d=\"M11 20a10 10 0 0 0 10-10 25.9 25.9 0 0 0-1.04-7.281 1 1 0 0 0-1.755-.325C15.833 5.5 13 5.5 9.8 6.1A7 7 0 0 0 11 20\"/><path d=\"M2 21a5 5 0 0 1 2.911-4.544C7.613 15.212 8.351 15.24 11 13\"/>"],["tools","Attrezzatura","gray","<path d=\"M16 12v4\"/><path d=\"M16 6V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2\"/><path d=\"M17 6a2 2 0 0 1 1.414.586l3 3A2 2 0 0 1 22 11v8a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 .586-1.414l3-3A2 2 0 0 1 7 6z\"/><path d=\"M2 14h20\"/><path d=\"M8 12v4\"/>"],["hammer","Fai da te","ochre","<path d=\"m15 12-9.373 9.373a1 1 0 0 1-3.001-3L12 9\"/><path d=\"m18 15 4-4\"/><path d=\"m21.5 11.5-1.914-1.914A2 2 0 0 1 19 8.172v-.344a2 2 0 0 0-.586-1.414l-1.657-1.657A6 6 0 0 0 12.516 3H9l1.243 1.243A6 6 0 0 1 12 8.485V10l2 2h1.172a2 2 0 0 1 1.414.586L18.5 14.5\"/>"],["pill","Farmacia","red","<path d=\"m10.5 20.5 10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7\"/><path d=\"m8.5 8.5 7 7\"/>"],["tooth","Dentista","teal","<path d=\"M15 11c-2 2-4 2-6 4l-7 7\"/><path d=\"m22 4-7.414 7.414-2-2A2 2 0 0 1 14 6c0-.512.196-1.024.586-1.414A2 2 0 0 1 16 4a2 2 0 0 1 3.262-1.552l2.152 2.138\"/>"],["baby","Bambini","pink","<path d=\"M10 16c.5.3 1.2.5 2 .5s1.5-.2 2-.5\"/><path d=\"M15 12h.01\"/><path d=\"M19.38 6.813A9 9 0 0 1 20.8 10.2a2 2 0 0 1 0 3.6 9 9 0 0 1-17.6 0 2 2 0 0 1 0-3.6A9 9 0 0 1 12 3c2 0 3.5 1.1 3.5 2.5s-.9 2.5-2 2.5c-.8 0-1.5-.4-1.5-1\"/><path d=\"M9 12h.01\"/>"],["people","Famiglia","pink","<path d=\"M18 21a8 8 0 0 0-16 0\"/><circle cx=\"10\" cy=\"8\" r=\"5\"/><path d=\"M22 20c0-3.37-2-6.5-4-8a5 5 0 0 0-.45-8.3\"/>"],["heart","Donazioni","red","<path d=\"M19.414 14.414C21 12.828 22 11.5 22 9.5a5.5 5.5 0 0 0-9.591-3.676.6.6 0 0 1-.818.001A5.5 5.5 0 0 0 2 9.5c0 2.3 1.5 4 3 5.5l5.535 5.362a2 2 0 0 0 2.879.052 2.12 2.12 0 0 0-.004-3 2.124 2.124 0 1 0 3-3 2.124 2.124 0 0 0 3.004 0 2 2 0 0 0 0-2.828l-1.881-1.882a2.41 2.41 0 0 0-3.409 0l-1.71 1.71a2 2 0 0 1-2.828 0 2 2 0 0 1 0-2.828l2.823-2.762\"/>"],["bank","Banca","blue","<path d=\"M10 18v-7\"/><path d=\"M11.119 2.205a2 2 0 0 1 1.762 0l7.84 3.846A.5.5 0 0 1 20.5 7h-17a.5.5 0 0 1-.22-.949z\"/><path d=\"M14 18v-7\"/><path d=\"M18 18v-7\"/><path d=\"M3 22h18\"/><path d=\"M6 18v-7\"/>"],["card","Carta","blue","<rect width=\"20\" height=\"14\" x=\"2\" y=\"5\" rx=\"2\"/><line x1=\"2\" x2=\"22\" y1=\"10\" y2=\"10\"/><path d=\"M6 14h2\"/>"],["wallet","Portafoglio","green","<path d=\"M19 7V4a1 1 0 0 0-1-1H5a2 2 0 0 0 0 4h15a1 1 0 0 1 1 1v4h-3a2 2 0 0 0 0 4h3a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1\"/><path d=\"M3 5v14a2 2 0 0 0 2 2h15a1 1 0 0 0 1-1v-4\"/>"],["piggy","Risparmio","pink","<path d=\"M11 17h3v2a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1v-3a3.16 3.16 0 0 0 2-2h1a1 1 0 0 0 1-1v-2a1 1 0 0 0-1-1h-1a5 5 0 0 0-2-4V3a4 4 0 0 0-3.2 1.6l-.3.4H11a6 6 0 0 0-6 6v1a5 5 0 0 0 2 4v3a1 1 0 0 0 1 1h2a1 1 0 0 0 1-1z\"/><path d=\"M16 10h.01\"/><path d=\"M2 8v1a2 2 0 0 0 2 2h1\"/>"],["chart","Investimenti","green","<path d=\"M12 16v5\"/><path d=\"M16 14.639V21\"/><path d=\"M20 10.656V21\"/><path d=\"m22 3-8.646 8.646a.5.5 0 0 1-.708 0L9.354 8.354a.5.5 0 0 0-.707 0L2 15\"/><path d=\"M4 18.463V21\"/><path d=\"M8 14.656V21\"/>"],["shield","Assicurazioni","blue","<path d=\"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z\"/><path d=\"m9 12 2 2 4-4\"/>"],["receipt","Tasse e ricevute","gray","<path d=\"M13 16H8\"/><path d=\"M14 8H8\"/><path d=\"M16 12H8\"/><path d=\"M4 3a1 1 0 0 1 1-1 1.3 1.3 0 0 1 .7.2l.933.6a1.3 1.3 0 0 0 1.4 0l.934-.6a1.3 1.3 0 0 1 1.4 0l.933.6a1.3 1.3 0 0 0 1.4 0l.933-.6a1.3 1.3 0 0 1 1.4 0l.934.6a1.3 1.3 0 0 0 1.4 0l.933-.6A1.3 1.3 0 0 1 19 2a1 1 0 0 1 1 1v18a1 1 0 0 1-1 1 1.3 1.3 0 0 1-.7-.2l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.934.6a1.3 1.3 0 0 1-1.4 0l-.933-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-1.4 0l-.934-.6a1.3 1.3 0 0 0-1.4 0l-.933.6a1.3 1.3 0 0 1-.7.2 1 1 0 0 1-1-1z\"/>"],["box","Acquisti","ochre","<path d=\"M11 21.73a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73z\"/><path d=\"M12 22V12\"/><polyline points=\"3.29 7 12 12 20.71 7\"/><path d=\"m7.5 4.27 9 5.15\"/>"],["delivery","Spedizioni","orange","<path d=\"M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2\"/><path d=\"M15 18H9\"/><path d=\"M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14\"/><circle cx=\"17\" cy=\"18\" r=\"2\"/><circle cx=\"7\" cy=\"18\" r=\"2\"/>"],["calendar","Appuntamenti","purple","<path d=\"M8 2v3\"/><path d=\"M16 2v3\"/><rect x=\"3\" y=\"3\" width=\"18\" height=\"18\" rx=\"2\"/><path d=\"M3 9h18\"/><path d=\"M8 13h.01\"/><path d=\"M12 13h.01\"/><path d=\"M16 13h.01\"/><path d=\"M8 17h.01\"/><path d=\"M12 17h.01\"/><path d=\"M16 17h.01\"/>"],["sparkle","Bellezza","pink","<path d=\"M11.017 2.814a1 1 0 0 1 1.966 0l1.051 5.558a2 2 0 0 0 1.594 1.594l5.558 1.051a1 1 0 0 1 0 1.966l-5.558 1.051a2 2 0 0 0-1.594 1.594l-1.051 5.558a1 1 0 0 1-1.966 0l-1.051-5.558a2 2 0 0 0-1.594-1.594l-5.558-1.051a1 1 0 0 1 0-1.966l5.558-1.051a2 2 0 0 0 1.594-1.594z\"/><path d=\"M20 2v4\"/><path d=\"M22 4h-4\"/><circle cx=\"4\" cy=\"20\" r=\"2\"/>"],["bag","Shopping","orange","<path d=\"M16 10a4 4 0 0 1-8 0\"/><path d=\"M3.103 6.034h17.794\"/><path d=\"M3.4 5.467a2 2 0 0 0-.4 1.2V20a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6.667a2 2 0 0 0-.4-1.2l-2-2.667A2 2 0 0 0 17 2H7a2 2 0 0 0-1.6.8z\"/>"],["monitor","Tecnologia","blue","<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>"],["clock","Tempo libero","purple","<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M12 6v6l4 2\"/>"]].map(([id,label,tone,svg])=>[id,{label,tone,svg}]));
const categoryTones = new Map([["blue","Blu"],["green","Verde"],["orange","Arancione"],["red","Rosso"],["purple","Viola"],["pink","Rosa"],["teal","Turchese"],["ochre","Ocra"],["gray","Grigio"]]);
const legacyIcon = new Map([
  ['🏠','home'],['🏡','home'],['🚗','car'],['🚙','car'],['🍽','utensils'],['🍴','utensils'],['🍕','utensils'],['☕','coffee'],['👕','shirt'],['✈','plane'],['💚','health'],['❤️','heart'],['💊','pill'],['🛒','cart'],['🧴','personal'],['🚌','bus'],['📱','phone'],['🎁','gift'],['🏃','sport'],['🏋','sport'],['🎮','game'],['💼','briefcase'],['💻','laptop'],['💸','refund'],['💰','money'],['🏷','tag'],['🐶','dog'],['🐱','dog'],['🐾','dog'],['⛽','fuel'],['🎓','school'],['📚','book'],['🎵','music'],['🔧','wrench'],['💡','bolt'],['🚆','train'],['🚲','bike'],['💳','card'],['⚡','bolt'],['🏦','bank'],['🛍','bag'],['👶','baby'],['🌱','leaf'],['🏨','hotel']
].map(([emoji,id])=>[emoji.replace(/\uFE0F/g,''),id]));
const categoryAliases = [
  [/affitto percepito|affitt|mutuo/,'key'],[/alimenta|supermercat|spesa|grocery/,'cart'],[/ristoran|ristoraz|cibo|pizz|pasti/,'utensils'],[/\bbar\b|caff|colaz/,'coffee'],[/carburant|benzina|diesel/,'fuel'],[/parchegg/,'parking'],[/auto|automobil|moto/,'car'],[/trasport|autobus|metro/,'bus'],[/treno|ferrovi/,'train'],[/bici|cicl/,'bike'],[/casa|abitaz|condomin/,'home'],[/vestit|abbigliam|scarpe/,'shirt'],[/viagg|voli|vacanz/,'plane'],[/hotel|alberg/,'hotel'],[/farmac|medicin/,'pill'],[/denti|odont/,'tooth'],[/salut|medic|visite/,'health'],[/cura personal|igiene/,'personal'],[/bellezza|parrucch/,'sparkle'],[/abbonam|telefon/,'phone'],[/regal/,'gift'],[/sport|palestr|fitness/,'sport'],[/intratten|svago|giochi/,'game'],[/stipend|lavor/,'briefcase'],[/freelance/,'laptop'],[/rimbor/,'refund'],[/animal|cane|gatt/,'dog'],[/scuol|universit|istruzion|corsi/,'school'],[/libri|lettura/,'book'],[/musica|concert/,'music'],[/cinema|film/,'movie'],[/fotograf/,'camera'],[/manutenz|riparaz/,'wrench'],[/bollett|elettric|luce/,'bolt'],[/internet|fibra/,'wifi'],[/acqua/,'water'],[/gas/,'fire'],[/giardin|piante/,'leaf'],[/bimb|bambin/,'baby'],[/famigli/,'people'],[/donaz|benefic/,'heart'],[/banca/,'bank'],[/risparm/,'piggy'],[/invest/,'chart'],[/assicur/,'shield'],[/tass|impost/,'receipt'],[/spediz/,'delivery'],[/tecnolog|computer/,'monitor'],[/shopping|acquist/,'bag'],[/entrate|ricavi/,'money']
];
function autoCategoryIcon(name,legacyName=name) {
  const emoji=state.customEmoji[legacyName];
  const mapped=typeof emoji==='string'?legacyIcon.get(emoji.replace(/\uFE0F/g,'')):null;
  if(mapped)return mapped;
  const lower=String(name).trim().toLocaleLowerCase('it-IT');
  return categoryAliases.find(([pattern])=>pattern.test(lower))?.[1] || 'tag';
}
function categoryStyle(name,choice=state.categoryAppearance[name]||{},legacyName=name) {
  const id=categoryIcons.has(choice.icon)?choice.icon:autoCategoryIcon(name,legacyName);
  const icon=categoryIcons.get(id);
  return {id,icon,tone:categoryTones.has(choice.color)?choice.color:icon.tone};
}
function categoryBadge(name,choice,legacyName) {
  const {icon,tone}=categoryStyle(name,choice,legacyName);
  return '<span class="category-badge" data-tone="'+tone+'" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">'+icon.svg+'</svg></span>';
}
function categoryInline(name) {
  return '<span class="category-inline">'+categoryBadge(name)+'<span>'+h(name)+'</span></span>';
}
function categoryLabel(name) { return name; }
function appearancePicker(name='') {
  const selected=state.categoryAppearance[name]||{};
  const pickedIcon=categoryIcons.has(selected.icon)?selected.icon:'';
  const pickedColor=categoryTones.has(selected.color)?selected.color:'';
  const radio=(group,value,actual,label,markup)=>'<label class="appearance-option" title="'+h(label)+'"><input type="radio" name="'+group+'" value="'+h(value)+'"'+(value===actual?' checked':'')+'><span class="appearance-choice">'+markup+'<span class="sr-only">'+h(label)+'</span></span></label>';
  const autoIcon=radio('icon','',pickedIcon,'Icona automatica','<span class="appearance-auto" aria-hidden="true">Auto</span>');
  return '<fieldset class="appearance-picker"><legend>Aspetto categoria</legend>'+
    '<div class="appearance-preview">'+categoryBadge(name)+'<span><strong class="appearance-name">'+h(name||'Nuova categoria')+'</strong></span></div>'+
    '<details class="appearance-icons"><summary>Scegli icona</summary><div class="appearance-icon-grid">'+autoIcon+
    [...categoryIcons].map(([id,item])=>radio('icon',id,pickedIcon,item.label,categoryBadge('',{icon:id,color:pickedColor}))).join('')+'</div></details>'+
    '<div class="appearance-colors"><span class="appearance-label">Colore</span><div class="appearance-colors-grid">'+
    radio('color','',pickedColor,'Colore automatico','<span class="appearance-auto" aria-hidden="true">Auto</span>')+
    [...categoryTones].map(([id,label])=>radio('color',id,pickedColor,label,'<span class="appearance-swatch" data-tone="'+id+'" aria-hidden="true"></span>')).join('')+
    '</div></div></fieldset>';
}
function bindAppearance(form,originalName='') {
  if(!form)return;
  const field=form.querySelector('.appearance-picker');
  if(!field)return;
  const nameInput=form.elements.namedItem('name');
  const list=form.elements.namedItem('list');
  const preview=field.querySelector('.appearance-preview');
  const update=()=>{
    field.hidden=field.disabled=list?.value==='methods';
    const name=nameInput.value.trim();
    const choice={icon:form.elements.namedItem('icon').value,color:form.elements.namedItem('color').value};
    preview.innerHTML=categoryBadge(name,choice,originalName)+'<span><strong class="appearance-name">'+h(name||'Nuova categoria')+'</strong></span>';
    field.querySelectorAll('.appearance-icon-grid .category-badge').forEach(badge=>{
      const id=badge.closest('label').querySelector('input').value;
      badge.dataset.tone=categoryTones.has(choice.color)?choice.color:categoryIcons.get(id).tone;
    });
  };
  field.addEventListener('change',update);
  nameInput.addEventListener('input',update);
  list?.addEventListener('change',update);
  update();
}
function saveCategoryAppearance(draft,name,values) {
  const icon=categoryIcons.has(values.icon)?values.icon:'';
  const color=categoryTones.has(values.color)?values.color:'';
  if(icon||color)draft.categoryAppearance[name]={icon,color};
  else delete draft.categoryAppearance[name];
}

function categoriesFor(type) { return state[type==='income'?'incCategories':'categories']; }
function entryList(rows,edit=true,showDate=true) {
  if (!rows.length) return empty('Nessun movimento.');
  return '<div class="list">'+rows.map(row=>{
    const nominal=row.type==='income'?'+':'−';
    return '<article class="row movement-item">'+categoryBadge(row.category)+'<div class="entry-label"><h3>'+h(privacyActive ? (row.subcategory || row.category) : (row.desc || row.subcategory || row.category))+'</h3><p class="sub">'+
      h([showDate?row.date.split('-').reverse().join('/'):'',[row.category,row.subcategory].filter(Boolean).join(' · '),row.method,privacyActive?'':row.note].filter(Boolean).join(' \u00b7 '))+'</p></div><span class="total '+row.type+'">'+nominal+fmt(row.amount)+'</span>'+
      (edit?iconButton('&#8943;','Modifica movimento','edit-entry',row.id):'')+'</article>';
  }).join('')+'</div>';
}
function budgetLine(label, value, max) {
  return '<div class="stack compact"><div class="row"><strong>'+h(label)+'</strong><span>'+fmt(value)+' / '+fmt(max)+'</span></div>'+bar(value,max)+
    (value>max?'<p class="expense">Oltre il limite di '+fmt(value-max)+'</p>':'')+'</div>';
}
function chart(rows) {
  if(privacyActive)return hiddenChart();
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
function spendingByCategory(rows) {
  const values = new Map();
  for (const row of rows) {
    if (row.type === 'expense') values.set(row.category, (values.get(row.category) ?? 0) + Math.round(row.amount * 100));
  }
  return [...values].sort((a,b)=>b[1]-a[1]).map(([name,cents])=>[name,cents/100]);
}
function categoryBreakdown(rows) {
  if(privacyActive)return hiddenChart();
  const ranked = spendingByCategory(rows);
  if (!ranked.length) return empty('Nessuna spesa nel periodo.');
  const total = sum(rows.filter(row=>row.type==='expense'));
  const listed = ranked.length>5 ? [...ranked.slice(0,4),['Altre categorie',ranked.slice(4).reduce((cents,[,value])=>cents+Math.round(value*100),0)/100]] : ranked;
  const colors = listed.map(([name])=>'var(--cat-'+categoryStyle(name).tone+')');
  let offset = 0;
  const stops = listed.map(([,value],index)=>{
    const start = offset;
    offset += value / total * 100;
    const gap=Math.min(.45,(offset-start)*.15);
    return colors[index]+' '+start+'% '+(offset-gap)+'%, var(--card) '+(offset-gap)+'% '+offset+'%';
  });
  return '<div class="category-breakdown"><div class="donut" aria-hidden="true" style="--slices:conic-gradient('+stops.join(',')+')"></div>'+
    '<ul class="category-legend">'+listed.map(([name,value])=>'<li>'+categoryInline(name)+'<strong>'+fmt(value)+'</strong></li>').join('')+'</ul></div>';
}
function changeMonth(month, step) {
  const date = civil(month+'-01');
  date.setUTCMonth(date.getUTCMonth()+step);
  return utcDay(date).slice(0,7);
}
function limitsForMonth(month) {
  const limits = {...state.budgets, '':state.monthlyBudget, ...state.budgetOverrides[month]};
  const { '': total, ...categories } = limits;
  return {total,categories};
}
function monthForecast(month, now, rows) {
  const [first,end]=periodBounds(month);
  const elapsed=Number(now.slice(8));
  const remaining=Number(end.slice(8))-elapsed;
  if(elapsed<3||remaining<=0)return null;
  const plannedRows=rows.filter(row=>row.type==='expense');
  const variable=plannedRows.filter(row=>row.date<=now&&!row.recurringId&&!row.settlementPlanId&&!row.installmentPayment);
  if(!variable.length)return null;
  const recorded=new Set(state.expenses.filter(row=>row.recurringId).map(row=>recurringPaymentKey(row.recurringId,row.occurrenceDate??row.date)));
  const before=dayOffset(first,-1);
  let outstanding=0;
  for(const rec of state.recurring){
    const cursor=rec.lastApplied&&rec.lastApplied>before?rec.lastApplied:before;
    for(const date of getDueDates({...rec,lastApplied:cursor},end,31)){
      if(!recorded.has(recurringPaymentKey(rec.id,date)))outstanding+=Math.round(recurringAmountForDate(rec,date)*100);
    }
  }
  return (Math.round(sum(plannedRows)*100)+outstanding+Math.round(sum(variable)*100*remaining/elapsed))/100;
}
function shouldShowWelcome() { return !readOnly && !archivePresent; }
function welcomeView() {
  return '<section class="hero welcome-hero"><h1>Benvenuto in Spese</h1>'+
    '<p>Registra le spese e tieni sotto controllo quanto spendi ogni mese. Il tuo archivio viene salvato in questo browser.</p>'+
    button('Inizia a utilizzare Spese','start-welcome','','primary hero-action')+'</section>'+
    card('Recupera i tuoi dati',empty('Se hai gi\u00e0 un backup di Spese, puoi importarlo qui.')+
      '<label>Importa archivio JSON<input id="import" type="file" accept=".json,application/json"></label>');
}
function home() {
  if(welcome)return welcomeView();
  const rows = state.expenses.filter(row => row.date.startsWith(periods.month));
  const {income, expense} = totals(rows);
  const expenses = rows.filter(row => row.type === 'expense');
  const pending = pendingRecurringPayments(state.recurring);
  const due = upcoming();
  const limits = limitsForMonth(periods.month);
  const catBudgets = Object.entries(limits.categories).filter(([,limit]) => limit > 0);
  const visible = state.showIncome ? rows : expenses;
  const now = today();
  const current = periods.month === now.slice(0,7);
  const completed = periods.month < now.slice(0,7);
  const next = civil(changeMonth(periods.month,1)+'-01');
  next.setUTCDate(0);
  const days = current ? Number(now.slice(8)) : next.getUTCDate();
  const previousMonth = changeMonth(periods.month,-1);
  const elapsedExpenses = current ? expenses.filter(row=>row.date<=now) : expenses;
  const previous = state.expenses.filter(row=>row.type==='expense' && row.date.startsWith(previousMonth) && (!current || Number(row.date.slice(8))<=days));
  const baseline = sum(previous);
  const variation = !privacyActive && (current||completed) && baseline ? new Intl.NumberFormat('it-IT',{style:'percent',signDisplay:'exceptZero',maximumFractionDigits:0}).format((sum(elapsedExpenses)-baseline)/baseline) : '';
  const comparisonClass = variation.startsWith('+') ? 'month-comparison-up' : variation.startsWith('-') ? 'month-comparison-down' : '';
  const forecast = current&&state.showForecast&&!privacyActive?monthForecast(periods.month,now,rows):null;
  const monthPicker = '<div class="month-picker">'+button('&#8249;<span class="sr-only">Mese precedente</span>','step-month','-1')+
    monthSelect('period-month',periods.month)+button('&#8250;<span class="sr-only">Mese successivo</span>','step-month','1')+'</div>';
  return monthPicker+
    '<section class="hero"><h1>Spese del mese</h1><p class="balance">'+fmt(expense)+'</p>'+
    (variation?'<p class="month-comparison '+comparisonClass+'">'+h(variation+' rispetto a '+monthName(previousMonth))+'</p>':'')+
    (state.showIncome?'<div class="metrics"><div class="metric">Entrate<strong>'+fmt(income)+'</strong></div>'+
      '<div class="metric">Saldo<strong>'+fmt(income-expense)+'</strong></div></div>':'')+
    button(state.showIncome?'+ Aggiungi movimento':'+ Aggiungi spesa','edit-entry','','primary hero-action')+'</section>'+
    (limits.total || catBudgets.length ? card('Budget',
      (limits.total?budgetLine('Budget mensile',expense,limits.total):'')+
      catBudgets.map(([name,limit])=>budgetLine(categoryInline(name),sum(expenses.filter(row=>row.category===name)),limit)).join('')):'')+
    (current||completed?'<div class="grid">'+card('Media giornaliera','<strong>'+fmt(sum(elapsedExpenses)/days)+'</strong>')+
      (current&&state.showForecast&&now<periodBounds(periods.month)[1]?card('Previsione fine mese',privacyActive?'<strong>'+fmt(0)+'</strong>':
        forecast===null?empty('Servono almeno tre giorni e una spesa occasionale.'):
          '<strong>'+fmt(forecast)+'</strong>'+empty('Stima basata su spese occasionali e scadenze.')):'')+'</div>':'')+
    card('Dove hai speso',categoryBreakdown(expenses))+
    '<div class="grid">'+card('Prossime scadenze',pending.length?pendingRecurringCard(pending.slice(0,3))+button('Vedi tutte','open-plans'):due.length?due.map(({date,rec})=>'<div class="row"><span>'+h(rec.desc)+
      ' <small>'+h(date.split('-').reverse().join('/'))+'</small></span><strong>'+fmt(recurringAmountForDate(rec,date))+'</strong></div>').join(''):empty('Nessuna scadenza imminente.'))+
    card('Ultimi movimenti',entryList(sorted(visible).slice(0,5)))+'</div>';
}
function movementKind(row, installments) {
  if(row.installmentPayment || row.settlementPlanId || installments.has(row.recurringId))return 'installment';
  return row.recurringId?'recurring':'occasional';
}
function movementFilter() {
  const query=filter.q.trim().toLocaleLowerCase('it-IT');
  const installments=new Set(state.recurring.filter(rec=>rec.installments).map(rec=>rec.id));
  const min=!privacyActive&&filter.minimum!==''?Number(filter.minimum):null;
  const max=!privacyActive&&filter.maximum!==''?Number(filter.maximum):null;
  return row=>(state.showIncome||row.type==='expense')&&
    (!filter.month||row.date.startsWith(filter.month))&&(!filter.type||row.type===filter.type)&&
    (!filter.from||row.date>=filter.from)&&(!filter.to||row.date<=filter.to)&&
    (!filter.category||row.category===filter.category)&&(!filter.method||row.method===filter.method)&&
    (!filter.subcategory||row.subcategory===filter.subcategory)&&(!filter.kind||movementKind(row,installments)===filter.kind)&&
    (min===null||row.amount>=min)&&(max===null||row.amount<=max)&&
    [privacyActive?'':row.desc,privacyActive?'':row.note,row.category,row.subcategory,row.method].join(' ').toLocaleLowerCase('it-IT').includes(query);
}
function movementGroups(rows) {
  const groups=new Map();
  for(const row of rows){
    if(!groups.has(row.date))groups.set(row.date,[]);
    groups.get(row.date).push(row);
  }
  const now=today();
  const yesterday=dayOffset(now,-1);
  return [...groups].map(([date,items])=>{
    const label=date===now?'Oggi':date===yesterday?'Ieri':date.split('-').reverse().join('/');
    const daily=totals(items);
    const amounts=state.showIncome?'Uscite '+fmt(daily.expense)+' / Entrate '+fmt(daily.income):fmt(daily.expense);
    const dayLabel=date===now||date===yesterday
      ? label+', '+civil(date).toLocaleDateString('it-IT',{day:'numeric',month:'short',timeZone:'UTC'})
      : label;
    return '<section class="movement-group" aria-labelledby="movement-day-'+h(date)+'">'+
      '<header class="movement-day-header"><h3 id="movement-day-'+h(date)+'">'+h(dayLabel)+'</h3>'+
      '<span class="movement-day-total">'+amounts+'</span></header>'+entryList(items,true,false)+'</section>';
  }).join('');
}
function renderResults() {
  const rows=sorted(state.expenses.filter(movementFilter()));
  const summary=totals(rows);
  const byAmount=filter.sort==='amount'&&!privacyActive;
  if(byAmount)rows.sort((a,b)=>b.amount-a.amount);
  const content=rows.length?(byAmount?entryList(rows):movementGroups(rows)):empty('Nessun movimento corrisponde ai filtri.');
  $('results').innerHTML='<div class="selection-total"><span>'+(state.showIncome?'Uscite della selezione':'Totale selezione')+'</span><strong>'+
    fmt(summary.expense)+'</strong>'+(state.showIncome?'<span>Entrate '+fmt(summary.income)+'</span>':'')+'</div>'+content;
}
function entries() {
  const cats=[...new Set([...state.categories,...(state.showIncome?state.incCategories:[]),...state.expenses.filter(row=>state.showIncome||row.type==='expense').map(row=>row.category)])].sort();
  const methods=[...new Set([...state.methods,...state.expenses.map(row=>row.method).filter(Boolean)])];
  const subs=[...new Set([...Object.values(state.subcategories).flat(),...state.expenses.map(row=>row.subcategory).filter(Boolean)])].sort();
  const expanded=Boolean(filter.category||filter.method||filter.type||filter.from||filter.to||filter.subcategory||filter.kind||filter.minimum||filter.maximum||filter.sort);
  return heading('Movimenti',button(state.showIncome?'+ Aggiungi movimento':'+ Aggiungi spesa','edit-entry','','primary'))+
    '<section class="card stack movement-filter-card" aria-label="Filtri"><div class="fields movement-filter-main">'+input('q','Cerca',filter.q,'type="search" placeholder="Cerca movimento"')+
    monthSelect('month',filter.month,true)+'</div>'+
    '<details class="movement-filters" '+(expanded?'open':'')+'><summary>Altri filtri</summary><div class="fields">'+(state.showIncome?select('type','Tipo',[['','Tutti'],...typeOptions],filter.type):'')+
    select('category','Categoria',[['','Tutte'],...cats.map(name=>[name,categoryLabel(name)])],filter.category)+
    select('method','Metodo',[['','Tutti'],...pairs(methods)],filter.method)+
    input('from','Dal',filter.from,'type="date"')+input('to','Al',filter.to,'type="date"')+
    select('subcategory','Sottocategoria',[['','Tutte'],...pairs(subs)],filter.subcategory)+
    select('kind','Tipo di spesa',[['','Tutti'],['occasional','Occasionali'],['recurring','Ricorrenti'],['installment','Rate ed estinzioni']],filter.kind)+
    (privacyActive?'':input('minimum','Importo minimo',filter.minimum,'type="number" step="0.01" min="0" inputmode="decimal"')+
      input('maximum','Importo massimo',filter.maximum,'type="number" step="0.01" min="0" inputmode="decimal"')+
      select('sort','Ordina per',[['','Data (pi\u00f9 recenti)'],['amount','Importo (pi\u00f9 alto)']],filter.sort))+
    '</div></details><div class="filter-footer">'+button('Azzera filtri','reset-filters')+'</div></section>'+
    '<section class="card" id="results" aria-label="Risultati"></section>';
}
function expenseCents(value) {
  requireData(/^\d+(?:[.,]\d{1,2})?$/.test(value), 'importo con al massimo due decimali');
  const [whole, fraction=''] = value.split(/[.,]/);
  const cents = Number(whole)*100 + Number(fraction.padEnd(2,'0'));
  requireData(Number.isSafeInteger(cents) && cents <= 99999999900, 'importo');
  return cents;
}
function calculatorAmount(expression) {
  const clean = expression.trim();
  requireData(/^\d+(?:[.,]\d{1,2})?(?:\s*[+-]\s*\d+(?:[.,]\d{1,2})?)*$/.test(clean), 'usa importi separati da + o -');
  const tokens = clean.match(/\d+(?:[.,]\d{1,2})?|[+-]/g);
  let total = expenseCents(tokens[0]);
  for (let index=1; index<tokens.length; index+=2) {
    const operand = expenseCents(tokens[index+1]);
    total += tokens[index]==='+' ? operand : -operand;
    requireData(Number.isSafeInteger(total), 'importo troppo grande');
  }
  requireData(total>0 && total<=99999999900, 'il totale deve essere positivo e valido');
  return total;
}
function editEntry(id, duplicate = false, template = null) {
  const original=state.expenses.find(item=>item.id===id);
  if (id&&!original) return;
  const row=duplicate?null:original;
  const item=original??(template?{...template,type:'expense',date:today(),note:''}:null)??{desc:'',note:'',amount:'',date:today(),type:'expense',method:state.preferredMethod,category:state.currentType==='expense'?state.selectedCat:''};
  const form=openForm(row?'Modifica movimento':duplicate?'Duplica movimento':state.showIncome?'Nuovo movimento':'Nuova spesa',
    '<div class="expense-amount">'+input('amount','Importo in euro',String(item.amount).replace('.',','),'required inputmode="decimal" autocomplete="off"')+'</div>'+
    (!original&&state.quickTemplates.length?'<details class="quick-templates"><summary>Spese rapide</summary>'+quickTemplateButtons()+'</details>':'')+
    '<details class="expense-calculator"><summary>Calcolatrice</summary><label>Somma o sottrai importi<input id="calc-expression" inputmode="text" maxlength="160" placeholder="12,50 + 8,90 + 4,60"></label>'+
    '<button id="calc-apply" type="button">Usa il totale</button><p id="calc-status" class="sub" role="status"></p></details>'+
    (state.showIncome?select('type','Tipo',typeOptions,item.type):'<input type="hidden" name="type" value="expense">')+
    '<fieldset class="category-picker"><legend>Categoria</legend><div class="category-grid"></div>'+
    select('category','Tutte le categorie',[],item.category)+'</fieldset>'+
    '<div class="subcategory-field" hidden>'+select('subcategory','Sottocategoria (facoltativa)',[],'')+'</div>'+
    input('desc','Descrizione (facoltativa)',item.desc,'maxlength="8000"')+
    '<details class="expense-details"><summary>Altri dettagli</summary>'+input('date','Data',duplicate?today():item.date,'type="date" required')+
    select('method','Metodo',[['','Non indicato'],...pairs([...new Set([...state.methods,item.method].filter(Boolean))])],item.method)+
    input('note','Nota',item.note,'maxlength="8000"')+'</details>'+(row?'<div class="actions">'+button('Duplica','duplicate-entry',id)+(row.type==='expense'?button('Salva come spesa rapida','save-template',id):'')+button('Elimina movimento','delete-entry',id,'danger')+'</div>':''),
    (draft,v)=>{
      const cents = expenseCents(v.amount.trim());
      requireData(cents>0, "L'importo deve essere maggiore di zero");
      if (!v.category) throw new Error('Scegli una categoria.');
      const next={...row,...v,id:row?.id??genId(),desc:v.desc.trim(),subcategory:v.type==='expense'?v.subcategory:'',amount:cents/100};
      if (row?.recurringId) next.occurrenceDate=row.occurrenceDate??row.date;
      if (row) draft.expenses[draft.expenses.findIndex(e=>e.id===id)]=next;
      else draft.expenses.push(next);
      draft.currentType=v.type; draft.selectedCat=v.category;
    },row?'Salva modifiche':state.showIncome?'Salva movimento':'Salva spesa');
  if(!form)return;
  const equation = $('calc-expression');
  const status = $('calc-status');
  const useTotal = () => {
    try {
      const amount = calculatorAmount(equation.value) / 100;
      form.elements.amount.value = amount.toFixed(2).replace('.',',');
      status.textContent = 'Importo impostato a '+fmt(amount);
    } catch (error) {
      status.textContent = error.message;
    }
  };
  $('calc-apply').onclick = useTotal;
  equation.onkeydown = event => {
    if (event.key !== 'Enter') return;
    event.preventDefault();
    useTotal();
  };
  const categoriesGrid = form.querySelector('.category-grid');
  const subcategoryField = form.querySelector('.subcategory-field');
  const syncSelection = (preserve = false) => {
    const category = form.elements.category.value;
    const subcategories = own(state.subcategories, category) ? state.subcategories[category] : [];
    const current = preserve && form.elements.type.value === item.type && category === item.category ? item.subcategory : '';
    const names = [...new Set([...subcategories,current].filter(Boolean))];
    subcategoryField.hidden = !names.length || form.elements.type.value !== 'expense';
    form.elements.subcategory.innerHTML = options([['','Nessuna'],...pairs(names)],current);
    for (const tile of categoriesGrid.querySelectorAll('button')) {
      tile.setAttribute('aria-pressed',String(tile.dataset.category === category));
    }
  };
  const syncCategories=()=>{
    const names=categoriesFor(form.elements.type.value);
    const current=form.elements.type.value===item.type?item.category:'';
    categoriesGrid.innerHTML = names.slice(0,6).map(name =>
      '<button type="button" class="category-tile" data-category="'+h(name)+'" aria-pressed="false">'+
      categoryBadge(name)+h(name)+'</button>').join('');
    form.elements.category.required=true;
    form.elements.category.innerHTML=options([['','Scegli categoria'],...[...new Set([...names,current].filter(Boolean))].map(name=>[name,categoryLabel(name)])],current);
    syncSelection(true);
  };
  categoriesGrid.onclick = event => {
    const tile = event.target.closest('button[data-category]');
    if (!tile || form.elements.category.value === tile.dataset.category) return;
    form.elements.category.value = tile.dataset.category;
    syncSelection();
  };
  form.elements.category.onchange = () => syncSelection();
  form.elements.type.onchange=syncCategories;
  syncCategories();
  if (!mobileLayout.matches) form.elements.amount.focus();
}
function quickTemplateButtons() {
  return '<div class="actions">'+state.quickTemplates.map(template=>
    button(h(template.name)+' <small>'+fmt(template.amount)+'</small>','open-template',template.id)).join('')+'</div>';
}
function saveQuickTemplate(id) {
  const row=state.expenses.find(item=>item.id===id && item.type==='expense');
  if (!row) return;
  openForm('Salva come spesa rapida',
    input('name','Nome',(row.desc||row.subcategory||row.category).slice(0,120),'required maxlength="120"'),
    (draft,values)=>{
      requireData(draft.quickTemplates.length<100,'raggiunto il limite di spese rapide');
      const {amount,category,subcategory,method,desc}=row;
      draft.quickTemplates.push({id:genId(),name:values.name.trim(),amount,category,subcategory,method,desc});
    },'Salva modello');
}
function removeItem(key,id,label) {
  const expected=persistedRaw;
  showModal('Elimina '+label,'Verrà salvata una copia recuperabile dell’archivio.','Elimina',async()=>{
    if (await commit(draft=>{ draft[key]=draft[key].filter(row=>row.id!==id); },true,expected)) {
      refreshData(); toast('Eliminato');
    }
  });
}
function pendingRecurringCard(pending) {
  return '<div class="list">'+pending.map(({rec,date})=>'<div class="row"><div class="entry-label"><strong>'+
    h(rec.desc)+'</strong><p class="sub">'+h(date.split('-').reverse().join('/'))+' \u00b7 Stima '+fmt(rec.amount)+'</p></div>'+
    button('Conferma importo','confirm-rec',rec.id)+'</div>').join('')+'</div>';
}
function confirmRecurring(id) {
  const pending=pendingRecurringPayments(state.recurring).find(({rec})=>rec.id===id);
  if (!pending) return;
  const {rec,date}=pending;
  const form=openForm('Conferma '+rec.desc,
    '<p class="sub">Scadenza del '+h(date.split('-').reverse().join('/'))+'</p>'+
    input('amount','Importo effettivo in euro',String(rec.amount).replace('.',','),'required inputmode="decimal"')+
    button('Ricordamelo domani','postpone-rec',id),
    (draft,values)=>{
      const cents=expenseCents(values.amount.trim());
      requireData(cents>0,'importo maggiore di zero');
      const current=draft.recurring.find(item=>item.id===id && item.registration==='confirm');
      requireData(current && getDueDates(current,today(),1)[0]===date,'scadenza aggiornata');
      registerRecurringPayment(draft,current,date,cents/100);
      current.lastApplied=date;
      current.remindOn='';
    },'Registra spesa');
  if (!mobileLayout.matches) form?.elements.amount.focus();
}
async function postponeRecurring(id) {
  const changed=await commit(draft=>{
    const row=draft.recurring.find(item=>item.id===id && item.registration==='confirm');
    requireData(row,'ricorrenza disponibile');
    row.remindOn=nextDay(today());
  });
  if(changed){
    $('modal').close();
    refreshData();
    toast('Promemoria rinviato a domani');
  }
}
function installmentStatus(rec) {
  const {count,paid,advance,finalAmount,closedOn}=rec.installments;
  const future = getDueDates({...rec,paused:false},rec.endDue,count);
  const payments = new Map(state.expenses.filter(row=>row.recurringId===rec.id).map(row=>[row.occurrenceDate??row.date,row.amount]));
  const scheduled = anchoredDueDates({...rec,lastApplied:null,paused:false},rec.endDue,count);
  const registered = scheduled.filter(date=>payments.has(date));
  const ordinaryCents = Math.round(rec.amount*100);
  const advanceCents = Math.round(advance*100);
  const settled = Math.round(sum(state.expenses.filter(row=>row.settlementPlanId===rec.id))*100);
  const paidCents = advanceCents+paid*ordinaryCents+settled+registered.reduce((total,date)=>total+Math.round(payments.get(date)*100),0);
  const remainingCents = closedOn?0:scheduled.filter(date=>!payments.has(date)).reduce((total,date)=>
    total+Math.round(recurringAmountForDate(rec,date)*100),0);
  const totalCents = advanceCents+ordinaryCents*(count-1)+Math.round((finalAmount??rec.amount)*100);
  return {count,paid:paid+registered.length,remaining:closedOn?0:count-paid-registered.length,paidCents,remainingCents,totalCents,next:future[0]};
}
function installmentCard() {
  const plans = state.recurring.filter(rec=>rec.installments);
  const rows = plans.map(rec=>{
    const status = installmentStatus(rec);
    const closedOn = rec.installments.closedOn;
    const shortDate = date=>date.split('-').reverse().join('/');
    const progress = closedOn?'Estinto il '+shortDate(closedOn):status.paid+' di '+status.count+' rate pagate';
    const due = !closedOn && status.next ? (rec.paused?'Sospeso':'Prossima '+shortDate(status.next))+' \u00b7 '+fmt(recurringAmountForDate(rec,status.next)) : '';
    const controls = rowMenu('Azioni per '+rec.desc,button('Modifica','edit-installment',rec.id)+(closedOn?'':
      button(rec.paused?'Riprendi':'Sospendi','pause-installment',rec.id)+(status.remaining?button('Estingui piano','settle-installment',rec.id):'')));
    const details = [
      ['Pagato',fmt(status.paidCents/100)],
      ...(!closedOn?[['Totale previsto',fmt(status.totalCents/100)],['Ultima scadenza',shortDate(rec.endDue)]]:[]),
      ...(rec.installments.advance?[['Anticipo gi\u00e0 versato',fmt(rec.installments.advance)]]:[]),
      ...(rec.installments.finalAmount!=null&&!closedOn?[['Ultima rata',fmt(rec.installments.finalAmount)]]:[])
    ];
    return '<article class="installment-item"><div class="installment-title"><strong>'+h(rec.desc)+'</strong>'+
      '<span><small>Residuo</small><strong>'+fmt(status.remainingCents/100)+'</strong></span></div>'+
      '<p class="sub">'+h(progress)+'</p>'+bar(closedOn?status.count:status.paid,status.count)+
      (due?'<p class="sub">'+h(due)+'</p>':'')+
      '<details class="installment-details"><summary>Dettagli e azioni</summary><dl>'+
      details.map(([label,value])=>'<div><dt>'+label+'</dt><dd>'+h(value)+'</dd></div>').join('')+
      '</dl><div class="installment-actions">'+controls+'</div></details></article>';
  });
  return card('Acquisti a rate',button('+ Piano rateale','edit-installment','','primary')+
    (rows.length?'<div class="list installment-list">'+rows.join('')+'</div>':empty('Nessun piano rateale.')));
}
function settleInstallment(id) {
  const rec=state.recurring.find(row=>row.id===id && row.installments && !row.installments.closedOn);
  if(!rec)return;
  const status=installmentStatus(rec);
  if(!status.remaining)return;
  openForm('Estingui '+rec.desc,
    empty('Il pagamento verr\u00e0 registrato nei Movimenti e il piano verr\u00e0 chiuso.')+
    input('amount','Importo effettivamente versato',String(status.remainingCents/100).replace('.',','),'required inputmode="decimal"'),
    (draft,values)=>{
      const cents=expenseCents(values.amount.trim());
      requireData(cents>0,'importo maggiore di zero');
      const plan=draft.recurring.find(row=>row.id===id && row.installments && !row.installments.closedOn);
      requireData(plan,'piano rateale aperto');
      const date=today();
      plan.installments.closedOn=date;
      draft.expenses.push({id:genId(),date,desc:'Estinzione '+plan.desc.slice(0,7989),amount:cents/100,type:'expense',
        category:plan.category,method:plan.method,note:'',settlementPlanId:id});
    },'Registra e chiudi');
}
function editInstallment(id) {
  const rec=state.recurring.find(row=>row.id===id && row.installments);
  if (id&&!rec) return;
  const started=rec && (rec.installments.closedOn || state.expenses.some(row=>row.recurringId===id));
  const details=started?empty('Le date e gli importi delle rate registrate restano associati al piano.'):
    input('amount','Importo della rata in euro',rec?String(rec.amount).replace('.',','):'','required inputmode="decimal"')+
    input('count','Numero totale di rate',rec?.installments.count??12,'type="number" min="2" max="600" required')+
    input('paid','Rate gi\u00e0 pagate',rec?.installments.paid??0,'type="number" min="0" max="599" required')+
    input('firstDue','Prossima rata da registrare',rec?.firstDue??today(),'type="date" required')+
    '<details class="expense-details"><summary>Anticipo e ultima rata</summary>'+
    input('advance','Anticipo gi\u00e0 versato in euro',rec?.installments.advance?String(rec.installments.advance).replace('.',','):'','inputmode="decimal"')+
    input('finalAmount','Importo diverso per ultima rata in euro',rec?.installments.finalAmount!=null?String(rec.installments.finalAmount).replace('.',','):'','inputmode="decimal"')+'</details>';
  openForm(rec?'Modifica piano rateale':'Nuovo piano rateale',
    input('desc','Nome acquisto',rec?.desc,'required maxlength="8000"')+details+
    select('category','Categoria',pairs([...new Set([...state.categories,rec?.category].filter(Boolean))]),rec?.category)+
    select('method','Metodo',[['','Non indicato'],...pairs([...new Set([...state.methods,rec?.method].filter(Boolean))])],rec?.method??state.preferredMethod)+
    (rec?button('Elimina piano','delete-rec',id,'danger'):''),
    (draft,values)=>{
      const previous=draft.recurring.find(row=>row.id===id);
      const names={desc:values.desc.trim(),category:values.category,method:values.method};
      if(started){Object.assign(previous,names);return;}
      const amount=expenseCents(values.amount.trim())/100;
      const count=Number(values.count),paid=Number(values.paid);
      const advance=values.advance?.trim()?expenseCents(values.advance.trim())/100:0;
      const finalAmount=values.finalAmount?.trim()?expenseCents(values.finalAmount.trim())/100:null;
      requireData(paid<count,'le rate gi\u00e0 pagate devono essere meno del totale');
      const next={...previous,...names,id:rec?.id??genId(),amount,freq:'monthly',firstDue:values.firstDue,
        createdOn:previous?.createdOn??today(),day:Number(values.firstDue.slice(8)),lastDay:false,
        installments:{count,paid,advance,finalAmount},endDue:'',registration:'automatic'};
      if(previous) draft.recurring[draft.recurring.indexOf(previous)]=next;
      else draft.recurring.push(next);
    },'Salva piano');
}
function calendarEvents(from,to,now=today()) {
  const events=new Map();
  const before=dayOffset(from,-1);
  const recurrences=new Map(state.recurring.map(rec=>[rec.id,rec]));
  const recorded=new Set();
  const add=event=>{
    if(!events.has(event.date))events.set(event.date,[]);
    events.get(event.date).push(event);
  };
  for(const row of state.expenses){
    if(row.type!=='expense'||(!row.recurringId&&!row.settlementPlanId))continue;
    const date=row.occurrenceDate??row.date;
    const id=row.recurringId??row.settlementPlanId;
    if(date<from||date>to)continue;
    if(row.recurringId)recorded.add(recurringPaymentKey(id,date));
    add({date,label:row.desc||row.category,amount:row.amount,status:'Registrata',rec:recurrences.get(id),entry:row.id,installment:row.installmentPayment||Boolean(row.settlementPlanId)});
  }
  for(const rec of state.recurring){
    const cursor=rec.lastApplied&&rec.lastApplied>before?rec.lastApplied:before;
    for(const date of getDueDates({...rec,lastApplied:cursor,paused:false},to,42)){
      if(recorded.has(recurringPaymentKey(rec.id,date)))continue;
      const status=rec.paused?'Sospesa':rec.registration==='confirm'&&date<=now?
        rec.remindOn>now?'Rinviata':'Da confermare':'Prevista';
      add({date,label:rec.desc,amount:recurringAmountForDate(rec,date),status,rec});
    }
  }
  return events;
}
function planningCalendar() {
  const month=calendarDate.slice(0,7);
  const [first,end]=periodBounds(month);
  const weekday=day=>(civil(day).getUTCDay()+6)%7;
  const from=calendarMonthly?dayOffset(first,-weekday(first)):dayOffset(calendarDate,-weekday(calendarDate));
  const to=calendarMonthly?dayOffset(end,6-weekday(end)):dayOffset(from,6);
  const now=today();
  const events=calendarEvents(from,to,now);
  const monthEvents=calendarEvents(first,end,now);
  const days=Math.round((civil(to)-civil(from))/86400000)+1;
  const scheduled=[...monthEvents.values()].flat().filter(event=>event.status!=='Sospesa');
  const commitments=scheduled.reduce((total,event)=>total+Math.round(event.amount*100),0)/100;
  const installments=scheduled.filter(event=>event.installment||event.rec?.installments).reduce((total,event)=>total+Math.round(event.amount*100),0)/100;
  const pending=new Set(pendingRecurringPayments(state.recurring,now).map(({rec,date})=>recurringPaymentKey(rec.id,date)));
  const list=(events.get(calendarDate)??[]).map(event=>{
    const recap='<span class="sub">'+h(event.status)+'</span>';
    return '<div class="row calendar-event"><div class="entry-label"><strong>'+h(privacyActive?(event.rec?.category??'Spesa'):event.label)+'</strong><br>'+recap+'</div>'+
      '<strong>'+fmt(event.amount)+'</strong>'+
      (event.entry?button('Apri','edit-entry',event.entry):event.rec&&pending.has(recurringPaymentKey(event.rec.id,event.date))?button('Conferma','confirm-rec',event.rec.id):'')+'</div>';
  }).join('');
  return card('Calendario scadenze','<div class="row calendar-heading">'+
    button('&#8249;<span class="sr-only">Periodo precedente</span>','calendar-step','-1')+
    '<strong>'+h(monthName(month))+'</strong>'+
    button('&#8250;<span class="sr-only">Periodo successivo</span>','calendar-step','1')+'</div>'+
    '<div class="actions">'+button(calendarMonthly?'Vista settimanale':'Vista mensile','calendar-view')+button('Oggi','calendar-today')+'</div>'+
    '<div class="calendar-grid">'+['Lun','Mar','Mer','Gio','Ven','Sab','Dom'].map(label=>'<span class="sub">'+label+'</span>').join('')+
    Array.from({length:days},(_,index)=>{
      const date=dayOffset(from,index);
      const count=events.get(date)?.length??0;
      const label=date.split('-').reverse().join('/')+(count?' - '+count+' scadenze':'');
      return '<button type="button" class="calendar-day'+(date.startsWith(month)?'':' other-month')+'" data-action="calendar-day" data-id="'+h(date)+
        '" aria-label="'+h(label)+'" aria-pressed="'+(date===calendarDate)+'"'+(date===now?' aria-current="date"':'')+'>'+
        Number(date.slice(8))+(count?'<span class="calendar-dot" aria-hidden="true"></span>':'')+'</button>';
    }).join('')+'</div>'+
    '<h3>'+h(calendarDate.split('-').reverse().join('/'))+'</h3>'+
    (list?'<div class="list">'+list+'</div>':empty('Nessuna scadenza per questo giorno.'))+
    '<div class="calendar-totals"><strong>Impegni di '+h(monthName(month))+' '+fmt(commitments)+'</strong>'+
    empty('Ricorrenti '+fmt(commitments-installments)+' \u00b7 Rate '+fmt(installments))+'</div>');
}
function plans() {
  const pending=pendingRecurringPayments(state.recurring);
  const repeats=state.recurring.filter(r=>!r.installments).map(r=>'<article class="row"><div class="entry-label"><h3>'+h(r.desc)+'</h3><p class="sub">'+
    h((r.registration==='confirm'?'Da confermare - ':'')+FREQ_LABELS[r.freq]+' \u00b7 '+fmt(r.amount)+' \u00b7 '+r.category+(r.paused?' \u00b7 Sospeso':''))+'</p></div><div class="actions">'+
    rowMenu('Azioni per '+r.desc,button('Modifica','edit-rec',r.id)+button(r.paused?'Riprendi':'Sospendi','pause-rec',r.id))+'</div></article>').join('');
  const goals=state.showGoals?state.goals.map(goal=>{
    const remaining=Math.max(0,Math.round(goal.target*100)-Math.round(goal.saved*100));
    const now=today();
    const deadline=goal.targetDate;
    const months=deadline>now?Math.max(1,(Number(deadline.slice(0,4))-Number(now.slice(0,4)))*12+
      Number(deadline.slice(5,7))-Number(now.slice(5,7))+(deadline.slice(8)>now.slice(8)?1:0)):0;
    const estimate=remaining&&months?fmt(Math.ceil(remaining/months)/100)+' al mese per raggiungere il traguardo':'';
    return '<article class="stack"><div class="row"><strong>'+h(goal.name)+'</strong><span>'+
      (remaining?'Mancano '+fmt(remaining/100):'Traguardo raggiunto')+'</span></div>'+
      '<p class="sub">'+fmt(goal.saved)+' accantonati su '+fmt(goal.target)+'</p>'+bar(goal.saved,goal.target)+
      (deadline?'<p class="sub">Obiettivo entro il '+h(deadline.split('-').reverse().join('/'))+'</p>':'')+
      (estimate?empty(estimate):'')+
      '<div class="actions">'+button('Aggiungi risparmio','add-goal-savings',goal.id)+rowMenu('Azioni per '+goal.name,button('Modifica','edit-goal',goal.id))+'</div></article>';
  }).join(''):'';
  const limits = limitsForMonth(periods.month);
  const budgets=Object.entries(limits.categories).filter(([,amount])=>amount>0).map(([name,value])=>'<div class="row">'+categoryInline(name)+'<strong>'+fmt(value)+'</strong></div>').join('');
  return heading('Pianifica')+(state.showCalendar?planningCalendar():'')+(pending.length?card('Da confermare',pendingRecurringCard(pending)):'')+card('Ricorrenti',button('+ Ricorrente','edit-rec','','primary')+
    (repeats?'<div class="list">'+repeats+'</div>':empty('Nessun ricorrente.')))+installmentCard()+
    '<div class="grid">'+card('Budget mensili',monthSelect('period-month',periods.month)+empty(limits.total?'Budget complessivo '+fmt(limits.total):'Budget complessivo non impostato')+
      budgets+button('Imposta un limite','edit-budget'))+
    (state.showGoals?card('Obiettivi di risparmio',button('+ Obiettivo','edit-goal','','primary')+
      (goals?'<div class="list">'+goals+'</div>':empty('Nessun obiettivo.'))):'')+'</div>';
}
function editRecurring(id) {
  const row=state.recurring.find(item=>item.id===id);
  if (id&&!row) return;
  const item=row??{desc:'',amount:'',freq:'monthly',firstDue:today(),endDue:'',createdOn:today(),category:state.recSelectedCat,method:''};
  const anchored=Boolean(item.firstDue);
  const frequencies=Object.entries(anchored?FREQ_LABELS:LEGACY_FREQUENCIES);
  const scheduleFields=anchored
    ? input('firstDue','Prima scadenza',item.firstDue,'type="date" required')+
      '<label class="check" id="last-day-field"><input type="checkbox" name="lastDay" '+(item.lastDay?'checked':'')+'> Poi sempre a fine mese</label>'+
      input('endDue','Ultima data utile (facoltativa)',item.endDue,'type="date"')
    : input('day','Giorno',item.day,'type="number" required min="1"')+'<p class="sub" id="repeat-help"></p>';
  const form=openForm(row?'Modifica ricorrente':'Nuovo ricorrente',
    input('desc','Descrizione',item.desc,'required maxlength="8000"')+
    amountInput('amount','Importo in euro',item.amount)+select('freq','Frequenza',frequencies,item.freq)+
    select('registration','Registrazione',[['automatic','Automatica'],['confirm','Conferma ogni scadenza']],item.registration??'automatic')+scheduleFields+
    select('category','Categoria',pairs([...new Set([...state.categories,item.category].filter(Boolean))]),item.category)+
    select('method','Metodo',[['','Non indicato'],...pairs([...new Set([...state.methods,item.method].filter(Boolean))])],item.method)+
    (row?button('Elimina ricorrente','delete-rec',id,'danger'):''),
    (draft,v)=>{
      const day=anchored?Number(v.firstDue.slice(8)):Number(v.day);
      const lastDay=anchored&&own(MONTH_INTERVALS,v.freq)&&Boolean(v.lastDay);
      const next={...item,...v,day,id:row?.id??genId(),desc:v.desc.trim(),amount:Number(v.amount)};
      if (anchored) next.lastDay=lastDay;
      if (row) {
        if (row.registration!==v.registration) next.remindOn='';
        const datesChanged = row.freq!==v.freq || row.day!==day ||
          (anchored && (row.firstDue!==v.firstDue || row.lastDay!==lastDay));
        if (datesChanged) {
          next.lastApplied=[row.lastApplied,today()].filter(Boolean).sort().at(-1);
          if (!anchored && row.freq!==v.freq) next.createdOn=today();
        }
        draft.recurring[draft.recurring.findIndex(r=>r.id===id)]=next;
      } else draft.recurring.push(next);
      draft.recSelectedCat=v.category;
    });
  if(!form)return;
  const updateDay=()=>{
    const freq=form.elements.freq.value;
    if (anchored) {
      $('last-day-field').hidden=!own(MONTH_INTERVALS,freq);
    } else {
      form.elements.day.max=freq==='weekly'?7:28;
      $('repeat-help').textContent=freq==='weekly'?'1 luned\u00ec - 7 domenica':'Giorno del mese da 1 a 28.';
    }
  };
  form.elements.freq.onchange=updateDay;
  updateDay();
}
function editBudget() {
  const month = periods.month;
  const setLimit = (limits, category, amount) => Object.defineProperty(limits,category,{
    value:amount, enumerable:true, writable:true, configurable:true
  });
  const form=openForm('Limite mensile',
    select('category','Limite per',[['','Tutte le uscite'],...pairs(state.categories)],'')+
    select('scope','Validit\u00e0',[['usual','Valore abituale'],['month','Solo '+monthName(month)]],'usual')+
    amountInput('limit','Importo in euro (0 per disattivare)',state.monthlyBudget,true)+
    '<label class="check" id="remove-override" hidden><input name="inherit" type="checkbox"> Usa il valore abituale per questo mese</label>',
    (draft,values)=>{
      const {category,scope}=values;
      const limit=Number(values.limit);
      if (scope==='month') {
        const overrides=draft.budgetOverrides[month] ?? {};
        if (values.inherit) delete overrides[category];
        else setLimit(overrides,category,limit);
        if (Object.keys(overrides).length) draft.budgetOverrides[month]=overrides;
        else delete draft.budgetOverrides[month];
      } else if (!category) draft.monthlyBudget=limit;
      else if (limit) setLimit(draft.budgets,category,limit);
      else delete draft.budgets[category];
    });
  if(!form)return;
  const sync=()=>{
    const category=form.elements.category.value;
    const usual=category?(own(state.budgets,category)?state.budgets[category]:0):state.monthlyBudget;
    const monthOnly=form.elements.scope.value==='month';
    const overrides=state.budgetOverrides[month];
    const hasOverride=monthOnly && overrides && own(overrides,category);
    form.elements.limit.value=hasOverride?overrides[category]:usual;
    form.elements.inherit.checked=false;
    $('remove-override').hidden=!hasOverride;
  };
  form.elements.scope.onchange=sync;
  form.elements.category.onchange=sync;
}
function editGoal(id) {
  const goal=state.goals.find(g=>g.id===id);
  if(id&&!goal)return;
  openForm(goal?'Modifica obiettivo':'Nuovo obiettivo',input('name','Nome',goal?.name,'required maxlength="500"')+
    amountInput('target','Traguardo in euro',goal?.target)+amountInput('saved','Già accantonato in euro',goal?.saved??0,true)+
    input('targetDate','Data obiettivo (facoltativa)',goal?.targetDate??'','type="date"')+
    (goal?button('Elimina obiettivo','delete-goal',id,'danger'):''),(draft,v)=>{
      const value={id:goal?.id??genId(),name:v.name.trim(),target:Number(v.target),saved:Number(v.saved),targetDate:v.targetDate};
      if(goal) draft.goals[draft.goals.findIndex(g=>g.id===id)]=value;
      else draft.goals.push(value);
    });
}
function addGoalSavings(id) {
  const goal=state.goals.find(item=>item.id===id);
  if(!goal)return;
  openForm('Aggiungi risparmio a '+goal.name,
    input('amount','Importo accantonato in euro','','required inputmode="decimal"'),
    (draft,values)=>{
      const cents=expenseCents(values.amount.trim());
      requireData(cents>0,'importo maggiore di zero');
      const current=draft.goals.find(item=>item.id===id);
      requireData(current,'obiettivo disponibile');
      current.saved=(Math.round(current.saved*100)+cents)/100;
    },'Aggiungi risparmio');
}
function periodBounds(period) {
  const start = period.length===7 ? period+'-01' : period+'-01-01';
  if(period.length===4)return [start,period+'-12-31'];
  const date=civil(start);
  date.setUTCMonth(date.getUTCMonth()+1,0);
  return [start,utcDay(date)];
}
function dayOffset(day, amount) {
  const date=civil(day);
  date.setUTCDate(date.getUTCDate()+amount);
  return utcDay(date);
}
function reportPeriods() {
  const monthly = statsPeriod==='month';
  const custom = statsPeriod==='custom';
  const now=today();
  const period=monthly?periods.month:periods.year;
  const [from,end]=custom?[statsDates.from,statsDates.to]:periodBounds(period);
  if(!validDay(from)||!validDay(end)||from>end)return null;
  const inProgress=from<=now&&now<end;
  const to=inProgress?now:end;
  let previous;
  if(custom){
    const duration=Math.round((civil(to)-civil(from))/86400000)+1;
    previous=[dayOffset(from,-duration),dayOffset(from,-1)];
  }else{
    const previousKey=monthly?changeMonth(period,-1):String(Number(period)-1).padStart(4,'0');
    previous=periodBounds(previousKey);
    if(inProgress){
      const equivalent=previousKey+now.slice(period.length);
      const lastEquivalentDay=periodBounds(equivalent.slice(0,7))[1];
      previous[1]=[equivalent,lastEquivalentDay,previous[1]].sort()[0];
    }
  }
  if(customComparison && statsTab==='compare') previous=[statsDates.compareFrom,statsDates.compareTo];
  return {from,to,previous,inProgress};
}
function dailySpending(rows,from,to) {
  const count=Math.round((civil(to)-civil(from))/86400000)+1;
  const byDay=new Map();
  const weekdays=[0,0,0,0,0,0,0];
  const weekdayCounts=Array.from({length:7},()=>Math.floor(count/7));
  const firstWeekday=(civil(from).getUTCDay()+6)%7;
  for(let offset=0;offset<count%7;offset++)weekdayCounts[(firstWeekday+offset)%7]++;
  for(const row of rows){
    if(row.type!=='expense'||row.date<from||row.date>to)continue;
    const cents=Math.round(row.amount*100);
    const weekday=(civil(row.date).getUTCDay()+6)%7;
    weekdays[weekday]+=cents;
    byDay.set(row.date,(byDay.get(row.date)??0)+cents);
  }
  return {count,byDay,weekdays,weekdayCounts};
}
function timelineDetails(rows,from,to) {
  const {count,byDay,weekdays,weekdayCounts}=dailySpending(rows,from,to);
  const businessCents=weekdays.slice(0,5).reduce((a,b)=>a+b,0);
  const businessDays=weekdayCounts.slice(0,5).reduce((a,b)=>a+b,0);
  const weekendCents=weekdays[5]+weekdays[6];
  const weekendDays=count-businessDays;
  const compare=(label,cents,days)=>'<div class="row"><strong>'+label+'</strong><span>'+fmt(cents/100)+
    (days?' <small>('+fmt(cents/100/days)+' al giorno)</small>':'')+'</span></div>';
  const comparison=card('Feriali e fine settimana',compare('Feriali',businessCents,businessDays)+compare('Sabato e domenica',weekendCents,weekendDays));
  if(!state.showMonthlyTrend)return comparison;
  const chartDays=Math.min(31,count);
  const chartStart=dayOffset(to,1-chartDays);
  const max=Math.max(1,...Array.from({length:chartDays},(_,index)=>byDay.get(dayOffset(chartStart,index))??0));
  const buttons=Array.from({length:chartDays},(_,index)=>{
    const date=dayOffset(chartStart,index);
    const cents=byDay.get(date)??0;
    const level=cents?Math.max(1,Math.ceil(cents/max*4)):0;
    const label=date.split('-').reverse().join('/')+' '+fmt(cents/100);
    return '<button type="button" class="spending-day" data-action="stats-day" data-id="'+h(date)+'" aria-label="'+h(label)+
      '" title="'+h(label)+'" data-level="'+level+'">'+Number(date.slice(8))+'</button>';
  }).join('');
  return card('Dettaglio giornaliero',empty('Tocca un giorno per vedere i movimenti.'+
    (count>31?' Sono mostrati gli ultimi 31 giorni del periodo.':''))+
    '<div class="spending-days">'+['Lun','Mar','Mer','Gio','Ven','Sab','Dom'].map(label=>'<span class="sub">'+label+'</span>').join('')+
    '<span aria-hidden="true"></span>'.repeat((civil(chartStart).getUTCDay()+6)%7)+buttons+'</div>'+
    empty('Intensit\u00e0 dal minimo al massimo, in base alla spesa del giorno.'))+
    comparison;
}
function openStatsDay(date) {
  if(!validDay(date)||privacyActive)return;
  for(const key of Object.keys(filter))filter[key]='';
  filter.from=filter.to=date;
  page='entries';
  refreshData();
  window.scrollTo(0,0);
}
function stats() {
  const monthly = statsPeriod==='month';
  const custom = statsPeriod==='custom';
  const current=today();
  const sections=[['summary','Riepilogo'],['categories','Categorie'],['timeline','Andamento'],['compare','Confronti']];
  const years=[...new Set([current.slice(0,4),periods.year,...state.expenses.map(row=>row.date.slice(0,4))])].sort().reverse();
  const dateField=(key,label)=>input('stats-'+key,label,statsDates[key],'type="date"');
  const controls='<section class="card stack">'+select('stats-period','Periodo',[['month','Mese'],['year','Anno'],['custom','Personalizzato']],statsPeriod)+
    (custom?'<div class="fields">'+dateField('from','Dal')+dateField('to','Al')+'</div>':
      monthly?monthSelect('period-month',periods.month):select('period-year','Anno',pairs(years),periods.year))+
    (statsTab==='compare'?select('stats-comparison','Confronta con',[['previous','Periodo precedente'],['custom','Altro intervallo']],customComparison?'custom':'previous')+
      (customComparison?'<div class="fields">'+dateField('compareFrom','Confronto dal')+dateField('compareTo','Confronto al')+'</div>':''):'')+'</section>'+
    '<div class="stats-tabs" role="group" aria-label="Viste delle statistiche">'+sections.map(([key,label])=>
      '<button type="button" data-action="stats-tab" data-id="'+key+'" aria-pressed="'+(statsTab===key)+'">'+label+'</button>').join('')+'</div>';
  const dates=reportPeriods();
  const headingAndControls=heading('Statistiche')+controls;
  if(!dates)return headingAndControls+card('Intervallo',empty('Scegli una data iniziale e una data finale uguale o successiva.'));
  const {from,to,previous,inProgress}=dates;
  const [otherFrom,otherTo]=previous;
  const validPrevious=validDay(otherFrom)&&validDay(otherTo)&&otherFrom<=otherTo;
  if(statsTab==='compare'&&!validPrevious)return headingAndControls+card('Confronto',empty('Completa le date del periodo di confronto.'));
  const rows=state.expenses.filter(row=>row.date>=from&&row.date<=to);
  const olderRows=validPrevious?state.expenses.filter(row=>row.date>=otherFrom&&row.date<=otherTo):[];
  const expenses=rows.filter(row=>row.type==='expense');
  const all=totals(rows),older=totals(olderRows);
  const ranked=spendingByCategory(expenses);
  const lastMonth=to.slice(0,7);
  const firstMonth=from.slice(0,7);
  const span=(Number(lastMonth.slice(0,4))-Number(firstMonth.slice(0,4)))*12+Number(lastMonth.slice(5,7))-Number(firstMonth.slice(5,7))+1;
  const values=monthly?monthSeries(lastMonth,6).map((value,index)=>index===5?{...value,...all}:value):
    Array.from({length:Math.min(span,12)},(_,index)=>{
      const month=changeMonth(lastMonth,index-Math.min(span,12)+1);
      return {label:monthName(month),...totals(rows.filter(row=>row.date.startsWith(month)))};
    });
  const completedMonths=!custom&&!monthly&&inProgress?Number(current.slice(5,7))-1:0;
  const projected=completedMonths?sum(expenses.filter(row=>row.date.slice(0,7)<current.slice(0,7)))*12/completedMonths:null;
  let content = '';
  if (statsTab==='summary') {
    content = '<section class="hero"><h2>Spese totali</h2><p class="balance">'+fmt(all.expense)+'</p>'+
      (state.showIncome?'<p>Entrate '+fmt(all.income)+' \u00b7 Saldo '+fmt(all.income-all.expense)+'</p>':'')+'</section>'+
      card('Movimenti',empty(expenses.length+' spese \u00b7 Media per spesa '+fmt(expenses.length?all.expense/expenses.length:0))+
        (projected===null?'':empty('Stima di fine anno '+fmt(projected)+' sulla media dei mesi conclusi')))+
      card('Dove hai speso',categoryBreakdown(expenses));
  } else if (statsTab==='categories') {
    content = card('Spese per categoria',ranked.length?ranked.map(([name,amount])=>{
      const sub = new Map();
      for (const row of expenses) {
        if (row.category!==name) continue;
        sub.set(row.subcategory,(sub.get(row.subcategory)??0)+Math.round(row.amount*100));
      }
      return '<details class="category-stat"><summary>'+categoryInline(name)+' <span class="category-stat-amount">'+fmt(amount)+'</span></summary>'+bar(amount,all.expense)+
        [...sub].map(([label,cents])=>'<div class="row"><span>'+h(label||'Senza sottocategoria')+'</span><strong>'+fmt(cents/100)+'</strong></div>').join('')+'</details>';
    }).join(''):empty('Nessuna spesa nel periodo.'));
  } else if (statsTab==='timeline') {
    content = (state.showMonthlyTrend?card(custom&&span>12?'Andamento degli ultimi 12 mesi del periodo':'Andamento mensile',privacyActive?hiddenChart():state.showIncome?chart(values):values.map(row=>'<div><div class="row"><strong>'+h(row.label)+'</strong><span>'+fmt(row.expense)+'</span></div>'+
      bar(row.expense,Math.max(1,...values.map(value=>value.expense)))+'</div>').join('')):'')+
      (privacyActive?(state.showMonthlyTrend?'':card('Feriali e fine settimana',empty('Importi oscurati.'))):timelineDetails(rows,from,to));
  } else {
    const displayRange=(start,end)=>[start,end].map(day=>day.split('-').reverse().join('/')).join(' – ');
    const categories=new Map(spendingByCategory(olderRows));
    const actual=new Map(ranked);
    const names=new Set([...actual.keys(),...categories.keys()]);
    const percent=new Intl.NumberFormat('it-IT',{style:'percent',signDisplay:'exceptZero',maximumFractionDigits:0});
    const lines=[...names].map(name=>{
      const first=actual.get(name)??0;
      const second=categories.get(name)??0;
      const difference=(Math.round(first*100)-Math.round(second*100))/100;
      const change=!privacyActive&&second?percent.format(difference/second):'';
      return '<div class="row"><strong>'+categoryInline(name)+'</strong><span>'+fmt(first)+' / '+fmt(second)+'</span>'+
        '<span class="sub">'+fmt(difference)+(change?' ('+h(change)+')':'')+'</span></div>';
    }).join('');
    content=card('Confronto spese',empty('Periodo: '+displayRange(from,to))+empty('Confronto: '+displayRange(otherFrom,otherTo))+
      (!categories.size?empty('Nessuna spesa registrata nel periodo di confronto.'):empty('Differenza totale '+fmt(all.expense-older.expense)))+lines);

  }
  return headingAndControls+content;
}
function editLists() {
  const form=openForm('Aggiungi voce',select('list','Elenco',[['categories','Categorie uscite'],['incCategories','Categorie entrate'],['methods','Metodi di pagamento']],'categories')+
    input('name','Nome','', 'required maxlength="500"')+appearancePicker(),(draft,v)=>{
      const name=v.name.trim();
      requireData(name&&!draft[v.list].includes(name),'nome mancante o già presente');
      draft[v.list].push(name);
      if(v.list!=='methods') saveCategoryAppearance(draft,name,v);
    });
  bindAppearance(form);
}
function listSettings() {
  return ['categories','incCategories','methods'].map((key,i)=>
    '<details><summary>'+['Categorie uscite','Categorie entrate','Metodi di pagamento'][i]+'</summary><div class="list">'+
    state[key].map(name=>'<div class="row settings-list-row">'+(key==='methods'?'<span>'+h(name)+'</span>':categoryInline(name))+
      rowMenu('Azioni per '+name,button('Modifica','rename-list',JSON.stringify([key,name]))+
        (key==='categories'?button('Sottocategorie','edit-subcategories',name):'')+
        button('Rimuovi','remove-list',JSON.stringify([key,name]),'danger'))+'</div>').join('')+'</div></details>').join('');
}
function renameList(id) {
  const [key,name]=JSON.parse(id);
  const form=openForm('Modifica voce',input('name','Nome',name,'required maxlength="500"')+(key==='methods'?'':appearancePicker(name)),(draft,v)=>{
    const next=v.name.trim();
    requireData(next&&(next===name||!draft[key].includes(next)),'nome già presente');
    draft[key]=draft[key].map(value=>value===name?next:value);
    for(const template of draft.quickTemplates){
      if(key==='methods'&&template.method===name) template.method=next;
      if(key==='categories'&&template.category===name) template.category=next;
    }
    for(const entry of draft.expenses){
      if(key==='methods'&&entry.method===name) entry.method=next;
      if(key===(entry.type==='income'?'incCategories':'categories')&&entry.category===name) entry.category=next;
    }
    for(const rec of draft.recurring){
      if(key==='methods'&&rec.method===name) rec.method=next;
      if(key==='categories'&&rec.category===name) rec.category=next;
    }
    if(key==='methods'&&draft.preferredMethod===name) draft.preferredMethod=next;
    if(key==='categories'&&next!==name&&own(draft.subcategories,name)){
      Object.defineProperty(draft.subcategories,next,{value:draft.subcategories[name],enumerable:true,writable:true,configurable:true});
      delete draft.subcategories[name];
    }
    if(key==='categories'&&next!==name){
      for (const limits of Object.values(draft.budgetOverrides)) {
        if (!own(limits,name)) continue;
        Object.defineProperty(limits,next,{value:limits[name],enumerable:true,writable:true,configurable:true});
        delete limits[name];
      }
    }
    if(key==='categories'&&next!==name&&own(draft.budgets,name)){
      Object.defineProperty(draft.budgets,next,{value:draft.budgets[name],enumerable:true,configurable:true,writable:true});
      delete draft.budgets[name];
    }
    if(key!=='methods'){
      if(next!==name){
        if(own(draft.customEmoji,name))draft.customEmoji[next]=draft.customEmoji[name];
        delete draft.customEmoji[name];
        delete draft.categoryAppearance[name];
      }
      saveCategoryAppearance(draft,next,v);
    }
  });
  bindAppearance(form,name);
}
function removeList(id) {
  const [key,name]=JSON.parse(id);
  const expected=persistedRaw;
  showModal('Rimuovi voce',name+' sarà tolta dall’elenco. I movimenti già registrati conservano l’etichetta.','Rimuovi',async()=>{
    if(await commit(draft=>{
      requireData(draft[key].length>1,'mantieni almeno una voce');
      const used=draft.recurring.some(rec=>key==='methods'?rec.method===name:key==='categories'&&rec.category===name);
      requireData(!used,'voce usata da un ricorrente');
      if(key==='methods'&&draft.preferredMethod===name) draft.preferredMethod='';
      draft[key]=draft[key].filter(value=>value!==name);
    },true,expected))refreshData();
  });
}
function editSubcategories(id) {
  const name = id;
  const previous = own(state.subcategories,name) ? state.subcategories[name] : [];
  openForm('Sottocategorie di '+name,
    '<label>Una voce per riga<textarea name="names" rows="6">'+h(previous.join('\n'))+'</textarea></label>',
    (draft, values) => {
      Object.defineProperty(draft.subcategories,name,{value:values.names.split(/\r?\n/).map(value=>value.trim()).filter(Boolean),enumerable:true,writable:true,configurable:true});
    });
}
function archiveRow(label,description,action,icon) {
  const shapes={download:'<path d="M12 3v12m-5-5 5 5 5-5M4 16v4h16v-4"/>',upload:'<path d="M12 15V3m-5 5 5-5 5 5M4 16v4h16v-4"/>'};
  return '<button type="button" class="archive-row" data-action="'+action+'"><span class="archive-icon" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">'+shapes[icon]+'</svg></span><span class="archive-label"><strong>'+h(label)+'</strong><small>'+h(description)+'</small></span><svg class="archive-chevron" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg></button>';
}
function archiveSettings() {
  return '<div class="archive-rows">'+archiveRow('Scarica archivio','Salva una copia dei tuoi dati','export','download')+
    archiveRow('Importa archivio','Ripristina i dati da un file','import-archive','upload')+
    '</div><input id="import" class="archive-file" type="file" accept=".json,application/json" hidden>';
}
function pickArchiveFile() { if($('modal').open)$('modal').close(); $('import')?.click(); }
function importArchive() {
  let hasRecovery=false;
  try { hasRecovery=Boolean(localStorage.getItem(RECOVERY_KEY)); } catch (_) {}
  if(!hasRecovery){pickArchiveFile();return;}
  showDialog('Importa archivio','<div class="stack">'+
    button('Scegli file JSON','pick-archive','','primary')+
    empty('È disponibile anche una copia locale dei dati precedenti.')+
    button('Ripristina copia di recupero','restore-recovery')+
    button('Scarica copia di recupero','recovery')+
    button('Annulla','close')+'</div>');
}
function restoreRecovery() {
  const raw=localStorage.getItem(RECOVERY_KEY);
  if(!raw){toast('Nessuna copia di recupero disponibile.');return;}
  reviewRestore(raw);
}
function settings() {
  return heading('Impostazioni')+card('Preferenze',
    '<div class="preference-group"><h3 class="settings-caption">Aspetto e preferenze</h3>'+
    preferenceSelect('theme','Aspetto',[['auto','Come il dispositivo'],['light','Chiaro'],['dark','Scuro']],state.theme,'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></svg>')+
    preferenceSelect('showIncome','Modalità',[['false','Solo spese'],['true','Entrate e spese']],String(state.showIncome),'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M21 9h-6a3 3 0 0 0 0 6h6m-5-3h.01"/></svg>')+
    preferenceSelect('preferredMethod','Metodo preferito',[['','Nessuno'],...pairs(state.methods)],state.preferredMethod,'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M3 10h18M7 15h4"/></svg>')+'</div>'+
    '<div class="preference-group"><h3 class="settings-caption">Visualizzazione</h3>'+
    visibilityToggle('showCalendar','Calendario scadenze',state.showCalendar)+
    visibilityToggle('showMonthlyTrend','Andamento mensile e dettaglio giornaliero',state.showMonthlyTrend)+
    visibilityToggle('showForecast','Previsione di fine mese',state.showForecast)+
    visibilityToggle('showGoals','Obiettivi di risparmio',state.showGoals)+'</div>')+
    card('Categorie e metodi',listSettings()+button('+ Categoria o metodo','edit-lists'))+
    card('Spese rapide',state.quickTemplates.length?'<div class="list">'+state.quickTemplates.map(template=>
      '<div class="row"><span>'+h(template.name)+'</span>'+rowMenu('Azioni per '+template.name,button('Rimuovi','delete-template',template.id,'danger'))+'</div>').join('')+'</div>':
      empty('Apri un movimento e scegli Salva come spesa rapida.'))+
    card('Archivio spese',archiveSettings())+
    card('Aggiornamenti',empty('Spese 4.0')+button('Verifica aggiornamenti','check-update'));
}
function refreshData() {
  const toggle = $('privacy-toggle');
  toggle.setAttribute('aria-pressed',String(privacyActive));
  toggle.setAttribute('aria-label',privacyActive?'Mostra importi':'Oscura importi');
  toggle.title=privacyActive?'Mostra importi':'Oscura importi';
  if(archivePresent)welcome=false;
  document.documentElement.dataset.theme=state.theme;
  document.querySelectorAll('nav button').forEach(button=>{
    if(button.dataset.page===page)button.setAttribute('aria-current','page');
    else button.removeAttribute('aria-current');
  });
  const details=[...$('main').querySelectorAll('details:not(.row-menu)')].map(e=>e.open);
  $('main').innerHTML=({home,entries,plans,stats,settings})[page]();
  if(page==='entries')renderResults();
  if(page==='settings'){
    $('main').querySelectorAll('details:not(.row-menu)').forEach((e,i)=>e.open=details[i]??false);
  }
}
function refreshNetwork() {
  const online=navigator.onLine;
  const network=$('network');
  network.dataset.online=String(online);
  const status=online?'Online':'Offline';
  $('network-text').textContent=status;
  network.title=status;
}
function displayWaitingUpdate() {
  const waiting=pwaRegistration?.waiting;
  $('update-banner').hidden=!waiting||postponedWorker===waiting||updateRequested;
}
function applyWaitingUpdate() {
  const waiting=pwaRegistration?.waiting;
  if(!waiting||updateRequested)return;
  if($('modal').open){
    toast('Completa il modulo aperto prima di aggiornare.');
    return;
  }
  updateRequested=true;
  displayWaitingUpdate();
  waiting.postMessage({type:'SPESE_ACTIVATE'});
  setTimeout(()=>{
    if(!updateRequested)return;
    updateRequested=false;
    displayWaitingUpdate();
    toast('Aggiornamento non applicato. Puoi riprovare.');
  },8000);
}
async function checkPwaUpdate() {
  if(!pwaRegistration){
    toast('Verifica aggiornamenti disponibile quando Spese viene aperta in HTTPS o su localhost.',6500);
    return;
  }
  postponedWorker=null;
  try {
    await pwaRegistration.update();
    displayWaitingUpdate();
    if(!pwaRegistration.waiting)toast(pwaRegistration.installing?'Download aggiornamento in corso.':'Spese risulta aggiornata.');
  } catch (_) {
    toast('Verifica non riuscita. Riprova quando sei online.');
  }
}
async function preparePwa() {
  if(!globalThis.isSecureContext||!('serviceWorker' in navigator)||location.protocol==='file:')return;
  try{
    pwaRegistration=await navigator.serviceWorker.register('./sw.js');
    const watch=worker=>{
      worker?.addEventListener('statechange',()=>{
        if(worker.state==='installed')displayWaitingUpdate();
      });
    };
    watch(pwaRegistration.installing);
    pwaRegistration.addEventListener('updatefound',()=>watch(pwaRegistration.installing));
    navigator.serviceWorker.addEventListener('controllerchange',()=>{
      if(updateRequested){
        updateRequested=false;
        location.reload();
      }else displayWaitingUpdate();
    });
    displayWaitingUpdate();
  }catch(_){
    toast('Preparazione offline non riuscita. Riprova quando sei online.',6500);
  }
}
const actions={
  'apply-update':applyWaitingUpdate,
  'dismiss-update':()=>{postponedWorker=pwaRegistration?.waiting;displayWaitingUpdate();},
  'check-update':checkPwaUpdate,
  'start-welcome':async ()=>{
    if(await commit(draft=>draft)){
      welcome=false;
      refreshData();
    }
  },
  'calendar-view':()=>{calendarMonthly=!calendarMonthly;refreshData();},
  'calendar-today':()=>{calendarDate=today();refreshData();},
  'calendar-day':date=>{if(validDay(date)){calendarDate=date;refreshData();}},
  'calendar-step':step=>{
    const next=calendarMonthly?changeMonth(calendarDate.slice(0,7),Number(step))+'-01':dayOffset(calendarDate,7*Number(step));
    if(validDay(next)){calendarDate=next;refreshData();}
  },
  'toggle-privacy':()=>{
    privacyActive=!privacyActive;
    try { globalThis.sessionStorage?.setItem(PRIVACY_KEY,String(privacyActive)); } catch (_) {}
    refreshData();
  },
  'edit-installment':editInstallment,
  'settle-installment':settleInstallment,
  'pause-installment':async id=>{
    if(await commit(draft=>{
      const rec=draft.recurring.find(row=>row.id===id && row.installments);
      requireData(rec,'piano rateale');
      rec.paused=!rec.paused;
    })){
      refreshData();
      await applyRecurringPayments();
    }
  },
  'confirm-rec':confirmRecurring,'postpone-rec':postponeRecurring,
  'open-plans':()=>{page='plans';refreshData();window.scrollTo(0,0);},
  'open-template':id=>{
    const template=state.quickTemplates.find(item=>item.id===id);
    if(template)editEntry('',false,template);
  },
  'save-template':saveQuickTemplate,
  'delete-template':id=>removeItem('quickTemplates',id,'spesa rapida'),
  'stats-day':openStatsDay,
  'stats-tab':tab=>{statsTab=tab;refreshData();},
  'step-month':step=>{const month=changeMonth(periods.month,Number(step));if(validMonth(month)){periods.month=month;refreshData();}},
  close:()=>$('modal').close(), 'edit-entry':editEntry,'duplicate-entry':id=>editEntry(id,true),'delete-entry':id=>removeItem('expenses',id,'movimento'),
  'edit-rec':editRecurring,'delete-rec':id=>removeItem('recurring',id,'ricorrente'),
  'pause-rec':async id=>{
    if(await commit(draft=>{
      const row=draft.recurring.find(r=>r.id===id);
      row.paused=!row.paused;
      if(!row.paused)row.lastApplied=[row.lastApplied,today()].filter(Boolean).sort().at(-1);
    }))refreshData();
  },
  'reset-filters':()=>{Object.keys(filter).forEach(key=>filter[key]='');refreshData();},
  'edit-budget':editBudget,'edit-goal':editGoal,'add-goal-savings':addGoalSavings,'delete-goal':id=>removeItem('goals',id,'obiettivo'),
  'edit-subcategories':editSubcategories,'edit-lists':editLists,'rename-list':renameList,'remove-list':removeList,export:exportJSON,recovery:()=>{if($('modal').open)$('modal').close();downloadRecovery();},
  'import-archive':importArchive,'pick-archive':pickArchiveFile,'restore-recovery':restoreRecovery
};
document.addEventListener('click',async event=>{
  const control=event.target.closest('button');
  for (const menu of document.querySelectorAll('.row-menu[open]')) {
    if (!menu.contains(event.target) || control) {
      menu.open=false;
      if (control && menu.contains(control)) menu.querySelector('summary').focus({preventScroll:true});
    }
  }
  if(!control)return;
  if(control.dataset.page){page=control.dataset.page;refreshData();window.scrollTo(0,0);}
  const action=control.dataset.action;
  if(action&&own(actions,action))try{await actions[action](control.dataset.id);}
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
  if(page==='entries'&&own(filter,field.name)){filter[field.name]=value;renderResults();}
  if(field.name==='period-month'&&validMonth(value)){periods.month=value;refreshData();}
  if(field.name==='stats-period'){statsPeriod=value;refreshData();}
  if(field.name==='stats-comparison'){customComparison=value==='custom';refreshData();}
  if(field.name?.startsWith('stats-')&&own(statsDates,field.name.slice(6))){
    statsDates[field.name.slice(6)]=value;
    refreshData();
  }
  if(field.name==='period-year'){periods.year=value;refreshData();}
  if(['showGoals','showForecast','showCalendar','showMonthlyTrend'].includes(field.name)){
    await commit(draft=>{draft[field.name]=field.checked;});
    refreshData();
  }
  if(field.name==='preferredMethod'){
    await commit(draft=>{draft.preferredMethod=value;});
    refreshData();
  }
  if(field.name==='showIncome'){
    if(await commit(draft=>{draft.showIncome=value==='true';})){filter.type='';refreshData();}
  }
  if(field.name==='theme'){
    await commit(draft=>{draft.theme=value;});
    refreshData();
  }
});
window.addEventListener('storage',event=>{
  if(event.key===STORAGE_KEY||event.key===null){load();refreshData();}
});
window.addEventListener('online',refreshNetwork);
window.addEventListener('offline',refreshNetwork);
document.addEventListener('visibilitychange',()=>{
  if(document.visibilityState==='visible'){applyRecurringPayments();}
});
load();
welcome=shouldShowWelcome();
refreshData();
refreshNetwork();
applyRecurringPayments();
setInterval(()=>{if(document.visibilityState==='visible')applyRecurringPayments();},60000);
preparePwa();


if (window.visualViewport) {
  const updateFormViewport = () => {
    const {height, offsetTop} = window.visualViewport;
    $('modal').style.setProperty('--form-height', height+'px');
    $('modal').style.setProperty('--form-top', offsetTop+'px');
  };
  window.visualViewport.addEventListener('resize', updateFormViewport);
  window.visualViewport.addEventListener('scroll', updateFormViewport);
  updateFormViewport();
}
