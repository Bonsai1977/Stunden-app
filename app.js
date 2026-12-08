'use strict';

/* ===================== Speicher ===================== */

const STORAGE_KEY = 'stunden-app-v1';

const DEFAULT_SETTINGS = {
  lohn: 13.9,       // Stundenlohn in €
  grenze: 603,      // Minijob-Grenze pro Monat in € (Stand 2026)
  pause: 0,         // Standard-Pause in Minuten
  name: '',
  arbeitgeber: '',
  letztesBackup: null,
};

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const data = JSON.parse(raw);
      return {
        settings: { ...DEFAULT_SETTINGS, ...(data.settings || {}) },
        shifts: Array.isArray(data.shifts) ? data.shifts : [],
      };
    }
  } catch (err) {
    console.error('Daten konnten nicht geladen werden', err);
  }
  return { settings: { ...DEFAULT_SETTINGS }, shifts: [] };
}

const state = loadState();

function save() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

// Den Browser bitten, die Daten nicht automatisch zu löschen.
if (navigator.storage && navigator.storage.persist) {
  navigator.storage.persist().catch(() => {});
}

/* ===================== Hilfsfunktionen ===================== */

const $ = (sel) => document.querySelector(sel);

const eur = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
const num2 = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
const TAGE = ['So', 'Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa'];

const round2 = (n) => Math.round(n * 100) / 100;
const pad = (n) => String(n).padStart(2, '0');

/** "12,50" oder "12.5" -> 12.5; leer -> 0; ungültig -> NaN */
function parseDe(value) {
  const s = String(value ?? '').trim().replace(/\s|€/g, '');
  if (s === '') return 0;
  // Tausenderpunkte entfernen, wenn zusätzlich ein Komma vorkommt (z. B. 1.234,50)
  const normalized = s.includes(',') ? s.replace(/\./g, '').replace(',', '.') : s;
  return /^-?\d+(\.\d+)?$/.test(normalized) ? Number(normalized) : NaN;
}

const fmtDe = (n) => (n ? num2.format(n) : '');

function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

/** Arbeitszeit in Minuten. Endet die Schicht nach Mitternacht, zählt der Folgetag. */
function workMinutes(shift) {
  let span = toMinutes(shift.ende) - toMinutes(shift.beginn);
  if (span <= 0) span += 24 * 60;
  return span - (Number(shift.pause) || 0);
}

function fmtDuration(minutes) {
  const sign = minutes < 0 ? '-' : '';
  const m = Math.abs(Math.round(minutes));
  return `${sign}${Math.floor(m / 60)}:${pad(m % 60)} h`;
}

const hoursDecimal = (minutes) => round2(minutes / 60);
const shiftLohn = (shift) => round2((workMinutes(shift) / 60) * shift.lohn);

