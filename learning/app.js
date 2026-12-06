const $ = s => document.querySelector(s);
const num = v => typeof v === 'number';

// ---------- state (declared first so every function can use it) ----------
let lang = 'pl', ch;
let task, accounts, step, booked, chips, selected, solved, mistakes, hinted, fb = null, explainOpen = false;
let ctask, ci = 0, cfb = null, nt, nfb = null;
let round = [], cur = 0;
let drag = null, justDragged = false;

// ---------- language helpers ----------
const t = (pl, en) => lang === 'en' ? en : pl;
const acc = name => lang === 'en' ? (EN_ACC[name] || name) : name;
const sd = s => lang === 'en' ? (s === 'Wn' ? 'Dr' : 'Cr') : s;
// numbers: Polish grouping; English uses a decimal point. String amounts are labels (task 9.23).
const fmt = n => {
  if (!num(n)) return lang === 'en' ? (EN_LABELS[n] || n) : n;
  const s = n.toLocaleString('pl-PL', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 });
  return lang === 'en' ? s.replace(',', '.') : s;
};
const parseNum = s => { const v = String(s).replace(/\s/g, '').replace(',', '.'); return v === '' ? NaN : Number(v); };
const same = (a, b) => num(a) && num(b) ? Math.abs(a - b) < 0.005 : a === b;
const shuffle = arr => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [a[i], a[j]] = [a[j], a[i]]; } return a; };
const rand = (a, b) => a + Math.floor(Math.random() * (b - a + 1));
const pick = arr => arr[Math.random() * arr.length | 0];
const accountsOf = tk => [...new Set([...tk.opening, ...tk.ops.flatMap(o => o.e)].map(e => e[0]))].sort((a, b) => a.localeCompare(b, 'pl'));
const entryText = e => e.map(([a, s, v]) => `${sd(s)} ${acc(a)} ${fmt(v)}`).join('; ');
const tTitle = tk => t(tk.title, EN_TASKS[tk.id].title);
const tIntro = tk => t(tk.intro, EN_TASKS[tk.id].intro) || '';
const opText = (tk, i) => t(tk.ops[i].text, EN_TASKS[tk.id].ops[i][0]);
const opNote = (tk, i) => t(tk.ops[i].note, EN_TASKS[tk.id].ops[i][1]) || '';

const CHAPTERS = {
  1: { title: ['Rozdział 1 · Aktywa pieniężne i kredyty bankowe', 'Chapter 1 · Cash assets and bank loans'], tasks: TASKS, theory: THEORY, theoryEn: EN_THEORY1, quiz: QUIZ, quizEn: EN_QUIZ1 },
  2: { title: ['Rozdział 2 · Rozrachunki i rezerwy na zobowiązania', 'Chapter 2 · Settlements and provisions for liabilities'], tasks: TASKS2, theory: THEORY2, theoryEn: EN_THEORY2, quiz: QUIZ2, quizEn: EN_QUIZ2 },
  9: { title: ['Rozdział 9 · Koszty, przychody i wynik finansowy', 'Chapter 9 · Costs, revenue and financial result'], tasks: TASKS9, theory: THEORY9, theoryEn: EN_THEORY9, quiz: QUIZ9, quizEn: EN_QUIZ9 },
};

// ---------- self-checks ----------
Object.values(CHAPTERS).forEach(c => {
  c.tasks.forEach(tk => {
    tk.ops.forEach(o => { // every operation with numeric amounts must balance (off-balance "single" entries excepted)
      if (o.single || !o.e.every(e => num(e[2]))) return;
      const sum = side => o.e.filter(e => e[1] === side).reduce((s, e) => s + e[2], 0);
      console.assert(same(sum('Wn'), sum('Ma')), `Zadanie ${tk.id} op ${o.n} nie bilansuje się`);
    });
    // every Polish text has an English counterpart
    const en = EN_TASKS[tk.id];
    console.assert(en && en.ops.length === tk.ops.length && !tk.intro === !en.intro, `EN ${tk.id}`);
    en && tk.ops.forEach((o, i) => console.assert(en.ops[i] && !o.note === !en.ops[i][1], `EN ${tk.id} op ${o.n}`));
    accountsOf(tk).forEach(a => console.assert(EN_ACC[a], `EN account: ${a}`));
    tk.ops.forEach(o => o.e.forEach(e => console.assert(num(e[2]) || EN_LABELS[e[2]], `EN label: ${e[2]}`)));
  });
  console.assert(c.theoryEn.length === c.theory.length && c.quizEn.length === c.quiz.length, 'EN theory/quiz length');
  c.quiz.forEach((q, i) => console.assert(c.quizEn[i].o.length === q.o.length, `EN quiz ${i}`));
});
Object.values(CHAPTERS).forEach(c => c.tasks.forEach(tk => {
  console.assert(TASK_IDEA[tk.id], `explain: idea ${tk.id}`);
  accountsOf(tk).forEach(a => console.assert(accInfo(a) && TYPE_LABEL[accInfo(a).type], `explain: account ${a}`));
}));
CALC9.forEach((c, i) => console.assert(EN_CALC[i].items.length === c.items.length && !c.note === !EN_CALC[i].note, `EN calc ${c.id}`));

// ---------- tabs & language ----------
function showTab(id) {
  document.querySelectorAll('section.tab').forEach(s => s.hidden = s.id !== id);
  document.querySelectorAll('nav button').forEach(b => b.setAttribute('aria-current', b.dataset.tab === id));
}
document.querySelectorAll('nav button').forEach(b => b.onclick = () => showTab(b.dataset.tab));

