'use strict';
const COLORS = [['Red','적','#ff4d4d'],['Blue','청','#3b8bff'],['Yellow','황','#ffc93c'],['Green','녹','#35c46a'],['Black','흑','#4a4f60'],['Purple','자','#a35cff'],['White','백','#e8e8ee']];
const CC = Object.fromEntries(COLORS.map(c => [c[0], c[2]]));
const CK = Object.fromEntries(COLORS.map(c => [c[0], c[1]]));
const KC = Object.fromEntries(COLORS.map(c => [c[1], c[2]]));
const TYPES = [['digimon','디지몬'],['tamer','테이머'],['option','옵션'],['egg','디지타마']];
const PAGE = 120;
const EFF_LABELS = ['진화원 효과','진화시·소멸시','진화시','등장시','어택 종료시','어택시','소멸시','시큐리티','메인','내 턴 시작시','자신의 메인 페이즈 시작시','자신의 턴 종료시','내 턴','상대 턴','양 턴'];

let CARDS = [], BYID = {}, DECKS = [], ARCHS = [], USE = {};
const F = {q:'', color:new Set(), type:new Set(), level:new Set(), pack:'', cost:'', sort:'id', used:false, img:true, shown:PAGE};
const DF = {q:'', arch:new Set(), color:new Set(), rank:'', list:false};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, '');

async function load() {
  try {
    const [c, d] = await Promise.all([fetch('data/cards.json').then(r => r.json()), fetch('data/decks.json').then(r => r.json())]);
    CARDS = c; DECKS = d.decks; ARCHS = d.archetypes;
  } catch (e) {
    $('#card-count').textContent = '데이터를 불러오지 못했어요. 파일을 직접 열었다면 로컬 서버(python -m http.server)로 열어 주세요.';
    return;
  }
  for (const c of CARDS) {
    BYID[c.id] = c;
    c._s = norm([c.id, c.name.ko, c.name.ja, c.name.en, c.effect.join(' '), c.form, c.pack].join(' '));
  }
  // 마스터 랭크 덱 채용 수
  for (const d of DECKS) if (d.list && d.rank === '마스터') for (const x of d.list) USE[x.id] = (USE[x.id] || 0) + 1;
  DECKS.forEach((d, i) => { d._i = i; d._s = norm([d.name, d.author, d.archetype, d.color, ...(d.list || []).map(x => BYID[x.id]?.name.ko || x.id)].join(' ')); });
  buildFilters(); route(); window.addEventListener('hashchange', route);
}

function chip(label, val, on, color) {
  return `<button type="button" class="chip${on ? ' on' : ''}" data-v="${esc(val)}" aria-pressed="${on}">${color ? `<span class="dot" style="background:${color}"></span>` : ''}${esc(label)}</button>`;
}
function chipRow(el, label, items, set, onChange) {
  const draw = () => { el.innerHTML = `<span class="lb">${label}</span>` + items.map(([v, l, c]) => chip(l, v, set.has(String(v)), c)).join(''); };
  el.addEventListener('click', e => {
    const b = e.target.closest('.chip'); if (!b) return;
    const v = b.dataset.v; set.has(v) ? set.delete(v) : set.add(v); draw(); onChange();
  });
  draw(); return draw;
}