function parseDate(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const fmtDateDe = (iso) => {
  const d = parseDate(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
};

const monthKey = (year, month) => `${year}-${pad(month + 1)}`;

function newId() {
  if (crypto.randomUUID) return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

let toastTimer;
function toast(message) {
  const el = $('#toast');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

/* ===================== Auswertung ===================== */

const now = new Date();
const view = { year: now.getFullYear(), month: now.getMonth() };

function shiftsOfMonth(year, month) {
  const key = monthKey(year, month);
  return state.shifts.filter((s) => s.datum.startsWith(key));
}

function totals(shifts) {
  return shifts.reduce(
    (t, s) => {
      t.minuten += workMinutes(s);
      t.lohn = round2(t.lohn + shiftLohn(s));
      t.trinkgeld = round2(t.trinkgeld + (Number(s.trinkgeld) || 0));
      return t;
    },
    { minuten: 0, lohn: 0, trinkgeld: 0 }
  );
}

/* ===================== Darstellung ===================== */

function render() {
  const { year, month } = view;
  const list = shiftsOfMonth(year, month).sort((a, b) =>
    b.datum.localeCompare(a.datum) || b.beginn.localeCompare(a.beginn)
  );
  const t = totals(list);

  $('#monthLabel').textContent = `${MONATE[month]} ${year}`;
  $('#sumGesamt').textContent = eur.format(t.lohn + t.trinkgeld);
  $('#sumStunden').textContent = fmtDuration(t.minuten);
  $('#sumLohn').textContent = eur.format(t.lohn);
  $('#sumTrinkgeld').textContent = eur.format(t.trinkgeld);

  renderLimit(t.lohn);

  // Liste
  const ul = $('#shiftList');
  ul.innerHTML = '';
  for (const s of list) {
    const d = parseDate(s.datum);
    const minuten = workMinutes(s);
    const meta = [fmtDuration(minuten)];
    if (Number(s.pause)) meta.push(`${s.pause} Min. Pause`);
    if (s.notiz) meta.push(s.notiz);

    const li = document.createElement('li');
    li.innerHTML = `
      <button class="shift" type="button" data-id="${escapeHtml(s.id)}">
        <span class="day"><b>${d.getDate()}</b><small>${TAGE[d.getDay()]}</small></span>
        <span class="shift-main">
          <span class="shift-time">${escapeHtml(s.beginn)} – ${escapeHtml(s.ende)}</span>
          <span class="shift-meta" style="display:block">${escapeHtml(meta.join(' · '))}</span>
        </span>
        <span class="shift-money">
          <b>${eur.format(shiftLohn(s))}</b>
          ${Number(s.trinkgeld) ? `<small>+ ${eur.format(s.trinkgeld)} TG</small>` : ''}
        </span>
      </button>`;
    ul.appendChild(li);
  }
  $('#shiftCount').textContent = list.length ? `(${list.length})` : '';
  $('#emptyState').hidden = list.length > 0;

  // Jahreszeile
  const yearShifts = state.shifts.filter((s) => s.datum.startsWith(`${year}-`));
  const yt = totals(yearShifts);
  const grenze = Number(state.settings.grenze) || 0;
  $('#yearLine').textContent = yearShifts.length
    ? `${year} gesamt: ${fmtDuration(yt.minuten)} · Lohn ${eur.format(yt.lohn)}` +
      (grenze ? ` von ${eur.format(grenze * 12)}` : '') +
      ` · Trinkgeld ${eur.format(yt.trinkgeld)}`
    : '';
}

function renderLimit(lohn) {
  const box = $('#limitBox');
  const grenze = Number(state.settings.grenze) || 0;
  box.hidden = !grenze;
  if (!grenze) return;

  const pct = (lohn / grenze) * 100;
  box.classList.toggle('warn', pct >= 90 && pct <= 100);
  box.classList.toggle('over', pct > 100);
  $('#limitFill').style.width = `${Math.min(pct, 100)}%`;
  $('#limitBar').setAttribute('aria-valuenow', String(Math.round(Math.min(pct, 100))));
  $('#limitText').textContent = `${eur.format(lohn)} / ${eur.format(grenze)}`;

  const rest = round2(grenze - lohn);
  const lohnSatz = Number(state.settings.lohn) || 0;
  let note;
  if (rest > 0) {
    const stunden = lohnSatz ? ` (≈ ${Math.floor(rest / lohnSatz)} Std.)` : '';
    note = `Noch ${eur.format(rest)} bis zur Grenze${stunden}.`;
  } else if (rest === 0) {
    note = 'Grenze genau erreicht.';
  } else {
    note = `Grenze um ${eur.format(-rest)} überschritten.`;
  }
  $('#limitNote').textContent = `${note} Trinkgeld zählt nicht mit.`;
}

/* ===================== Schicht-Dialog ===================== */

const shiftDialog = $('#shiftDialog');
const shiftForm = $('#shiftForm');
let editingId = null;

function lastShift() {
  return [...state.shifts].sort((a, b) => b.datum.localeCompare(a.datum) || b.beginn.localeCompare(a.beginn))[0];
}

function openShiftDialog(shift) {
  editingId = shift ? shift.id : null;
  const f = shiftForm.elements;
  const last = lastShift();

  // Neues Datum: heute, wenn der angezeigte Monat der aktuelle ist, sonst der 1. des Monats
  const t = new Date();
  const isCurrentMonth = view.year === t.getFullYear() && view.month === t.getMonth();
  const defaultDate = isCurrentMonth ? todayIso() : `${monthKey(view.year, view.month)}-01`;

  f.datum.value = shift ? shift.datum : defaultDate;
  f.beginn.value = shift ? shift.beginn : (last ? last.beginn : '17:00');
  f.ende.value = shift ? shift.ende : (last ? last.ende : '23:00');
  f.pause.value = shift ? shift.pause : state.settings.pause;
  f.trinkgeld.value = shift ? fmtDe(shift.trinkgeld) : '';
  f.lohn.value = num2.format(shift ? shift.lohn : state.settings.lohn);
  f.notiz.value = shift ? shift.notiz || '' : '';

  $('#shiftDialogTitle').textContent = shift ? 'Schicht bearbeiten' : 'Schicht eintragen';
  $('#deleteShift').hidden = !shift;
  $('#shiftError').textContent = '';
  for (const el of shiftForm.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');

  updatePreview();
  shiftDialog.showModal();
}

/** Liest das Formular. Gibt { shift } oder { error, field } zurück. */
function readShiftForm() {
  const f = shiftForm.elements;
  const datum = f.datum.value;
  const beginn = f.beginn.value;
  const ende = f.ende.value;
  const pause = f.pause.value === '' ? 0 : Number(f.pause.value);
  const trinkgeld = parseDe(f.trinkgeld.value);
  const lohn = parseDe(f.lohn.value);

  if (!datum) return { error: 'Bitte ein Datum wählen.', field: 'datum' };
  if (!beginn) return { error: 'Bitte den Beginn eintragen.', field: 'beginn' };
  if (!ende) return { error: 'Bitte das Ende eintragen.', field: 'ende' };
  if (!Number.isFinite(pause) || pause < 0) return { error: 'Die Pause muss 0 oder mehr Minuten sein.', field: 'pause' };
  if (!Number.isFinite(trinkgeld) || trinkgeld < 0) return { error: 'Trinkgeld bitte als Betrag eingeben, z. B. 12,50.', field: 'trinkgeld' };
  if (!Number.isFinite(lohn) || lohn <= 0) return { error: 'Bitte einen gültigen Stundenlohn eingeben.', field: 'lohn' };

  const shift = {
    id: editingId || newId(),
    datum, beginn, ende,
    pause: Math.round(pause),
    trinkgeld: round2(trinkgeld),
    lohn: round2(lohn),
    notiz: f.notiz.value.trim(),
  };
  if (workMinutes(shift) <= 0) return { error: 'Die Pause ist länger als die Schicht.', field: 'pause' };
  return { shift };
}

function updatePreview() {
  const { shift } = readShiftForm();
  const el = $('#shiftPreview');
  if (!shift) { el.innerHTML = ''; return; }
  const ueberNacht = toMinutes(shift.ende) <= toMinutes(shift.beginn) ? ' (bis zum Folgetag)' : '';
  el.innerHTML = `<span>${fmtDuration(workMinutes(shift))}${ueberNacht}</span><strong>${eur.format(shiftLohn(shift))}</strong>`;
}

shiftForm.addEventListener('input', () => {
  $('#shiftError').textContent = '';
  for (const el of shiftForm.querySelectorAll('[aria-invalid]')) el.removeAttribute('aria-invalid');
  updatePreview();
});

shiftForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const { shift, error, field } = readShiftForm();
  if (error) {
    $('#shiftError').textContent = error;
    const input = shiftForm.elements[field];
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    return;
  }
  const idx = state.shifts.findIndex((s) => s.id === shift.id);
  if (idx >= 0) state.shifts[idx] = shift;
  else state.shifts.push(shift);
  save();

  // Zum Monat der Schicht springen, damit man sie sieht
  const d = parseDate(shift.datum);
  view.year = d.getFullYear();
  view.month = d.getMonth();

  shiftDialog.close();
  render();
  toast(idx >= 0 ? 'Schicht geändert' : 'Schicht gespeichert');
});

$('#deleteShift').addEventListener('click', () => {
  if (!editingId) return;
  if (!confirm('Diese Schicht wirklich löschen?')) return;
  state.shifts = state.shifts.filter((s) => s.id !== editingId);
  save();
  shiftDialog.close();
  render();
  toast('Schicht gelöscht');
});

$('#shiftList').addEventListener('click', (e) => {
  const btn = e.target.closest('.shift');
  if (!btn) return;
  const shift = state.shifts.find((s) => s.id === btn.dataset.id);
  if (shift) openShiftDialog(shift);
});

$('#addShift').addEventListener('click', () => openShiftDialog(null));

/* ===================== Einstellungen ===================== */

const settingsDialog = $('#settingsDialog');
const settingsForm = $('#settingsForm');

function openSettings() {
  const f = settingsForm.elements;
  const s = state.settings;
  f.lohn.value = num2.format(s.lohn);
  f.pause.value = s.pause;
  f.grenze.value = s.grenze ? num2.format(s.grenze) : '';
  f.name.value = s.name;
  f.arbeitgeber.value = s.arbeitgeber;
  $('#exportMonth').textContent = `· ${MONATE[view.month]} ${view.year}`;
  renderBackupInfo();
  settingsDialog.showModal();
}

function renderBackupInfo() {
  const last = state.settings.letztesBackup;
  $('#backupInfo').textContent = last
    ? `Letztes Backup: ${new Date(last).toLocaleDateString('de-DE')}`
    : 'Noch kein Backup gespeichert.';
}

settingsForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const f = settingsForm.elements;
  const lohn = parseDe(f.lohn.value);
  const grenze = parseDe(f.grenze.value);
  const pause = f.pause.value === '' ? 0 : Number(f.pause.value);

  if (!Number.isFinite(lohn) || lohn <= 0) { toast('Bitte einen gültigen Stundenlohn eingeben.'); f.lohn.focus(); return; }
  if (!Number.isFinite(grenze) || grenze < 0) { toast('Bitte eine gültige Minijob-Grenze eingeben.'); f.grenze.focus(); return; }
  if (!Number.isFinite(pause) || pause < 0) { toast('Die Pause muss 0 oder mehr Minuten sein.'); f.pause.focus(); return; }

  Object.assign(state.settings, {
    lohn: round2(lohn),
    grenze: round2(grenze),
    pause: Math.round(pause),
    name: f.name.value.trim(),
    arbeitgeber: f.arbeitgeber.value.trim(),
  });
  save();
  settingsDialog.close();
  render();
  toast('Einstellungen gespeichert');
});

$('#openSettings').addEventListener('click', openSettings);

/* ===================== Export ===================== */

/** Datei teilen (Handy) oder herunterladen (PC). */
async function deliverFile(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const file = new File([blob], filename, { type: mime });
  const isTouch = matchMedia('(pointer: coarse)').matches;
  if (isTouch && navigator.canShare && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: filename });
      return true;
    } catch (err) {
      if (err.name === 'AbortError') return false;
      // sonst auf Download zurückfallen
    }
  }
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return true;
}