function applyStatic() {
  document.querySelectorAll('[data-en]').forEach(el => {
    if (el.dataset.pl === undefined) el.dataset.pl = el.innerHTML;
    el.innerHTML = lang === 'en' ? el.dataset.en : el.dataset.pl;
  });
}

// redraws every text in the current language; all state (chips, answers, inputs) is kept
$('#lang').onclick = () => {
  lang = lang === 'pl' ? 'en' : 'pl';
  document.documentElement.lang = lang;
  $('#lang').textContent = t('EN', 'PL');
  $('#lang').setAttribute('aria-label', t('Switch to English', 'Przełącz na polski'));
  applyStatic();
  renderChapterTexts();
  render();
  renderCalcTexts();
  renderNarzut();
  renderQuestion();
};

// ---------- chapter ----------
function setChapter(n) {
  ch = CHAPTERS[n];
  $('#chapter').value = n;
  document.querySelectorAll('[data-ch]').forEach(el => el.hidden = el.dataset.ch !== String(n));
  round = [];
  loadTask(0);
  renderChapterTexts();
  renderQuestion();
}
$('#chapter').onchange = e => setChapter(e.target.value);

function renderChapterTexts() {
  $('#title').textContent = document.title = t(...ch.title);
  $('#chapter').setAttribute('aria-label', t('Rozdział', 'Chapter'));
  $('#pool').setAttribute('aria-label', t('Kwoty do zaksięgowania', 'Amounts to post'));
  $('#theory-accounts').innerHTML = t(ch.theory, ch.theoryEn).map(a => `
    <div class="acct">
      <h3>${a.name}<span class="kind">${a.kind} · ${t('saldo', 'balance')}: ${a.saldo}</span></h3>
      <div class="t">
        <div class="side"><span class="lbl">${sd('Wn')}</span><ul class="tdetail">${a.wn.map(x => `<li>${x}</li>`).join('')}</ul></div>
        <div class="side"><span class="lbl">${sd('Ma')}</span><ul class="tdetail">${a.ma.map(x => `<li>${x}</li>`).join('')}</ul></div>
      </div>
    </div>`).join('');
  $('#task').innerHTML = ch.tasks.map((tk, i) => `<option value="${i}">${tk.id} – ${tTitle(tk)}</option>`).join('');
  $('#task').value = ch.tasks.indexOf(task);
  $('#intro').hidden = !task.intro;
  $('#intro p').textContent = tIntro(task);
}

// ---------- booking board ----------
$('#task').onchange = e => loadTask(+e.target.value);

function loadTask(i) {
  task = ch.tasks[i]; accounts = accountsOf(task); step = 0; booked = []; mistakes = 0;
  $('#task').value = i;
  $('#intro').hidden = !task.intro;
  $('#intro p').textContent = tIntro(task);
  loadStep();
}

function loadStep() {
  const op = task.ops[step];
  chips = op ? shuffle(op.e).map((e, id) => ({ id, amt: e[2], target: accounts.indexOf(e[0]) + '|' + e[1], zone: 'pool', state: '' })) : [];
  selected = null; solved = false; hinted = false; fb = null; explainOpen = false;
  render();
}

// ---------- additional explanation (built from what each account means) ----------
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const typ = x => accInfo(x[0]).type;
const FUNC = [KZ, KS, KOZ, KZAK, PP]; // functional-layout cost accounts
// "Dr function account / Cr Cost settlement" mirrors a cost already recorded by nature
const isMirror = (x, e) => e.some(y => y[0] === RK && y[1] === 'Ma') && ((FUNC.includes(x[0]) && x[1] === 'Wn') || (x[0] === RK && x[1] === 'Ma'));

