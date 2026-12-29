// The "Arrange" view of a song: the sheet laid out line by line, with each chord
// as a chip above the words. Chips can be dragged along the line, tapped to
// rename or remove, and new ones added by tapping the line. Notes, section
// headings and lines of melody are rows of their own.
// The text box stays the one true copy of the song: every change here is
// written back to it, and this view is rebuilt from it when it opens.
import { CHORDS, readSheet, writeSheet, wordStart, checkTab } from './songs.js?v=19';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const LABEL = { heading: 'Section', note: 'Note', tab: 'Melody' };
const HINT = { heading: 'Chorus', note: 'Strum: D DU UDU', tab: 'A2 A3 E0:1 | C0+G2:2' };

export function sheetEditor(root, textarea) {
  let lines = [], sel = -1, chW = 9, pop = null;

  const sync = () => { textarea.value = writeSheet(lines); textarea.dispatchEvent(new Event('input')); };
  const snap = (l, pos) => (l.words.trim() ? wordStart(l.words, Math.max(0, pos)) : Math.max(0, pos));

  function load() { lines = readSheet(textarea.value); sel = -1; draw(); }

  function draw() {
    closePop();
    root.replaceChildren();
    const probe = el('span', 'wrow', '0000000000');
    probe.style.position = 'absolute'; probe.style.visibility = 'hidden';
    root.append(probe);
    chW = probe.getBoundingClientRect().width / 10 || 9;
    probe.remove();
    if (!lines.length) root.append(el('p', 'muted', 'Nothing here yet. Paste or type the words in the Text view, then come back to place the chords.'));
    lines.forEach((l, i) => root.append(row(l, i)));
  }

  function select(i, r) {
    sel = i;
    for (const x of root.children) x.classList.remove('sel');
    r.classList.add('sel');
  }

  function row(l, i) {
    const r = el('div', `srow ${l.type}${i === sel ? ' sel' : ''}`);
    r.addEventListener('pointerdown', () => select(i, r));
    if (l.type === 'blank') return r;
    if (l.type !== 'line') {
      const inp = el('input');
      inp.type = 'text'; inp.value = l.text; inp.spellcheck = false; inp.placeholder = HINT[l.type];
      inp.setAttribute('aria-label', LABEL[l.type]);
      const problem = el('span', 'bad');
      const check = () => { problem.textContent = l.type === 'tab' ? checkTab(l.text) : ''; };
      inp.oninput = () => { l.text = inp.value; check(); sync(); };
      inp.onkeydown = (e) => { if (e.key === 'Enter') e.preventDefault(); };
      check();
      const x = el('button', 'x', '×');
      x.type = 'button'; x.title = 'Remove this line'; x.setAttribute('aria-label', `Remove this ${LABEL[l.type].toLowerCase()}`);
      x.onclick = () => { lines.splice(i, 1); sync(); draw(); };
      r.append(el('span', 'tag', LABEL[l.type]), inp, x, problem);
      return r;
    }
    const chords = el('div', 'crow'), words = el('div', 'wrow', l.words || ' ');
    const cols = Math.max(l.words.length, ...l.chords.map((c) => c.pos + c.name.length), 0) + 14;
    chords.style.width = words.style.minWidth = `${cols * chW}px`;
    l.chords.forEach((c) => chords.append(chip(l, c)));
    const addAt = (e) => {
      if (e.target.closest('.cchip')) return;
      const pos = snap(l, Math.floor((e.clientX - words.getBoundingClientRect().left) / chW));
      openPop(l, { pos, name: '' }, e.clientX, chords.getBoundingClientRect().bottom, true);
    };
    chords.onclick = addAt; words.onclick = addAt;
    r.append(chords, words);
    return r;
  }

  function chip(l, c) {
    const b = el('button', `cchip${CHORDS[c.name] ? '' : ' unknown'}`, c.name);
    b.type = 'button';
    b.title = CHORDS[c.name] ? 'Drag to move, tap to change' : 'The app has no shape for this chord; it will show by name only';
    b.style.left = `${c.pos * chW}px`;
    b.onpointerdown = (e) => {
      b.setPointerCapture(e.pointerId);
      const x0 = e.clientX, p0 = c.pos;
      let moved = false;
      b.onpointermove = (ev) => {
        if (Math.abs(ev.clientX - x0) > 4) moved = true;
        if (moved) { c.pos = Math.max(0, p0 + Math.round((ev.clientX - x0) / chW)); b.style.left = `${c.pos * chW}px`; }
      };
      b.onpointerup = () => {
        b.onpointermove = b.onpointerup = null;
        if (moved) { c.pos = snap(l, c.pos); sync(); draw(); } else { const r = b.getBoundingClientRect(); openPop(l, c, r.left, r.bottom, false); }
      };
    };
    b.onclick = (e) => e.stopPropagation();
    return b;
  }

  function closePop() { if (pop) { pop.remove(); pop = null; } }

  // A small box for typing a chord's name, used for new chords and for changing one.
  function openPop(l, c, x, y, isNew) {
    closePop();
    const box = root.getBoundingClientRect();
    pop = el('div', 'pop');
    pop.style.left = `${Math.max(4, x - box.left + root.scrollLeft - 8)}px`;
    pop.style.top = `${y - box.top + root.scrollTop + 4}px`;
    const inp = el('input');
    inp.type = 'text'; inp.value = c.name; inp.placeholder = 'Chord'; inp.setAttribute('list', 'chordNames');
    inp.setAttribute('aria-label', 'Chord name'); inp.autocapitalize = 'off'; inp.spellcheck = false;
    let done = false;
    const finish = (name) => {
      if (done) return;
      done = true;
      if (name === null) { closePop(); return; }                       // cancelled
      if (!name) { if (!isNew) l.chords.splice(l.chords.indexOf(c), 1); }
      else { c.name = name; if (isNew) l.chords.push(c); }
      if (name || !isNew) sync();
      draw();
    };
    inp.onkeydown = (e) => {
      if (e.key === 'Enter') { e.preventDefault(); finish(inp.value.trim()); }
      if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); finish(null); }
    };
    inp.onblur = () => setTimeout(() => finish(inp.value.trim() || (isNew ? null : c.name)), 120);
    pop.append(inp);
    if (!isNew) {
      const rm = el('button', '', 'Remove');
      rm.type = 'button';
      rm.onpointerdown = (e) => { e.preventDefault(); finish(''); };
      pop.append(rm);
    }
    pop.addEventListener('pointerdown', (e) => e.stopPropagation());
    pop.addEventListener('click', (e) => e.stopPropagation());
    root.append(pop);
    inp.focus(); inp.select();
  }

  // Put a new note, heading or line of melody above the chosen line (or at the end).
  function insert(type) {
    const at = sel >= 0 ? sel : lines.length;
    lines.splice(at, 0, { type, text: '' });
    sel = at;
    sync(); draw();
    const inp = root.children[at] && root.children[at].querySelector('input');
    if (inp) inp.focus();
  }

  return { load, insert };
}