function monthShiftsAscending() {
  return shiftsOfMonth(view.year, view.month).sort((a, b) =>
    a.datum.localeCompare(b.datum) || a.beginn.localeCompare(b.beginn)
  );
}

$('#exportCsv').addEventListener('click', async () => {
  const list = monthShiftsAscending();
  if (!list.length) { toast('Keine Schichten in diesem Monat.'); return; }

  const cell = (v) => {
    const s = String(v ?? '');
    return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Datum', 'Tag', 'Beginn', 'Ende', 'Pause (Min.)', 'Arbeitszeit (Std.)', 'Stundenlohn (€)', 'Lohn (€)', 'Trinkgeld (€)', 'Notiz']];
  for (const s of list) {
    const d = parseDate(s.datum);
    rows.push([
      fmtDateDe(s.datum), TAGE[d.getDay()], s.beginn, s.ende, s.pause,
      num2.format(hoursDecimal(workMinutes(s))), num2.format(s.lohn),
      num2.format(shiftLohn(s)), num2.format(Number(s.trinkgeld) || 0), s.notiz || '',
    ]);
  }
  const t = totals(list);
  rows.push(['Summe', '', '', '', '', num2.format(hoursDecimal(t.minuten)), '', num2.format(t.lohn), num2.format(t.trinkgeld), '']);

  // BOM, damit Excel Umlaute richtig anzeigt
  const csv = '﻿' + rows.map((r) => r.map(cell).join(';')).join('\r\n');
  await deliverFile(`Stunden_${monthKey(view.year, view.month)}.csv`, csv, 'text/csv;charset=utf-8');
});

$('#exportPdf').addEventListener('click', () => {
  const list = monthShiftsAscending();
  if (!list.length) { toast('Keine Schichten in diesem Monat.'); return; }
  const t = totals(list);
  const s = state.settings;

  const rows = list.map((x) => {
    const d = parseDate(x.datum);
    return `<tr>
      <td>${TAGE[d.getDay()]}, ${fmtDateDe(x.datum)}</td>
      <td>${escapeHtml(x.beginn)}</td>
      <td>${escapeHtml(x.ende)}</td>
      <td class="num">${x.pause || 0} Min.</td>
      <td class="num">${fmtDuration(workMinutes(x))}</td>
      <td class="num">${eur.format(shiftLohn(x))}</td>
      <td class="num">${Number(x.trinkgeld) ? eur.format(x.trinkgeld) : '–'}</td>
      <td class="note">${escapeHtml(x.notiz || '')}</td>
    </tr>`;
  }).join('');

  const wer = [s.name, s.arbeitgeber && `Arbeitgeber: ${s.arbeitgeber}`].filter(Boolean).map(escapeHtml).join(' · ');

  $('#printView').innerHTML = `
    <h1>Stundenzettel ${MONATE[view.month]} ${view.year}</h1>
    <p class="meta">${wer}</p>
    <table>
      <thead><tr>
        <th>Datum</th><th>Beginn</th><th>Ende</th><th class="num">Pause</th>
        <th class="num">Arbeitszeit</th><th class="num">Lohn</th><th class="num">Trinkgeld</th><th>Notiz</th>
      </tr></thead>
      <tbody>${rows}</tbody>
      <tfoot><tr>
        <td colspan="4">Summe (${list.length} Schichten)</td>
        <td class="num">${fmtDuration(t.minuten)}</td>
        <td class="num">${eur.format(t.lohn)}</td>
        <td class="num">${eur.format(t.trinkgeld)}</td>
        <td></td>
      </tr></tfoot>
    </table>
    <p class="foot">Arbeitszeit dezimal: ${num2.format(hoursDecimal(t.minuten))} Std. · Erstellt am ${new Date().toLocaleDateString('de-DE')}</p>
    <div class="sign"><div>Datum, Unterschrift Arbeitnehmer/in</div><div>Datum, Unterschrift Arbeitgeber</div></div>`;

  // Der Titel wird beim Speichern als PDF zum Dateinamen
  const oldTitle = document.title;
  document.title = `Stundenzettel_${monthKey(view.year, view.month)}`;
  window.addEventListener('afterprint', () => { document.title = oldTitle; }, { once: true });
  settingsDialog.close();
  setTimeout(() => window.print(), 50);
});

/* ===================== Backup ===================== */

$('#backupSave').addEventListener('click', async () => {
  const data = {
    app: 'stunden-app',
    version: 1,
    exportiert: new Date().toISOString(),
    settings: state.settings,
    shifts: state.shifts,
  };
  const ok = await deliverFile(`Stunden-Backup_${todayIso()}.json`, JSON.stringify(data, null, 2), 'application/json');
  if (ok) {
    state.settings.letztesBackup = new Date().toISOString();
    save();
    renderBackupInfo();
    toast('Backup erstellt');
  }
});

$('#backupLoad').addEventListener('click', () => $('#backupFile').click());

$('#backupFile').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  try {
    const data = JSON.parse(await file.text());
    if (data.app !== 'stunden-app' || !Array.isArray(data.shifts)) throw new Error('Kein Backup dieser App');
    const valid = data.shifts.every((s) => s && s.id && /^\d{4}-\d{2}-\d{2}$/.test(s.datum) && /^\d{2}:\d{2}$/.test(s.beginn) && /^\d{2}:\d{2}$/.test(s.ende));
    if (!valid) throw new Error('Backup enthält ungültige Schichten');

    const datum = data.exportiert ? new Date(data.exportiert).toLocaleDateString('de-DE') : 'unbekannt';
    if (!confirm(`Backup vom ${datum} mit ${data.shifts.length} Schichten laden?\n\nDie aktuellen Daten auf diesem Gerät (${state.shifts.length} Schichten) werden dabei ersetzt.`)) return;

    state.settings = { ...DEFAULT_SETTINGS, ...(data.settings || {}) };
    state.shifts = data.shifts;
    save();
    settingsDialog.close();
    render();
    toast('Backup geladen');
  } catch (err) {
    alert(`Die Datei konnte nicht geladen werden: ${err.message}`);
  }
});