function classify(e) {
  if (e.some(x => typ(x) === 'X')) return t('Zapis pozabilansowy – jednostronny; nie zmienia ani bilansu, ani wyniku. Służy tylko do zapamiętania możliwego zobowiązania.', 'Off-balance entry – single-sided; it changes neither the balance sheet nor the result. It only records a possible liability.');
  if (e.some(x => typ(x) === 'W')) return t('Przeksięgowanie na Wynik finansowy (zamknięcie kont kosztów lub przychodów) albo podział wyniku. Koszty trafiają na Wn wyniku, przychody na Ma; saldo Ma = zysk, saldo Wn = strata.', 'Transfer to the Financial result (closing cost or income accounts) or appropriation of the result. Costs go to the Dr side of the result, income to the Cr side; Cr balance = profit, Dr balance = loss.');
  if (e.every(x => isMirror(x, e))) return t('Przeniesienie kosztów do układu kalkulacyjnego: koszty zapisane już rodzajowo przypisujemy do funkcji (produkcja, zarząd, sprzedaż). To ten sam koszt w drugim układzie – wynik się przez to nie zmienia.', 'Costs moved to the functional layout: costs already recorded by nature are assigned to functions (production, administration, selling). It is the same cost in the second layout – the result does not change.');
  const cost = e.filter(x => typ(x) === 'K' && !isMirror(x, e)), inc = e.filter(x => typ(x) === 'R');
  const costUp = cost.some(x => x[1] === 'Wn'), incUp = inc.some(x => x[1] === 'Ma'), incDn = inc.some(x => x[1] === 'Wn');
  if (costUp || incUp || incDn) {
    const parts = [];
    if (costUp) parts.push(t('powstaje koszt', 'a cost arises'));
    if (cost.some(x => x[1] === 'Ma')) parts.push(t('inny koszt jest korygowany lub przenoszony', 'another cost is corrected or transferred'));
    if (incUp) parts.push(t('powstaje przychód', 'income arises'));
    if (incDn) parts.push(t('przychód jest korygowany lub przenoszony', 'income is corrected or transferred'));
    return t('Operacja wynikowa: ', 'Result-affecting operation: ') + parts.join('; ') + t('. Takie operacje wpływają na wynik finansowy (zysk lub stratę).', '. Such operations affect the financial result (profit or loss).');
  }
  if (cost.length) return t('Koszt jest przenoszony lub korygowany – np. zamienia się w zapas (wyroby, produkcja w toku), wraca przy zwrocie wyrobów albo zamykamy konto kosztów. Nie powstaje nowy koszt.', 'A cost is transferred or corrected – e.g. it turns into inventory (goods, work in progress), comes back when goods are returned, or the cost account is closed. No new cost arises.');
  if (e.every(x => typ(x) === 'A' || typ(x) === 'P')) {
    const has = (tp, side) => e.some(x => typ(x) === tp && x[1] === side);
    const total = e.filter(x => typ(x) === 'A' && x[1] === 'Wn' && num(x[2])).reduce((s, x) => s + x[2], 0);
    const totalDn = e.filter(x => typ(x) === 'A' && x[1] === 'Ma' && num(x[2])).reduce((s, x) => s + x[2], 0);
    const aUp = has('A', 'Wn'), aDn = has('A', 'Ma'), pUp = has('P', 'Ma'), pDn = has('P', 'Wn');
    if (aUp && pUp && !aDn && !pDn) return t(`Operacja aktywno-pasywna zwiększająca: rosną jednocześnie aktywa i pasywa, suma bilansowa rośnie${total ? ' o ' + fmt(total) : ''}. Przykład: dostajemy coś (pieniądze, towar), ale jesteśmy to komuś winni.`, `Asset-liability increasing operation: assets and liabilities both rise, the balance-sheet total grows${total ? ' by ' + fmt(total) : ''}. Example: we get something (money, goods) but owe it to someone.`);
    if (aDn && pDn && !aUp && !pUp) return t(`Operacja aktywno-pasywna zmniejszająca: maleją jednocześnie aktywa i pasywa, suma bilansowa maleje${totalDn ? ' o ' + fmt(totalDn) : ''}. Przykład: spłacamy dług swoimi pieniędzmi.`, `Asset-liability decreasing operation: assets and liabilities both fall, the balance-sheet total shrinks${totalDn ? ' by ' + fmt(totalDn) : ''}. Example: we pay off a debt with our own money.`);
    if (aUp && aDn && !pUp && !pDn) return t('Operacja aktywna: jedno aktywo rośnie, inne maleje o tyle samo – zmienia się tylko „forma” majątku, suma bilansowa bez zmian.', 'Asset-only operation: one asset rises and another falls by the same amount – only the “form” of the assets changes, the balance-sheet total stays the same.');
    if (pUp && pDn && !aUp && !aDn) return t('Operacja pasywna: jedno źródło finansowania rośnie, inne maleje – np. dług zmienia rodzaj; suma bilansowa bez zmian.', 'Liability-only operation: one source of financing rises and another falls – e.g. a debt changes its type; the balance-sheet total stays the same.');
    return t('Operacja złożona: zmieniają się jednocześnie różne aktywa i pasywa; suma zapisów Wn nadal równa się sumie Ma.', 'Combined operation: several assets and liabilities change at once; total Dr still equals total Cr.');
  }
  return t('Operacja rozliczeniowa: kwoty przechodzą przez konta rozrachunkowe lub techniczne (np. Pozostałe rozrachunki, Odchylenia, Rozliczenie kosztów). Nie powstaje ani koszt, ani przychód.', 'Settlement operation: amounts pass through settlement or technical accounts (e.g. Other settlements, Variances, Cost settlement). No cost or income arises.');
}