const redraw = [];
function buildFilters() {
  const cardChanged = () => { F.shown = PAGE; renderCards(); };
  redraw.push(chipRow($('#f-color'), '색', COLORS.map(c => [c[0], c[1], c[2]]), F.color, cardChanged));
  redraw.push(chipRow($('#f-type'), '종류', TYPES, F.type, cardChanged));
  const lvls = [...new Set(CARDS.map(c => c.level).filter(Boolean))].sort((a, b) => a - b);
  redraw.push(chipRow($('#f-level'), '레벨', lvls.map(l => [l, 'Lv.' + l]), F.level, cardChanged));
  const packs = [...new Set(CARDS.map(c => c.pack).filter(Boolean))].sort();
  $('#f-pack').insertAdjacentHTML('beforeend', packs.map(p => `<option>${esc(p)}</option>`).join(''));
  const costs = [...new Set(CARDS.map(c => c.playCost).filter(v => v != null))].sort((a, b) => a - b);
  $('#f-cost').insertAdjacentHTML('beforeend', costs.map(p => `<option value="${p}">${p}</option>`).join(''));
  let t;
  $('#q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { F.q = norm(e.target.value); cardChanged(); }, 120); });
  $('#f-pack').addEventListener('change', e => { F.pack = e.target.value; cardChanged(); });
  $('#f-cost').addEventListener('change', e => { F.cost = e.target.value; cardChanged(); });
  $('#f-sort').addEventListener('change', e => { F.sort = e.target.value; cardChanged(); });
  $('#f-used').addEventListener('change', e => { F.used = e.target.checked; cardChanged(); });
  $('#f-img').addEventListener('change', e => { F.img = e.target.checked; renderCards(); });
  $('#reset').addEventListener('click', () => {
    Object.assign(F, {q:'', pack:'', cost:'', sort:'id', used:false, shown:PAGE});
    F.color.clear(); F.type.clear(); F.level.clear();
    $('#q').value = ''; $('#f-pack').value = ''; $('#f-cost').value = ''; $('#f-sort').value = 'id'; $('#f-used').checked = false;
    redraw.forEach(f => f()); renderCards();
  });
  $('#card-grid').addEventListener('click', e => {
    if (e.target.closest('.more')) { F.shown += PAGE; renderCards(); return; }
    const c = e.target.closest('[data-id]'); if (c) showCard(c.dataset.id);
  });
  $('#card-grid').addEventListener('keydown', e => { if (e.key === 'Enter') { const c = e.target.closest('[data-id]'); if (c) showCard(c.dataset.id); } });

  // 덱
  const deckChanged = () => renderDecks();
  chipRow($('#d-arch'), '계열', ARCHS.map(a => [a.name, a.name]), DF.arch, deckChanged);
  chipRow($('#d-color'), '색', COLORS.slice(0, 6).map(c => [c[1], c[1], c[2]]), DF.color, deckChanged);
  const ranks = [...new Set(DECKS.map(d => d.rank).filter(Boolean))];
  $('#d-rank').insertAdjacentHTML('beforeend', ranks.map(r => `<option>${esc(r)}</option>`).join(''));
  let t2;
  $('#dq').addEventListener('input', e => { clearTimeout(t2); t2 = setTimeout(() => { DF.q = norm(e.target.value); deckChanged(); }, 120); });
  $('#d-rank').addEventListener('change', e => { DF.rank = e.target.value; deckChanged(); });
  $('#d-list').addEventListener('change', e => { DF.list = e.target.checked; deckChanged(); });
  $('#deck-list').addEventListener('click', e => { const c = e.target.closest('[data-id]'); if (c) { e.preventDefault(); showCard(c.dataset.id); } });

  $('#mdl').addEventListener('click', e => {
    if (e.target.id === 'mdl' || e.target.closest('.mdl-x')) closeCard();
    const a = e.target.closest('[data-deck]'); if (a) { e.preventDefault(); closeCard(); openDeck(+a.dataset.deck); }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeCard(); });
}

function route() {
  const tab = (location.hash.replace('#', '') || 'cards').split('/')[0];
  const t = ['cards', 'decks', 'about'].includes(tab) ? tab : 'cards';
  document.querySelectorAll('.tab').forEach(s => s.hidden = s.id !== 'tab-' + t);
  document.querySelectorAll('.nav a').forEach(a => a.classList.toggle('on', a.dataset.tab === t));
  if (t === 'cards') renderCards();
  if (t === 'decks') renderDecks();
}

function cardFace(c, n) {
  const col = CC[c.color] || '#3a4254';
  const sub = c.type === 'digimon' ? `Lv.${c.level ?? '?'}` : (c.typeKo || '');
  return `<div class="cd"><div class="ph" style="--c:${col}"><span>${esc(sub)}</span><b>${esc(c.name.ko || c.id)}</b><span class="id">${esc(c.id)}</span></div>` +
    `<img loading="lazy" alt="${esc(c.name.ko)}" src="${esc(c.links.image)}" onerror="this.remove()">${n ? `<span class="x">×${n}</span>` : ''}</div>`;
}

function filterCards() {
  let r = CARDS.filter(c =>
    (!F.q || c._s.includes(F.q)) &&
    (!F.color.size || F.color.has(c.color)) &&
    (!F.type.size || F.type.has(c.type)) &&
    (!F.level.size || F.level.has(String(c.level))) &&
    (!F.pack || c.pack === F.pack) &&
    (F.cost === '' || String(c.playCost) === F.cost) &&
    (!F.used || USE[c.id]));
  const by = {
    id: (a, b) => a.id.localeCompare(b.id, 'en', {numeric: true}),
    use: (a, b) => (USE[b.id] || 0) - (USE[a.id] || 0),
    cost: (a, b) => (a.playCost ?? 99) - (b.playCost ?? 99),
    lv: (a, b) => (a.level ?? 99) - (b.level ?? 99),
    name: (a, b) => (a.name.ko || '').localeCompare(b.name.ko || '', 'ko'),
  }[F.sort];
  return r.sort((a, b) => by(a, b) || a.id.localeCompare(b.id, 'en', {numeric: true}));
}

function renderCards() {
  if (!CARDS.length) return;
  const r = filterCards();
  $('#card-count').textContent = `전체 ${CARDS.length}장 중 ${r.length}장`;
  const g = $('#card-grid');
  g.classList.toggle('noimg', !F.img);
  g.innerHTML = r.slice(0, F.shown).map(c => {
    const meta = [c.colorKo ? c.colorKo + '색' : '', c.typeKo, c.type === 'digimon' && c.level ? 'Lv.' + c.level : '', c.playCost != null ? c.playCost + '코' : ''].filter(Boolean).join(' · ');
    return `<div class="card" data-id="${esc(c.id)}" tabindex="0" role="button">${cardFace(c)}` +
      `<div class="nm">${esc(c.name.ko || c.id)}</div><div class="meta"><span>${esc(meta)}</span><span>${esc(c.id)}</span></div>` +
      (USE[c.id] ? `<div class="use">마스터 덱 ${USE[c.id]}개 채용</div>` : '') + '</div>';
  }).join('') + (r.length > F.shown ? `<button type="button" class="more" style="grid-column:1/-1">더 보기 (${r.length - F.shown}장 남음)</button>` : '');
  $('#card-empty').hidden = r.length > 0;
}

function effLine(t) {
  const m = /^([^:：]{1,24})[:：]\s*/.exec(t);
  if (m && EFF_LABELS.some(l => m[1].startsWith(l))) return `<p><span class="lb2">${esc(m[1])}</span>${esc(t.slice(m[0].length))}</p>`;
  return `<p>${esc(t)}</p>`;
}

function showCard(id) {
  const c = BYID[id] || {id, name: {ko: id}, effect: [], links: {image: '', cardnexus: 'https://cardnexus.app/digimon/cards/' + id}};
  const rows = [];
  if (c.color) rows.push(['색', `<span class="dot" style="background:${CC[c.color]}"></span> ${esc(CK[c.color])}색`]);
  if (c.typeKo) rows.push(['종류', esc(c.typeKo + (c.form ? ' · ' + c.form : ''))]);
  if (c.level) rows.push(['레벨', 'Lv.' + c.level]);
  if (c.playCost != null) rows.push([c.type === 'option' ? '사용 코스트' : '등장 코스트', c.playCost]);
  if (c.evoCost != null) rows.push(['진화 코스트', c.evoCost]);
  if (c.dp != null) rows.push(['DP', c.dp]);
  if (c.rarity) rows.push(['레어도', esc(c.rarity)]);
  if (c.pack) rows.push(['수록', esc(c.pack)]);
  if (c.name.ja) rows.push(['일본어명', esc(c.name.ja)]);
  if (c.name.en) rows.push(['영어명', esc(c.name.en)]);
  const decks = DECKS.filter(d => d.list && d.list.some(x => x.id === id));
  const eff = c.effect.length ? c.effect.map(effLine).join('') + '<p class="src">일본어 원문(Game8)을 한국어로 옮긴 번역이에요. 공식 한국어 표기와 다를 수 있어요.</p>' : '<p class="src">이 카드의 효과는 아직 수집하지 못했어요.</p>';
  const links = [c.links.game8 && `<a href="${esc(c.links.game8)}" target="_blank" rel="noopener">Game8 원문 ↗</a>`, `<a href="${esc(c.links.cardnexus)}" target="_blank" rel="noopener">Card Nexus ↗</a>`].filter(Boolean).join(' · ');
  $('#mdl').innerHTML = `<div class="mdl-in"><button class="mdl-x" type="button" aria-label="닫기">×</button>` +
    `<div>${cardFace(c)}</div><div><h2>${esc(c.name.ko || id)}</h2><div class="sub2">${esc(id)}</div>` +
    `<table>${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>` +
    `<div class="eff"><h3>카드 효과</h3>${eff}</div>` +
    `<h3>이 카드를 쓴 덱 (${decks.length})</h3>` +
    (decks.length ? `<div class="chips">${decks.slice(0, 40).map(d => `<a href="#decks" data-deck="${d._i}">${esc(d.name)} · ${esc(d.author || '')} ×${d.list.find(x => x.id === id).count}</a>`).join('')}${decks.length > 40 ? `<span class="src">외 ${decks.length - 40}개</span>` : ''}</div>` : '<p class="src">수집한 덱 리스트 중에는 없어요.</p>') +
    `<p class="src" style="margin-top:12px">${links}</p></div></div>`;
  $('#mdl').classList.add('on');
}
function closeCard() { $('#mdl').classList.remove('on'); }

function colorDots(c) {
  return [...(c || '')].map(ch => KC[ch] ? `<span class="dot" style="background:${KC[ch]}" title="${ch}"></span>` : '').join('');
}

function renderDecks() {
  if (!DECKS.length) return;
  const r = DECKS.filter(d =>
    (!DF.q || d._s.includes(DF.q)) &&
    (!DF.arch.size || DF.arch.has(d.archetype)) &&
    (!DF.color.size || [...DF.color].every(ch => (d.color || '').includes(ch))) &&
    (!DF.rank || d.rank === DF.rank) &&
    (!DF.list || d.list)
  ).sort((a, b) => (b.date || '').localeCompare(a.date || ''));
  $('#deck-count').textContent = `전체 ${DECKS.length}개 중 ${r.length}개 · 최신 게시일 순`;
  $('#deck-list').innerHTML = r.map(d => {
    const total = d.list ? d.list.reduce((s, x) => s + x.count, 0) : 0;
    return `<details class="deck" id="deck-${d._i}"><summary>${colorDots(d.color)}<span class="dn">${esc(d.name)}</span>` +
      `<span class="tag">${esc(d.archetype || '')}</span>${d.rank ? `<span class="tag${d.rank === '마스터' ? ' m' : ''}">${esc(d.rank)}</span>` : ''}` +
      `<span class="src">${esc(d.author || '')}</span><span class="right">${esc(d.date || '날짜 미확인')}${d.list ? ` · ${total}장` : ' · 리스트 없음'}</span></summary>` +
      `<div class="body">${d.note ? `<p class="src">${esc(d.note)}</p>` : ''}` +
      (d.list ? `<div class="grid">${d.list.map(x => { const c = BYID[x.id] || {id: x.id, name: {ko: x.id}, links: {image: 'https://cardnexus.app/digimon-cards/small/' + x.id + '.webp?v=en'}}; return `<div data-id="${esc(x.id)}" title="${esc(c.name.ko)}">${cardFace(c, x.count)}</div>`; }).join('')}</div>` : '<p class="src">공개된 덱 리스트를 확인하지 못했어요.</p>') +
      (d.source ? `<p class="src" style="margin-top:10px"><a href="${esc(d.source)}" target="_blank" rel="noopener">원문 보기 ↗</a></p>` : '') + '</div></details>';
  }).join('') || '<p class="empty">조건에 맞는 덱이 없어요.</p>';
}

function openDeck(i) {
  Object.assign(DF, {q: '', rank: '', list: false}); DF.arch.clear(); DF.color.clear();
  $('#dq').value = ''; $('#d-rank').value = ''; $('#d-list').checked = false;
  document.querySelectorAll('#d-arch .chip, #d-color .chip').forEach(b => { b.classList.remove('on'); b.setAttribute('aria-pressed', 'false'); });
  if (location.hash !== '#decks') location.hash = '#decks'; else renderDecks();
  setTimeout(() => { const el = document.getElementById('deck-' + i); if (el) { el.open = true; el.scrollIntoView({block: 'start'}); } }, 30);
}

load();