/* ===================== Navigation & Dialoge ===================== */

function shiftMonth(delta) {
  const d = new Date(view.year, view.month + delta, 1);
  view.year = d.getFullYear();
  view.month = d.getMonth();
  render();
}

$('#prevMonth').addEventListener('click', () => shiftMonth(-1));
$('#nextMonth').addEventListener('click', () => shiftMonth(1));
$('#monthLabel').addEventListener('click', () => {
  const t = new Date();
  view.year = t.getFullYear();
  view.month = t.getMonth();
  render();
});

// Wischen nach links/rechts wechselt den Monat
let touchStart = null;
document.querySelector('main').addEventListener('touchstart', (e) => {
  touchStart = { x: e.touches[0].clientX, y: e.touches[0].clientY };
}, { passive: true });
document.querySelector('main').addEventListener('touchend', (e) => {
  if (!touchStart) return;
  const dx = e.changedTouches[0].clientX - touchStart.x;
  const dy = e.changedTouches[0].clientY - touchStart.y;
  touchStart = null;
  if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) shiftMonth(dx < 0 ? 1 : -1);
}, { passive: true });

// Schließen-Knöpfe und Tippen auf den abgedunkelten Hintergrund
for (const dialog of document.querySelectorAll('dialog')) {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || e.target.closest('[data-close]')) dialog.close();
  });
}

/* ===================== Start ===================== */

render();

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Service Worker nicht registriert', err));
}