function explainHtml() {
  const op = task.ops[step], i = step;
  const groups = [];
  op.e.forEach(([a, s, v]) => { const g = groups.find(x => x[0] === a && x[1] === s && num(x[2]) && num(v)); g ? g[2] += v : groups.push([a, s, v]); });
  const items = groups.map(([a, s, v]) => {
    const inf = accInfo(a), rule = TYPE_RULE[inf.type]?.[s];
    return `<li><b>${sd(s)} ${esc(acc(a))} ${esc(fmt(v))}</b> – <i>${t(...TYPE_LABEL[inf.type])}</i>: ${esc(t(...inf.what))}.<br>
      ${t('Strona', 'Side')} ${sd(s)} ${t('oznacza tutaj', 'means here')}: ${esc(t(...inf[s === 'Wn' ? 'wn' : 'ma']))}${rule ? ` <span class="rule">(${t(...rule)})</span>` : ''}.</li>`;
  }).join('');
  const functional = op.e.some(x => FUNC.includes(x[0]) && isMirror(x, op.e)) && !op.e.every(x => isMirror(x, op.e))
    ? `<p>${t('Zapis Wn konto funkcji / Ma Rozliczenie kosztów to <b>ten sam koszt pokazany w drugim układzie</b> (kalkulacyjnym: produkcja, zarząd, sprzedaż). To nie jest nowy koszt – wynik liczony jest tylko raz.', 'The entry Dr function account / Cr Cost settlement is <b>the same cost shown in the second layout</b> (functional: production, administration, selling). It is not a new cost – the result is counted only once.')}</p>` : '';
  const sum = side => op.e.filter(x => x[1] === side && num(x[2])).reduce((s, x) => s + x[2], 0);
  const control = op.single ? ''
    : op.e.every(x => num(x[2]))
      ? `<p><b>${t('Kontrola', 'Check')}:</b> ${sd('Wn')} ${fmt(sum('Wn'))} = ${sd('Ma')} ${fmt(sum('Ma'))} – ${t('podwójny zapis: ta sama kwota po obu stronach.', 'double entry: the same total on both sides.')}</p>`
      : `<p><b>${t('Kontrola', 'Check')}:</b> ${t('podwójny zapis – każdemu zapisowi Wn odpowiadają zapisy Ma na tę samą łączną kwotę.', 'double entry – every Dr entry is matched by Cr entries for the same total.')}</p>`;
  const note = opNote(task, i);
  return `<h3>${t('Zadanie', 'Exercise')} ${esc(task.id)} – ${t('o co chodzi', 'the idea')}</h3><p>${esc(t(...TASK_IDEA[task.id]))}</p>
    <h3>${t('Operacja', 'Operation')} ${esc(op.n)}: ${esc(opText(task, i))}</h3>
    <ul>${items}</ul>${functional}
    <p><b>${t('Typ operacji', 'Type of operation')}:</b> ${esc(classify(op.e))}</p>
    ${control}
    ${note ? `<p><b>${t('Wskazówka', 'Tip')}:</b> ${esc(note)}</p>` : ''}`;
}

$('#explainBtn').onclick = () => { explainOpen = !explainOpen; render(); };

function renderFb() {
  $('#feedback').className = fb ? fb.cls : '';
  $('#feedback').textContent = fb ? fb.fn() : '';
}

function render(focusSel) {
  const op = task.ops[step];
  const done = !op;
  $('#progress').textContent = done ? t(`Ukończone · błędne sprawdzenia: ${mistakes}`, `Completed · wrong checks: ${mistakes}`) : t(`Operacja ${step + 1} / ${task.ops.length}`, `Operation ${step + 1} / ${task.ops.length}`);
  $('#optext').textContent = done ? t(`Zadanie ${task.id} ukończone! Sprawdź salda na kontach.`, `Exercise ${task.id} completed! Check the account balances.`) : `${op.n}. ${opText(task, step)}`;
  ['#check', '#hint', '#solve', '#solveAll'].forEach(s => $(s).hidden = done || solved);
  $('#next').hidden = !(solved || done);
  $('#next').textContent = done ? t('Następne zadanie →', 'Next exercise →') : t('Dalej →', 'Next →');
  $('#pool').hidden = done;
  $('#explainBtn').hidden = done;
  $('#explainBtn').textContent = explainOpen ? t('Ukryj wyjaśnienie', 'Hide explanation') : t('Dodatkowe wyjaśnienie', 'Additional explanation');
  $('#explainBtn').setAttribute('aria-expanded', explainOpen && !done);
  $('#explain').hidden = !explainOpen || done;
  const exKey = `${lang}|${task.id}|${step}`; // rebuild only when the content changes, so dragging keeps the scroll position
  if (explainOpen && !done && $('#explain').dataset.key !== exKey) { $('#explain').innerHTML = explainHtml(); $('#explain').dataset.key = exKey; }
  if (!explainOpen) delete $('#explain').dataset.key;

  const chipHtml = c => `<button class="chip ${c.state} ${selected === c.id ? 'sel' : ''}" data-id="${c.id}" aria-pressed="${selected === c.id}">${fmt(c.amt)}</button>`;
  const chipsIn = z => chips.filter(c => c.zone === z).map(chipHtml).join('');
  $('#pool').innerHTML = chipsIn('pool');

  const involved = op && hinted ? new Set(op.e.map(e => e[0])) : new Set();
  $('#accounts').innerHTML = accounts.map((name, i) => {
    const lines = side => [
      ...task.opening.filter(e => e[0] === name && e[1] === side).map(e => `<span class="line sp">${t('Sp.', 'OB')} ${fmt(e[2])}</span>`),
      ...booked.filter(e => e[0] === name && e[1] === side).map(e => `<span class="line">(${e[3]}) ${fmt(e[2])}</span>`),
    ].join('');
    const total = side => [...task.opening, ...booked].filter(e => e[0] === name && e[1] === side && num(e[2])).reduce((s, e) => s + e[2], 0);
    const wn = total('Wn'), ma = total('Ma'), diff = wn - ma;
    const saldo = same(diff, 0) ? '0' : `${sd(diff > 0 ? 'Wn' : 'Ma')} ${fmt(Math.abs(diff))}`;
    const side = s => `<div class="side zone" data-zone="${i}|${s}" tabindex="0" aria-label="${acc(name)} – ${t('strona', 'side')} ${sd(s)}"><span class="lbl">${sd(s)}</span>${lines(s)}${chipsIn(i + '|' + s)}</div>`;
    const tot = task.noAmounts ? '' : `<div class="tot">${t('Obroty', 'Turnover')}: ${sd('Wn')} ${fmt(wn)} · ${sd('Ma')} ${fmt(ma)}<br>${t('Saldo', 'Balance')}: <b>${saldo}</b></div>`;
    return `<div class="acct ${involved.has(name) ? 'hint' : ''}"><h3>${acc(name)}</h3><div class="t">${side('Wn')}${side('Ma')}</div>${tot}</div>`;
  }).join('');
  renderFb();
  if (focusSel) document.querySelector(focusSel)?.focus();
}

function place(id, zone) {
  if (solved) return;
  const c = chips[id]; c.zone = zone; c.state = ''; selected = null;
  render(`[data-zone="${zone}"]`);
}

function check() {
  const op = task.ops[step], i = step;
  const expected = {};
  op.e.forEach(([a, s, v]) => (expected[accounts.indexOf(a) + '|' + s] ||= []).push(v));
  let ok = true;
  chips.forEach(c => {
    const list = expected[c.zone];
    const k = list ? list.findIndex(v => same(v, c.amt)) : -1;
    if (k >= 0) { list.splice(k, 1); c.state = 'ok'; } else { c.state = 'bad'; ok = false; }
  });
  if (ok) {
    solved = true;
    booked.push(...op.e.map(e => [...e, op.n]));
    chips = [];
    fb = { cls: 'ok', fn: () => t('✔ Dobrze! ', '✔ Correct! ') + opNote(task, i) };
  } else {
    mistakes++;
    const left = chips.filter(c => c.zone === 'pool').length;
    fb = { cls: 'bad', fn: () => left
      ? t(`Zostały nierozłożone kwoty (${left}). Czerwone są w złym miejscu.`, `Some amounts are not placed yet (${left}). The red ones are in the wrong place.`)
      : t('Czerwone kwoty są w złym miejscu – spróbuj jeszcze raz.', 'The red amounts are in the wrong place – try again.') };
  }
  render(ok ? '#next' : null);
}

$('#check').onclick = check;
$('#hint').onclick = () => {
  hinted = true;
  const op = task.ops[step];
  const nWn = op.e.filter(e => e[1] === 'Wn').length, nMa = op.e.length - nWn;
  fb = { cls: '', fn: () => t(`Podświetlone konta biorą udział w operacji. Zapisów po stronie Wn: ${nWn}, po stronie Ma: ${nMa}.`, `The highlighted accounts take part in this operation. Entries on the Dr side: ${nWn}, on the Cr side: ${nMa}.`) };
  render();
};
$('#solve').onclick = () => {
  mistakes++;
  const op = task.ops[step], i = step;
  chips.forEach(c => c.zone = c.target);
  check();
  fb = { cls: 'ok', fn: () => t('Rozwiązanie: ', 'Solution: ') + entryText(op.e) + '. ' + opNote(task, i) };
  renderFb();
};
// books every operation not yet posted, ends the exercise with all balances shown, and lists every entry of it
$('#solveAll').onclick = () => {
  mistakes += task.ops.length - step;
  task.ops.slice(step).forEach(op => booked.push(...op.e.map(e => [...e, op.n])));
  step = task.ops.length; chips = []; selected = null; explainOpen = false;
  fb = { cls: 'ok pre', fn: () => t('Rozwiązanie całego zadania:', 'Solution of the whole exercise:') + '\n'
    + task.ops.map((op, i) => `${op.n}. ${entryText(op.e)}${opNote(task, i) ? ' – ' + opNote(task, i) : ''}`).join('\n') };
  render('#next');
};
$('#next').onclick = () => {
  if (step >= task.ops.length) { loadTask((ch.tasks.indexOf(task) + 1) % ch.tasks.length); return; }
  step++; loadStep();
};

// drag & drop with pointer events (mouse + touch); click-to-place as fallback / keyboard
const zoneAt = e => document.elementFromPoint(e.clientX, e.clientY)?.closest('.zone');
const clearOver = () => document.querySelectorAll('.zone.over').forEach(z => z.classList.remove('over'));

document.addEventListener('pointerdown', e => {
  const c = e.target.closest('.chip[data-id]');
  if (c && !solved && e.button === 0) drag = { c, id: +c.dataset.id, x: e.clientX, y: e.clientY, ghost: null };
});
document.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6) return;
    drag.ghost = drag.c.cloneNode(true);
    drag.ghost.classList.add('ghost');
    document.body.append(drag.ghost);
    drag.c.classList.add('dragging');
  }
  drag.ghost.style.left = e.clientX + 'px';
  drag.ghost.style.top = e.clientY + 'px';
  clearOver(); zoneAt(e)?.classList.add('over');
  if (e.clientY < 50) scrollBy(0, -12); else if (e.clientY > innerHeight - 50) scrollBy(0, 12);
});
function endDrag(e) {
  if (!drag) return;
  const d = drag; drag = null; clearOver();
  if (!d.ghost) return; // plain click – handled by click listener
  d.ghost.remove();
  justDragged = true; setTimeout(() => justDragged = false);
  const z = e.type === 'pointerup' && zoneAt(e);
  z ? place(d.id, z.dataset.zone) : render();
}
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);

document.addEventListener('click', e => {
  if (justDragged || solved || $('#board').hidden) return;
  const c = e.target.closest('.chip[data-id]');
  if (c) { const id = +c.dataset.id; selected = selected === id ? null : id; render(`.chip[data-id="${id}"]`); return; }
  const z = e.target.closest('.zone');
  if (z && selected !== null) place(selected, z.dataset.zone);
});
document.addEventListener('keydown', e => {
  if ((e.key === 'Enter' || e.key === ' ') && e.target.classList?.contains('zone')) { e.preventDefault(); e.target.click(); }
});

// ---------- result calculator (RZiS) ----------
const CATS = {
  P: ['Przychody ze sprzedaży', 'Sales revenue'], KWSP: ['Koszt wytworzenia sprzedanych produktów', 'Cost of products sold'],
  WST: ['Wartość sprzedanych towarów i materiałów', 'Value of goods and materials sold'], KS: ['Koszty sprzedaży', 'Selling costs'],
  KOZ: ['Koszty ogólnego zarządu', 'General administrative costs'], KR: ['Koszty rodzajowe (wariant porównawczy)', 'Costs by nature (comparative variant)'],
  PPO: ['Pozostałe przychody operacyjne', 'Other operating income'], PKO: ['Pozostałe koszty operacyjne', 'Other operating expenses'],
  PF: ['Przychody finansowe', 'Finance income'], KF: ['Koszty finansowe', 'Finance costs'],
};
const CFIELDS = [
  ['sales', 'Wynik ze sprzedaży', 'Result on sales'],
  ['zm', 'Zmiana stanu produktów (+ zwiększenie / − zmniejszenie)', 'Change in inventory of products (+ increase / − decrease)'],
  ['oper', 'Wynik z działalności operacyjnej', 'Operating result'],
  ['brutto', 'Wynik finansowy brutto', 'Gross financial result'],
  ['tax', 'Podatek dochodowy (19%)', 'Income tax (19%)'],
  ['netto', 'Wynik finansowy netto', 'Net financial result'],
];

function calcResult(items) {
  const s = c => items.filter(i => i[2] === c).reduce((a, i) => a + i[1], 0);
  const sales = s('P') - s('KWSP') - s('WST') - s('KS') - s('KOZ');
  const zm = s('KR') - (s('KWSP') + s('KS') + s('KOZ'));
  const oper = sales + s('PPO') - s('PKO');
  const brutto = oper + s('PF') - s('KF');
  const tax = brutto > 0 ? Math.round(brutto * 19) / 100 : 0;
  return { s, sales, zm, oper, brutto, tax, netto: brutto - tax };
}
// self-check against the book's answers (9.26 and 9.31)
{ const r = calcResult(CALC9[0].items); console.assert(r.brutto === 187000 && r.tax === 35530 && r.zm === -22000, '9.26 calc'); }
{ const r = calcResult(CALC9[3].items); console.assert(r.brutto === -1754 && r.zm === 7116, '9.31 calc'); }

const fieldsHtml = (list, prefix) => list.map(([id]) => `<label class="field"><span id="${prefix}-${id}-l"></span><input id="${prefix}-${id}" inputmode="decimal" autocomplete="off"></label>`).join('');
const renderLabels = (list, prefix) => list.forEach(([id, pl, en]) => $(`#${prefix}-${id}-l`).textContent = t(pl, en));
$('#cfields').innerHTML = fieldsHtml(CFIELDS, 'c');
$('#ctask').innerHTML = CALC9.map((c, i) => `<option value="${i}">${c.id}</option>`).join('');
$('#ctask').onchange = e => loadCalc(+e.target.value);

function loadCalc(i) {
  ci = i; ctask = CALC9[i]; cfb = null;
  $('#ctask').value = i;
  const opts = `<option value=""></option>` + Object.keys(CATS).map(k => `<option value="${k}"></option>`).join('');
  $('#citems').innerHTML = `<tr><th></th><th></th><th></th></tr>` +
    ctask.items.map((it, j) => `<tr><td></td><td></td><td><select data-j="${j}">${opts}</select></td></tr>`).join('');
  document.querySelectorAll('#cfields input').forEach(inp => { inp.value = ''; inp.className = ''; });
  renderCalcTexts();
}

function renderCalcTexts() {
  const unit = t(ctask.unit, ctask.unit === 'zł' ? 'PLN' : 'thousand PLN');
  $('#chelp').textContent = t(`1) Przypisz każdą pozycję do kategorii. 2) Policz wynik. Kwoty w ${unit}; podatek 19% (przy stracie 0).`, `1) Assign each item to a category. 2) Calculate the result. Amounts in ${unit}; tax 19% (0 for a loss).`);
  $('#cnote').textContent = t(ctask.note, EN_CALC[ci].note) || '';
  const rows = $('#citems').rows;
  [t('Pozycja', 'Item'), t('Kwota', 'Amount'), t('Kategoria', 'Category')].forEach((h, k) => rows[0].cells[k].textContent = h);
  ctask.items.forEach((it, j) => {
    const name = t(it[0], EN_CALC[ci].items[j]), r = rows[j + 1];
    r.cells[0].textContent = name;
    r.cells[1].textContent = fmt(it[1]);
    const sel = r.cells[2].firstChild;
    sel.setAttribute('aria-label', `${t('Kategoria', 'Category')}: ${name}`);
    [...sel.options].forEach(o => o.textContent = o.value ? t(...CATS[o.value]) : t('— wybierz —', '— choose —'));
  });
  renderLabels(CFIELDS, 'c');
  $('#cfeedback').textContent = cfb ? cfb() : '';
}

function checkFields(prefix, expected) {
  let ok = 0;
  Object.entries(expected).forEach(([id, v]) => {
    const inp = $(`#${prefix}-${id}`);
    const good = Math.abs(parseNum(inp.value) - v) < 0.01;
    inp.className = good ? 'ok' : 'bad';
    ok += good;
  });
  return ok;
}

$('#ccheck').onclick = () => {
  let catOk = 0;
  document.querySelectorAll('#citems select').forEach(sel => {
    const good = sel.value === ctask.items[sel.dataset.j][2];
    sel.closest('tr').className = good ? 'ok' : 'bad';
    catOk += good;
  });
  const r = calcResult(ctask.items);
  const ok = checkFields('c', { sales: r.sales, zm: r.zm, oper: r.oper, brutto: r.brutto, tax: r.tax, netto: r.netto });
  const n = ctask.items.length, m = CFIELDS.length;
  cfb = () => t(`Kategorie: ${catOk} / ${n} · Wyniki: ${ok} / ${m}`, `Categories: ${catOk} / ${n} · Results: ${ok} / ${m}`);
  renderCalcTexts();
};
$('#csolve').onclick = () => {
  document.querySelectorAll('#citems select').forEach(sel => { sel.value = ctask.items[sel.dataset.j][2]; sel.closest('tr').className = 'ok'; });
  const r = calcResult(ctask.items), s = r.s;
  CFIELDS.forEach(([id]) => { $(`#c-${id}`).value = fmt(r[id]); $(`#c-${id}`).className = 'ok'; });
  cfb = () =>
`${t('Kalkulacyjny', 'Functional')}: ${fmt(s('P'))} − ${fmt(s('KWSP'))} − ${fmt(s('WST'))} − ${fmt(s('KS'))} − ${fmt(s('KOZ'))} = ${fmt(r.sales)}
${t('Porównawczy', 'Comparative')}: ${t('zmiana stanu', 'change in inventory')} = ${fmt(s('KR'))} − (${fmt(s('KWSP'))} + ${fmt(s('KS'))} + ${fmt(s('KOZ'))}) = ${fmt(r.zm)}; ${fmt(s('P'))} ${r.zm < 0 ? '−' : '+'} ${fmt(Math.abs(r.zm))} − ${fmt(s('KR'))} − ${fmt(s('WST'))} = ${fmt(r.sales)}
${t('Operacyjny', 'Operating')}: ${fmt(r.sales)} + ${fmt(s('PPO'))} − ${fmt(s('PKO'))} = ${fmt(r.oper)}
${t('Brutto', 'Gross')}: ${fmt(r.oper)} + ${fmt(s('PF'))} − ${fmt(s('KF'))} = ${fmt(r.brutto)}
${t('Podatek 19%', 'Income tax 19%')}: ${fmt(r.tax)} · ${t('Netto', 'Net')}: ${fmt(r.netto)}`;
  renderCalcTexts();
};

// ---------- variance markup trainer (random problems) ----------
const NFIELDS = [
  ['o2', 'Odchylenia przyjętych wyrobów (+ Dt / − Ct)', 'Variances on goods received (+ Dr / − Cr)'],
  ['wo', 'Wskaźnik Wo (%)', 'Markup rate Wo (%)'],
  ['nz', 'Narzut na sprzedane Nz (+ / −)', 'Markup on goods sold Nz (+ / −)'],
  ['kwsp', 'Rzeczywisty KWSP (plan + Nz)', 'Actual cost of products sold (plan + Nz)'],
];
$('#nfields').innerHTML = fieldsHtml(NFIELDS, 'n');

function newNarzut() {
  const unit = pick([5, 10, 15, 20, 25, 40]);
  const sp = 100 * rand(10, 60);                 // opening finished goods at planned cost
  const qty = 100 * rand(2, 20), plan = qty * unit;
  const wo = pick([-5, -4, -3, -2, -1, 1, 2, 3, 4, 5, 8, 10]);
  const total = (sp + plan) * wo / 100;          // integer: sp + plan is a multiple of 100
  const o1 = Math.round(total * pick([0.2, 0.25, 0.4, 0.5, -0.5]));
  const o2 = total - o1, actual = plan + o2;
  const soldQty = 10 * rand(1, Math.floor((sp + plan) / unit / 10));
  const soldPlan = soldQty * unit, nz = Math.round(soldPlan * wo) / 100;
  nt = { unit, sp, qty, plan, wo, o1, o2, actual, soldQty, soldPlan, nz };
  nfb = null;
  document.querySelectorAll('#nfields input').forEach(inp => { inp.value = ''; inp.className = ''; });
  renderNarzut();
}
function renderNarzut() {
  const { unit, sp, qty, o1, actual, soldQty } = nt;
  $('#nq').textContent = t(
    `Wyroby gotowe Sp. (wg kosztu planowanego): ${fmt(sp)} zł · Odchylenia Sp.: ${fmt(Math.abs(o1))} zł (${o1 >= 0 ? 'Dt' : 'Ct'}). Przyjęto ${qty} szt. po planowanym koszcie ${unit} zł; rzeczywisty koszt przyjętych: ${fmt(actual)} zł. Sprzedano ${soldQty} szt.`,
    `Finished goods, opening balance (at planned cost): PLN ${fmt(sp)} · Opening variances: PLN ${fmt(Math.abs(o1))} (${o1 >= 0 ? 'Dr' : 'Cr'}). Received ${qty} units at a planned cost of PLN ${unit}; actual cost of the goods received: PLN ${fmt(actual)}. Sold ${soldQty} units.`);
  renderLabels(NFIELDS, 'n');
  $('#nfeedback').textContent = nfb ? nfb() : '';
}
const nExpected = () => ({ o2: nt.o2, wo: nt.wo, nz: nt.nz, kwsp: nt.soldPlan + nt.nz });
$('#nnew').onclick = newNarzut;
$('#ncheck').onclick = () => {
  const k = checkFields('n', nExpected());
  nfb = () => t(`Poprawne: ${k} / ${NFIELDS.length}`, `Correct: ${k} / ${NFIELDS.length}`);
  renderNarzut();
};
$('#nsolve').onclick = () => {
  const ex = nExpected(), n = nt;
  NFIELDS.forEach(([id]) => { $(`#n-${id}`).value = fmt(ex[id]); $(`#n-${id}`).className = 'ok'; });
  nfb = () =>
`${t('Odchylenia przyjętych', 'Variances on goods received')} = ${fmt(n.actual)} − ${fmt(n.plan)} = ${fmt(n.o2)} (${n.o2 >= 0 ? t('niekorzystne, Wn', 'unfavourable, Dr') : t('korzystne, Ma', 'favourable, Cr')})
Wo = (${fmt(n.o1)} + ${fmt(n.o2)}) / (${fmt(n.sp)} + ${fmt(n.plan)}) × 100 = ${fmt(n.wo)}%
Nz = ${fmt(n.soldPlan)} × ${fmt(n.wo)} / 100 = ${fmt(n.nz)} → ${n.nz >= 0 ? t('Wn KWSP / Ma Odchylenia', 'Dr Cost of products sold / Cr Variances') : t('Wn Odchylenia / Ma KWSP', 'Dr Variances / Cr Cost of products sold')}
${t('KWSP', 'Cost of products sold')} = ${fmt(n.soldPlan)} ${n.nz >= 0 ? '+' : '−'} ${fmt(Math.abs(n.nz))} = ${fmt(ex.kwsp)}`;
  renderNarzut();
};

// ---------- quiz ----------
// a round item is either { th: index into ch.quiz } or a generated question { tk, i, side, opts }
function opItems() {
  const out = [];
  ch.tasks.forEach(tk => {
    const accs = accountsOf(tk);
    tk.ops.forEach((o, i) => ['Wn', 'Ma'].forEach(side => {
      const right = [...new Set(o.e.filter(e => e[1] === side).map(e => e[0]))];
      const wrong = accs.filter(a => !right.includes(a));
      if (!right.length || wrong.length < 3) return;
      out.push({ tk, i, side, opts: [pick(right), ...shuffle(wrong).slice(0, 3)] });
    }));
  });
  return out;
}
function qView(it) {
  if (it.th !== undefined) { const q = t(ch.quiz[it.th], ch.quizEn[it.th]); return { q: q.q, o: q.o, a: ch.quiz[it.th].a, why: q.why }; }
  const o = it.tk.ops[it.i], head = t(`Zad. ${it.tk.id}, op. ${o.n}: `, `Ex. ${it.tk.id}, op. ${o.n}: `);
  return {
    q: head + opText(it.tk, it.i) + '.\n' + t(`Które konto zapisujemy po stronie ${it.side}?`, `Which account is posted on the ${sd(it.side)} side?`),
    o: it.opts.map(acc), a: 0, why: entryText(o.e),
  };
}

$('#qstart').onclick = () => {
  const mode = $('#qmode').value;
  const th = ch.quiz.map((_, i) => ({ th: i })), ops = opItems();
  const pool = mode === 'theory' ? th : mode === 'ops' ? ops : [...shuffle(th).slice(0, 5), ...shuffle(ops).slice(0, 5)];
  round = shuffle(pool).slice(0, 10).map(it => ({ ...it, order: null, choice: null }));
  cur = 0;
  renderQuestion('.opts button');
};

function renderQuestion(focusSel) {
  const box = $('#qbox');
  if (!round.length) { box.innerHTML = ''; $('#qscore').textContent = ''; return; }
  const answered = round.filter(it => it.choice !== null);
  const score = answered.filter(it => it.choice === qView(it).a).length;
  $('#qscore').textContent = `${t('Wynik', 'Score')}: ${score} / ${answered.length}`;
  if (cur >= round.length) {
    box.innerHTML = `<h2>${t('Koniec rundy', 'End of round')}: ${score} / ${round.length}</h2><p>${t('Kliknij „Nowa runda”, żeby zagrać jeszcze raz.', 'Click “New round” to play again.')}</p>`;
    return;
  }
  const it = round[cur], v = qView(it), done = it.choice !== null;
  it.order ||= shuffle(v.o.map((_, i) => i));
  box.innerHTML = `<p class="help">${t('Pytanie', 'Question')} ${cur + 1} / ${round.length}</p><h2 class="pre"></h2>
    <div class="opts">${it.order.map(i => `<button data-i="${i}" ${done ? 'disabled' : ''} class="${done && i === v.a ? 'ok' : ''} ${done && i === it.choice && i !== v.a ? 'bad' : ''}"></button>`).join('')}</div>
    <p class="why" role="status"></p>${done ? `<button class="primary" id="qnext">${cur + 1 < round.length ? t('Następne →', 'Next →') : t('Wynik', 'Result')}</button>` : ''}`;
  box.querySelector('h2').textContent = v.q;
  box.querySelectorAll('.opts button').forEach(b => {
    b.textContent = v.o[+b.dataset.i];
    b.onclick = () => { it.choice = +b.dataset.i; renderQuestion('#qnext'); };
  });
  if (done) {
    box.querySelector('.why').textContent = (it.choice === v.a ? t('✔ Dobrze. ', '✔ Correct. ') : t('✘ Źle. ', '✘ Wrong. ')) + v.why;
    $('#qnext').onclick = () => { cur++; renderQuestion('.opts button'); };
  }
  if (focusSel) box.querySelector(focusSel)?.focus();
}

// ---------- start ----------
setChapter(1);
loadCalc(0);
newNarzut();
showTab('board');
