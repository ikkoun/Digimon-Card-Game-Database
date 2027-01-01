'use strict';
/* 알리시온 카드 DB: data/*.json 을 읽어 그리는 정적 페이지 */
const COLORS = [
  ['Red', '적', '빨강', '#e5484d'], ['Blue', '청', '파랑', '#2f7bf5'], ['Yellow', '황', '노랑', '#f2b705'],
  ['Green', '녹', '초록', '#22a559'], ['Black', '흑', '검정', '#2b2f3a'], ['Purple', '자', '보라', '#8b5cf6'], ['White', '백', '하양', '#cfd5e1'],
];
const BY_EN = Object.fromEntries(COLORS.map(c => [c[0], c]));
const BY_KO = Object.fromEntries(COLORS.map(c => [c[1], c]));
const TYPES = [['tamer', '테이머'], ['option', '옵션'], ['egg', '디지타마']];
const TIER_INFO = {S: ['환경 최상위', 'var(--S)'], A: ['상위권', 'var(--A)'], B: ['중위권', 'var(--B)'], C: ['그 외', 'var(--C)']};
const EFF_LABELS = ['진화원 효과', '진화시·소멸시', '진화시', '등장시', '어택 종료시', '어택시', '소멸시', '시큐리티', '메인', '내 턴 시작시', '자신의 턴 개시시', '자신의 메인 페이즈 시작시', '자신의 턴 종료시', '자신의 턴', '내 턴', '상대 턴', '상대의 턴', '양 턴', '서로의 턴', '효과'];
const PAGE = 120, DPAGE = 60;

let CARDS = [], BYID = {}, DECKS = [], TIERS = null, HIST = [], USE = {}, ALL = {};
const S = {
  tierColor: '',
  dq: '', dperiod: 0, dcolor: new Set(), darch: new Set(), dlist: false, ddia: false, dshown: DPAGE,
  q: '', quick: '', level: new Set(), pack: '', cost: '', sort: 'id', used: false, shown: PAGE,
};

const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const norm = s => String(s ?? '').toLowerCase().replace(/\s+/g, '');
const dot = hex => `<span class="dot" style="background:${hex}"></span>`;
const koDots = c => `<span class="dots">${[...(c || '')].map(ch => BY_KO[ch] ? dot(BY_KO[ch][3]) : '').join('')}</span>`;
const colorWord = c => (c && c !== '확인 안 됨' && c !== '다색' && c !== '5색') ? [...c].map(ch => BY_KO[ch]?.[2] || ch).join('·') : (c || '');
const groupColor = c => BY_KO[[...(c || '')][0]]?.[3] || '#9aa3b2';
const fmtDate = d => d ? d.slice(5).replace('-', '.') : '날짜 미확인';
const tbadge = t => `<span class="tbadge" style="--tc:${TIER_INFO[t][1]}">${t}</span>`;

async function load() {
  try {
    const get = u => fetch(u).then(r => { if (!r.ok) throw new Error(u); return r.json(); });
    const [c, d, t, h] = await Promise.all([get('data/cards.json'), get('data/decks.json'), get('data/tiers.json'), get('data/tier-history.json').catch(() => [])]);
    CARDS = c; DECKS = d.decks; TIERS = t; HIST = h;
    const past = await Promise.all((t.pastSeasons || []).map(s => get(`data/tiers-s${s}.json`)));
    for (const x of [t, ...past]) ALL[x.season || 1] = x;
  } catch (e) {
    $('#tiers').innerHTML = '<p class="empty">데이터를 불러오지 못했어요. 파일을 직접 열었다면 로컬 서버(python -m http.server)로 열어 주세요.</p>';
    return;
  }
  for (const c of CARDS) { BYID[c.id] = c; c._s = norm([c.id, c.name.ko, c.name.ja, c.name.en, c.effect.join(' '), c.form, c.pack].join(' ')); }
  DECKS.forEach((d, i) => {
    d._i = i;
    d._s = norm([d.name, d.author, d.archetype, colorWord(d.color), d.color, ...(d.list || []).map(x => BYID[x.id]?.name.ko || x.id)].join(' '));
    if (d.list && d.rank === '마스터') for (const x of d.list) USE[x.id] = (USE[x.id] || 0) + 1;
  });
  for (const x of Object.values(ALL)) x.groups.forEach((g, i) => { g._i = i; });
  heroStats(); buildTier(); buildDecks(); buildArch(); buildCards(); buildAbout(); bindGlobal();
  route(); window.addEventListener('hashchange', route);
}

/* ---------- common ---------- */
function cardFace(id, opt = {}) {
  const c = BYID[id] || {id, name: {ko: id}, links: {image: `https://cardnexus.app/digimon-cards/small/${id}.webp?v=en`}};
  const col = BY_EN[c.color]?.[3] || '#9aa3b2';
  const sub = c.type === 'digimon' ? `Lv.${c.level ?? '?'}` : (c.typeKo || '');
  return `<div class="cd" data-card="${esc(id)}"><div class="ph" style="--c:${col}"><span>${esc(sub)}</span><b>${esc(c.name.ko || id)}</b><span class="id">${esc(id)}</span></div>` +
    `<img loading="lazy" alt="${esc(c.name.ko || id)}" src="${esc(c.links.image)}" onerror="this.remove()">` +
    (opt.n ? `<span class="x">×${opt.n}</span>` : '') + (opt.pc ? `<span class="pc">${opt.pc}</span>` : '') + '</div>';
}
function chipRow(el, items, isOn, onClick) {
  const draw = () => { el.innerHTML = items().map(it => `<button type="button" class="chip${isOn(it.v) ? ' on' : ''}" data-v="${esc(it.v)}" aria-pressed="${isOn(it.v)}">${it.html}</button>`).join(''); };
  el.addEventListener('click', e => { const b = e.target.closest('.chip[data-v]'); if (!b) return; onClick(b.dataset.v); draw(); });
  draw(); return draw;
}
function heroStats() {
  const s = TIERS.groups.filter(g => g.tier === 'S').length;
  $('#hero-stats').innerHTML = [
    `기준일 <b>${esc(TIERS.asOf || '-')}</b>`, `마스터 덱 <b>${TIERS.masterDecks}</b>개`,
    `S티어 <b>${s}</b>`, `카드 <b>${CARDS.length}</b>장`,
  ].map(x => `<span>${x}</span>`).join('');
}
function basisHtml() {
  const t = TIERS.thresholds;
  return `<p>공개된 <b>마스터 달성 보고</b>를 계열과 색으로 묶고, 보고 수로 티어를 매겨요. 다이아 덱은 참고용이라 세지 않아요.</p>
  <ul class="ul"><li><b>S</b> 환경 최상위: ${t.S}건 이상</li><li><b>A</b> 상위권: ${t.A}~${t.S - 1}건</li><li><b>B</b> 중위권: ${t.B}~${t.A - 1}건</li>
  <li><b>C</b> 그 외: ${t.B - 1}건 이하, 색을 확인하지 못했거나 덱 구성을 알 수 없는 보고</li></ul>
  <p class="small">보고가 많은 덱은 많이 쓰이는 덱이라는 뜻이지 승률이 높다는 뜻은 아니에요. 덱 리스트가 공개된 보고만 채용률 통계에 들어가요.</p>`;
}

/* ---------- tier ---------- */
const seasonOf = x => x.season || 1;
const isPast = s => s !== Math.max(...Object.keys(ALL).map(Number));
/* 시즌을 바꾸면 티어표·최신 덱·계열 가이드·머리말을 그 시즌으로 다시 그려요 */
function setSeason(s) {
  TIERS = ALL[s]; S._latest = TIERS.asOf; S.tierColor = ''; S.dshown = DPAGE;
  heroStats(); tierHead(); S._drawTierColors(); renderTier(); renderHist(); renderArch(); renderDecks();
  document.querySelectorAll('.season-chips .chip').forEach(b => { const on = +b.dataset.season === s; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
}
function buildSeasons() {
  const ss = Object.keys(ALL).map(Number).sort((a, b) => b - a);
  if (ss.length < 2) return;
  document.querySelectorAll('.season-chips').forEach(el => {
    el.innerHTML = ss.map(s => `<button type="button" class="chip${s === seasonOf(TIERS) ? ' on' : ''}" data-season="${s}" aria-pressed="${s === seasonOf(TIERS)}">시즌${s}${isPast(s) ? ' (종료)' : ''}</button>`).join('');
    el.addEventListener('click', e => { const b = e.target.closest('[data-season]'); if (b) setSeason(+b.dataset.season); });
  });
}
const tierCounts = () => { const n = {}; for (const g of TIERS.groups) for (const ch of new Set(g.color)) if (BY_KO[ch]) n[ch] = (n[ch] || 0) + 1; return n; };
function tierHead() {
  $('#tier-asof').textContent = `시즌${seasonOf(TIERS)} · ${TIERS.asOf || ''} 게시분까지 · 마스터 달성 ${TIERS.masterDecks}건`;
}
function buildTier() {
  buildSeasons();
  tierHead();
  $('#tier-basis').innerHTML = basisHtml();
  S._drawTierColors = chipRow($('#tier-colors'), () => [{v: '', html: `전체 <span class="n">${TIERS.groups.length}</span>`},
    ...COLORS.slice(0, 6).filter(c => tierCounts()[c[1]]).map(c => ({v: c[1], html: `${dot(c[3])}${c[2]} <span class="n">${tierCounts()[c[1]]}</span>`}))],
  v => S.tierColor === v, v => { S.tierColor = v; renderTier(); });
  $('#tiers').addEventListener('click', e => { const t = e.target.closest('[data-g]'); if (t) openGroup(+t.dataset.g); });
  $('#hist').addEventListener('click', e => { const a = e.target.closest('[data-g]'); if (a) { e.preventDefault(); openGroup(+a.dataset.g); } });
  renderTier(); renderHist();
}
const hist = () => HIST.filter(h => seasonOf(h) === seasonOf(TIERS));
function groupDesc(g) {
  if (g.note) return g.note.replace(/^Game8 티어표 기준:\s*/, '');
  if (g.guide?.deck) return g.guide.deck;
  return TIERS.archetypes[g.archetypeId]?.desc || '';
}
function tileHtml(g) {
  const last = hist().at(-1);
  const change = last && !last.start ? last.changes.find(c => c.key === g.key) : null;
  const badge = !change ? '' : !change.from ? 'NEW' : 'SABC'.indexOf(change.to) < 'SABC'.indexOf(change.from) ? '▲ 상승' : '▼ 하락';
  const img = g.keyCard && BYID[g.keyCard] ? `<img loading="lazy" alt="" src="${esc(BYID[g.keyCard].links.image)}" onerror="this.remove()">` : '';
  const tags = [`<span class="tag">${esc(g.archetype)}</span>`,
    g.listCount >= 3 ? `<span class="tag g">리스트 ${g.listCount}개</span>` : g.listCount ? `<span class="tag o">리스트 ${g.listCount}개</span>` : '<span class="tag o">리스트 없음</span>',
    g.guide ? '<span class="tag b">운영법</span>' : ''].join('');
  const sub = g.archetypeId === 6 ? '덱 이름·색을 확인하지 못한 보고' : [colorWord(g.color), g.aliases.slice(0, 2).join(' · ')].filter(Boolean).join(' · ');
  return `<button type="button" class="tile" data-g="${g._i}" style="--gc:${groupColor(g.color)}">
    <div class="tile-img">${img}${badge ? `<span class="newb">${badge}</span>` : ''}<span class="cnt">${g.count}건</span></div>
    <div class="tile-b"><div class="tile-t">${koDots(g.color)}${esc(g.name)}</div><div class="tile-s">${esc(sub)}</div>
    <div class="tile-d">${esc(groupDesc(g))}</div><div class="tags">${tags}</div></div></button>`;
}
function renderTier() {
  const gs = TIERS.groups.filter(g => !S.tierColor || g.color.includes(S.tierColor));
  $('#tiers').innerHTML = ['S', 'A', 'B', 'C'].map(t => {
    const list = gs.filter(g => g.tier === t);
    if (!list.length) return '';
    return `<div class="tier-row"><div class="tier-lab" style="--tc:${TIER_INFO[t][1]}"><b>${t}</b><span>${TIER_INFO[t][0]}</span></div><div class="tiles">${list.map(tileHtml).join('')}</div></div>`;
  }).join('') || '<p class="empty">이 색이 들어간 덱이 없어요.</p>';
}
function renderHist() {
  if (!hist().length) { $('#hist').innerHTML = '<p class="small">아직 기록이 없어요.</p>'; return; }
  const byKey = Object.fromEntries(TIERS.groups.map(g => [g.key, g]));
  $('#hist').innerHTML = hist().reverse().map(day => {
    const items = day.changes.map(c => {
      const g = byKey[c.key];
      const name = `${koDots(c.color)}${g ? `<a href="#tier" data-g="${g._i}">${esc(c.name)}</a>` : esc(c.name)}`;
      if (!c.from) return `<span><span class="arrow-new">NEW</span>${name} ${tbadge(c.to)}</span>`;
      if (!c.to) return `<span>${name} 묶음 없어짐</span>`;
      const up = 'SABC'.indexOf(c.to) < 'SABC'.indexOf(c.from);
      return `<span><span class="${up ? 'arrow-up' : 'arrow-dn'}">${up ? '▲' : '▼'}</span>${name} ${tbadge(c.from)} → ${tbadge(c.to)}</span>`;
    });
    if (day.start) items.push(`<span>기록 시작 (덱 묶음 ${day.start}개)</span>`);
    return `<div class="hist-day"><time>${esc(day.date)}</time><div class="hist-ch">${items.join('')}</div></div>`;
  }).join('');
}

/* ---------- sheet ---------- */
function openSheet(html) {
  $('#sheet').innerHTML = html; $('#sheet').hidden = false; $('#scrim').hidden = false;
  $('#sheet').scrollTop = 0; document.body.style.overflow = 'hidden';
}
function closeSheet() { $('#sheet').hidden = true; $('#scrim').hidden = true; document.body.style.overflow = ''; }

function opsHtml(o) {
  const L = [['덱 구성', o.deck], ['핵심 카드', o.core], ['멀리건', o.mull], ['초반', o.early], ['중반', o.mid], ['마무리', o.fin], ['주의점', o.warn]];
  return '<dl class="ops">' + L.filter(x => x[1]).map(([k, v]) => `<dt>${k}</dt><dd>${Array.isArray(v) ? `<ul>${v.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : esc(v)}</dd>`).join('') + '</dl>';
}
function openGroup(i) {
  const g = TIERS.groups[i]; if (!g) return;
  const key = g.keyCard ? cardFace(g.keyCard) : '';
  const ds = g.decks.map(j => DECKS[j]);
  const recipe = ds.find(d => d.list);
  const secs = [];
  secs.push(`<div class="panel" id="gs-guide"><h3>운영 방향</h3><p style="margin:0 0 6px"><span class="tag">${esc(g.archetype)}</span> ${esc(TIERS.archetypes[g.archetypeId]?.desc || '')}</p>` +
    (g.note ? `<p style="margin:6px 0 0">${esc(g.note)}</p>` : '') +
    (g.guide ? `${opsHtml(g.guide)}<p class="small" style="margin-top:10px">카드 효과와 리스트 채용 통계로 정리한 분석이에요. 덱 작성자의 설명이 아니에요.</p>` : '<p class="note" style="margin-top:10px">' + (seasonOf(TIERS) === 1 ? '이 묶음은 보고가 적어 운영법을 따로 쓰지 않았어요.' : `시즌${seasonOf(TIERS)} 운영법은 아직 정리하지 않았어요.`) + '</p>') + '</div>');
  if (g.cards.length) secs.push(`<div class="panel" id="gs-cards"><h3>채용률 높은 카드 <span class="small">덱 리스트 ${g.listCount}개 기준 · 왼쪽 위 채용률, 오른쪽 아래 평균 매수</span></h3>
    <div class="rgrid">${g.cards.slice(0, 24).map(c => cardFace(c.id, {pc: Math.round(c.rate * 100) + '%', n: c.avg.toFixed(1).replace(/\.0$/, '')})).join('')}</div></div>`);
  if (recipe) secs.push(`<div class="panel" id="gs-recipe"><h3>대표 레시피 <span class="small">${esc(recipe.author || '')} · ${fmtDate(recipe.date)} · ${recipe.list.reduce((s, x) => s + x.count, 0)}장</span></h3>
    <div class="rgrid">${recipe.list.map(x => cardFace(x.id, {n: x.count})).join('')}</div>
    ${recipe.source ? `<p class="small" style="margin:10px 0 0"><a href="${esc(recipe.source)}" target="_blank" rel="noopener">원문 보기 ↗</a></p>` : ''}</div>`);
  secs.push(`<div class="panel" id="gs-decks"><h3>마스터 달성 덱 ${ds.length}건 <span class="small">최근 게시일 순</span></h3><div class="mlist">${ds.map(d =>
    `<a href="#decks" data-deck="${d._i}"><span class="dt">${fmtDate(d.date)}</span><span>${koDots(d.color)} ${esc(d.name)} <span class="small">${esc(d.author || '')}</span></span><span class="src">${d.list ? '리스트 ✓' : ''}</span></a>`).join('')}</div></div>`);
  openSheet(`<div class="sheet-h">${key}<div><h2>${koDots(g.color)}${esc(g.name)} ${tbadge(g.tier)}</h2>
    <div class="sub">${esc(g.archetype)} · ${esc(colorWord(g.color))} · 마스터 달성 ${g.count}건 (전체의 ${Math.round(g.count / TIERS.masterDecks * 1000) / 10}%)${g.latest ? ' · 최근 ' + fmtDate(g.latest) : ''}</div>
    ${g.aliases.length ? `<div class="sub">다른 이름: ${esc(g.aliases.join(', '))}</div>` : ''}</div>
    <button type="button" class="xbtn" data-close aria-label="닫기">×</button></div>
    <div class="sheet-b"><div class="jump">${[['gs-guide', '운영법'], ['gs-cards', '채용 카드'], ['gs-recipe', '레시피'], ['gs-decks', '달성 덱']].filter(x => secs.some(s => s.includes(`id="${x[0]}"`))).map(x => `<button type="button" data-jump="${x[0]}">${x[1]}</button>`).join('')}</div>${secs.join('')}</div>`);
}
function openDeck(i) {
  const d = DECKS[i]; if (!d) return;
  if (ALL[seasonOf(d)] && seasonOf(d) !== seasonOf(TIERS)) setSeason(seasonOf(d)); // 카드 시트에서 다른 시즌 덱을 열 때
  const g = TIERS.groups.find(x => x.decks.includes(i));
  const total = d.list ? d.list.reduce((s, x) => s + x.count, 0) : 0;
  openSheet(`<div class="sheet-h"><div><h2>${koDots(d.color)}${esc(d.name)} ${g ? tbadge(g.tier) : ''}</h2>
    <div class="sub">${esc(d.author || '')} · ${fmtDate(d.date)} · ${esc(d.archetype || '')} · ${esc(d.rank || '')} · 시즌${seasonOf(d)}${d.list ? ` · ${total}장` : ''}</div></div>
    <button type="button" class="xbtn" data-close aria-label="닫기">×</button></div>
    <div class="sheet-b">${d.note ? `<p class="note">${esc(d.note)}</p>` : ''}
    <div class="panel"><h3>덱 리스트</h3>${d.list ? `<div class="rgrid">${d.list.map(x => cardFace(x.id, {n: x.count})).join('')}</div>` : '<p class="small">공개된 덱 리스트를 확인하지 못했어요. 원문에서 확인해 주세요.</p>'}</div>
    <div class="panel"><p style="margin:0">${d.source ? `<a href="${esc(d.source)}" target="_blank" rel="noopener">원문 보기 ↗</a>` : '원문 링크 없음'}${g ? ` · <a href="#tier" data-g="${g._i}">같은 묶음 「${esc(g.name)}」 가이드 보기</a>` : ''}</p></div></div>`);
}
function effLine(t) {
  const m = /^([^:：]{1,24})[:：]\s*/.exec(t);
  if (m && EFF_LABELS.some(l => m[1].startsWith(l))) return `<p><span class="lb">${esc(m[1])}</span>${esc(t.slice(m[0].length))}</p>`;
  return `<p>${esc(t)}</p>`;
}
function openCard(id) {
  const c = BYID[id] || {id, name: {ko: id}, effect: [], links: {cardnexus: 'https://cardnexus.app/digimon/cards/' + id}};
  const rows = [];
  if (c.color) rows.push(['색', `${dot(BY_EN[c.color]?.[3])} ${esc(BY_EN[c.color]?.[2] || c.color)}`]);
  if (c.typeKo) rows.push(['종류', esc(c.typeKo + (c.form ? ' · ' + c.form : ''))]);
  if (c.level) rows.push(['레벨', 'Lv.' + c.level]);
  if (c.playCost != null) rows.push([c.type === 'option' ? '사용 코스트' : '등장 코스트', c.playCost]);
  if (c.evoCost != null) rows.push(['진화 코스트', c.evoCost]);
  if (c.dp != null) rows.push(['DP', c.dp]);
  if (c.rarity) rows.push(['레어도', esc(c.rarity)]);
  if (c.pack) rows.push(['수록', esc(c.pack)]);
  if (c.name.ja) rows.push(['일본어명', esc(c.name.ja)]);
  if (c.name.en) rows.push(['영어명', esc(c.name.en)]);
  const ds = DECKS.filter(d => d.list && d.list.some(x => x.id === id));
  const gs = TIERS.groups.filter(g => g.cards.some(x => x.id === id && x.rate >= 0.3));
  const links = [c.links.game8 && `<a href="${esc(c.links.game8)}" target="_blank" rel="noopener">Game8 원문 ↗</a>`, `<a href="${esc(c.links.cardnexus)}" target="_blank" rel="noopener">Card Nexus ↗</a>`].filter(Boolean).join(' · ');
  openSheet(`<div class="sheet-h"><div><h2>${esc(c.name.ko || id)}</h2><div class="sub">${esc(id)}${USE[id] ? ` · 마스터 덱 ${USE[id]}개 채용` : ''}</div></div>
    <button type="button" class="xbtn" data-close aria-label="닫기">×</button></div>
    <div class="sheet-b"><div class="panel cardsheet"><div>${cardFace(id)}</div><div>
      <table class="ctable">${rows.map(r => `<tr><td>${r[0]}</td><td>${r[1]}</td></tr>`).join('')}</table>
      <div class="eff" style="margin-top:12px"><h3>카드 효과</h3>${c.effect.length ? c.effect.map(effLine).join('') + '<p class="small">일본어 원문(Game8)을 한국어로 옮긴 번역이에요.</p>' : '<p class="small">이 카드의 효과는 아직 수집하지 못했어요.</p>'}</div>
      <p class="small" style="margin-top:8px">${links}</p></div></div>
    ${gs.length ? `<div class="panel"><h3>주로 쓰는 덱</h3><div class="dlinks">${gs.map(g => `<button type="button" data-g="${g._i}">${koDots(g.color)} ${esc(g.name)} ${tbadge(g.tier)} · 채용률 ${Math.round(g.cards.find(x => x.id === id).rate * 100)}%</button>`).join('')}</div></div>` : ''}
    <div class="panel"><h3>이 카드를 쓴 덱 (${ds.length})</h3>${ds.length ? `<div class="dlinks">${ds.slice(0, 60).map(d => `<button type="button" data-deck="${d._i}">${esc(d.name)} · ${esc(d.author || '')} ×${d.list.find(x => x.id === id).count}</button>`).join('')}${ds.length > 60 ? `<span class="small">외 ${ds.length - 60}개</span>` : ''}</div>` : '<p class="small">수집한 덱 리스트 중에는 없어요.</p>'}</div></div>`);
}

/* ---------- decks ---------- */
function buildDecks() {
  const latest = TIERS.asOf;
  chipRow($('#d-period'), () => [[0, '전체 기간'], [3, '최근 3일'], [7, '최근 일주일']].map(([v, l]) => ({v: String(v), html: l})),
    v => String(S.dperiod) === v, v => { S.dperiod = +v; S.dshown = DPAGE; renderDecks(); });
  chipRow($('#d-color'), () => COLORS.slice(0, 6).map(c => ({v: c[1], html: dot(c[3]) + c[2]})),
    v => S.dcolor.has(v), v => { S.dcolor.has(v) ? S.dcolor.delete(v) : S.dcolor.add(v); S.dshown = DPAGE; renderDecks(); });
  chipRow($('#d-arch'), () => TIERS.archetypes.map(a => ({v: a.name, html: esc(a.name)})),
    v => S.darch.has(v), v => { S.darch.has(v) ? S.darch.delete(v) : S.darch.add(v); S.dshown = DPAGE; renderDecks(); });
  let t; $('#dq').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.dq = norm(e.target.value); S.dshown = DPAGE; renderDecks(); }, 120); });
  $('#d-list').addEventListener('change', e => { S.dlist = e.target.checked; renderDecks(); });
  $('#d-dia').addEventListener('change', e => { S.ddia = e.target.checked; renderDecks(); });
  $('#deck-rows').addEventListener('click', e => { const r = e.target.closest('[data-deck]'); if (r) openDeck(+r.dataset.deck); });
  $('#deck-more').addEventListener('click', () => { S.dshown += DPAGE; renderDecks(); });
  S._latest = latest;
}
function renderDecks() {
  const since = S.dperiod && S._latest ? new Date(Date.parse(S._latest) - (S.dperiod - 1) * 864e5).toISOString().slice(0, 10) : '';
  const r = DECKS.filter(d =>
    seasonOf(d) === seasonOf(TIERS) && (S.ddia || d.rank === '마스터') && (!S.dq || d._s.includes(S.dq)) && (!since || (d.date && d.date >= since)) &&
    (!S.dcolor.size || [...S.dcolor].every(ch => (d.color || '').includes(ch))) &&
    (!S.darch.size || S.darch.has(d.archetype)) && (!S.dlist || d.list)
  ).sort((a, b) => (b.date || '').localeCompare(a.date || '') || b._i - a._i);
  $('#deck-count').textContent = `${r.length}개 · 최근 게시일 순`;
  $('#deck-rows').innerHTML = r.slice(0, S.dshown).map(d => `<tr data-deck="${d._i}"><td class="dt">${fmtDate(d.date)}</td>
    <td><div class="nm">${koDots(d.color)}${esc(d.name)}${d.rank !== '마스터' ? ' <span class="tag o">다이아</span>' : ''}</div></td>
    <td class="ar"><span class="tag">${esc(d.archetype || '')}</span></td><td class="au">${esc(d.author || '')}</td>
    <td class="r">${d.list ? `<span class="tag g">${d.list.reduce((s, x) => s + x.count, 0)}장</span>` : '<span class="small">없음</span>'}</td></tr>`).join('') ||
    '<tr><td colspan="5" class="empty">조건에 맞는 덱이 없어요.</td></tr>';
  const left = r.length - S.dshown;
  $('#deck-more').hidden = left <= 0; $('#deck-more').textContent = `더 보기 (남은 ${left}개)`;
}

/* ---------- archetypes ---------- */
function renderArch() {
  $('#arch-list').innerHTML = TIERS.archetypes.map((a, i) => {
    const gs = TIERS.groups.filter(g => g.archetypeId === i);
    const n = gs.reduce((s, g) => s + g.count, 0);
    return `<div class="panel acard"><h3>${esc(a.name)} <small>${n}건</small></h3><p>${esc(a.desc)}</p>
      <div class="alinks">${gs.slice(0, 10).map(g => `<button type="button" data-g="${g._i}">${koDots(g.color)}${esc(g.name)} ${tbadge(g.tier)}</button>`).join('')}</div></div>`;
  }).join('');
}
function buildArch() {
  renderArch();
  $('#arch-list').addEventListener('click', e => { const b = e.target.closest('[data-g]'); if (b) openGroup(+b.dataset.g); });
}

/* ---------- cards ---------- */
function buildCards() {
  $('#card-total').textContent = `전체 ${CARDS.length}장 · 효과 수록 ${CARDS.filter(c => c.effect.length).length}장`;
  chipRow($('#c-quick'), () => [{v: '', html: '전체'}, ...COLORS.map(c => ({v: 'c:' + c[0], html: dot(c[3]) + c[2]})), ...TYPES.map(t => ({v: 't:' + t[0], html: t[1]}))],
    v => S.quick === v, v => { S.quick = v; S.shown = PAGE; renderCards(); });
  const lvls = [...new Set(CARDS.map(c => c.level).filter(Boolean))].sort((a, b) => a - b);
  const drawLv = chipRow($('#c-level'), () => lvls.map(l => ({v: String(l), html: 'Lv.' + l})),
    v => S.level.has(v), v => { S.level.has(v) ? S.level.delete(v) : S.level.add(v); S.shown = PAGE; renderCards(); });
  const packs = [...new Set(CARDS.map(c => c.pack).filter(Boolean))].sort();
  $('#c-pack').insertAdjacentHTML('beforeend', packs.map(p => `<option>${esc(p)}</option>`).join(''));
  const costs = [...new Set(CARDS.map(c => c.playCost).filter(v => v != null))].sort((a, b) => a - b);
  $('#c-cost').insertAdjacentHTML('beforeend', costs.map(p => `<option value="${p}">${p}</option>`).join(''));
  let t; $('#q').addEventListener('input', e => { clearTimeout(t); t = setTimeout(() => { S.q = norm(e.target.value); S.shown = PAGE; renderCards(); }, 120); });
  $('#c-pack').addEventListener('change', e => { S.pack = e.target.value; S.shown = PAGE; renderCards(); });
  $('#c-cost').addEventListener('change', e => { S.cost = e.target.value; S.shown = PAGE; renderCards(); });
  $('#c-sort').addEventListener('change', e => { S.sort = e.target.value; renderCards(); });
  $('#c-used').addEventListener('change', e => { S.used = e.target.checked; S.shown = PAGE; renderCards(); });
  $('#c-reset').addEventListener('click', () => {
    Object.assign(S, {q: '', quick: '', pack: '', cost: '', sort: 'id', used: false, shown: PAGE}); S.level.clear();
    $('#q').value = ''; $('#c-pack').value = ''; $('#c-cost').value = ''; $('#c-sort').value = 'id'; $('#c-used').checked = false;
    drawLv(); $('#c-quick').querySelectorAll('.chip').forEach(b => b.classList.toggle('on', b.dataset.v === '')); renderCards();
  });
  $('#card-more').addEventListener('click', () => { S.shown += PAGE; renderCards(); });
}
function renderCards() {
  const [qk, qv] = S.quick ? S.quick.split(':') : [];
  const r = CARDS.filter(c => (!S.q || c._s.includes(S.q)) && (qk !== 'c' || c.color === qv) && (qk !== 't' || c.type === qv) &&
    (!S.level.size || S.level.has(String(c.level))) && (!S.pack || c.pack === S.pack) && (S.cost === '' || String(c.playCost) === S.cost) && (!S.used || USE[c.id]));
  const byId = (a, b) => a.id.localeCompare(b.id, 'en', {numeric: true});
  const by = {id: byId, use: (a, b) => (USE[b.id] || 0) - (USE[a.id] || 0), cost: (a, b) => (a.playCost ?? 99) - (b.playCost ?? 99),
    lv: (a, b) => (a.level ?? 99) - (b.level ?? 99), name: (a, b) => (a.name.ko || '').localeCompare(b.name.ko || '', 'ko')}[S.sort];
  r.sort((a, b) => by(a, b) || byId(a, b));
  $('#card-count').textContent = `${r.length}장`;
  $('#card-grid').innerHTML = r.slice(0, S.shown).map(c => `<button type="button" class="citem" data-card="${esc(c.id)}">${cardFace(c.id)}
    <div class="nm">${esc(c.name.ko || c.id)}</div><div class="id">${esc(c.id)}</div>${USE[c.id] ? `<div class="use">마스터 덱 ${USE[c.id]}개</div>` : ''}</button>`).join('') ||
    '<p class="empty" style="grid-column:1/-1">조건에 맞는 카드가 없어요.</p>';
  const left = r.length - S.shown;
  $('#card-more').hidden = left <= 0; $('#card-more').textContent = `더 보기 (남은 ${left}장)`;
}

function buildAbout() { $('#about-basis').innerHTML = basisHtml(); }

/* ---------- routing & global ---------- */
const SECS = ['tier', 'decks', 'arch', 'cards', 'about'];
function route() {
  const h = location.hash.replace('#', '');
  const sec = SECS.includes(h) ? h : 'tier';
  document.querySelectorAll('.sec').forEach(s => { s.hidden = s.id !== 'sec-' + sec; });
  document.querySelectorAll('.snav a').forEach(a => a.classList.toggle('on', a.dataset.sec === sec));
  if (sec === 'decks') renderDecks();
  if (sec === 'cards') renderCards();
  if (SECS.includes(h) && window.scrollY > $('.snav').offsetTop) window.scrollTo({top: $('.snav').offsetTop});
}
function bindGlobal() {
  document.addEventListener('click', e => {
    const sheetOpen = !$('#sheet').hidden;
    if (e.target.closest('[data-close]') || e.target.id === 'scrim') { closeSheet(); return; }
    const j = e.target.closest('[data-jump]'); if (j) { document.getElementById(j.dataset.jump)?.scrollIntoView({behavior: 'smooth', block: 'start'}); return; }
    const inSheet = e.target.closest('#sheet');
    const card = e.target.closest('[data-card]');
    if (card && (inSheet || e.target.closest('#card-grid'))) { e.preventDefault(); openCard(card.dataset.card); return; }
    if (inSheet || !sheetOpen) {
      const dk = e.target.closest('#sheet [data-deck]'); if (dk) { e.preventDefault(); openDeck(+dk.dataset.deck); return; }
      const g = e.target.closest('#sheet [data-g]'); if (g) { e.preventDefault(); openGroup(+g.dataset.g); }
    }
  });
  document.addEventListener('keydown', e => { if (e.key === 'Escape') closeSheet(); });
  $('#totop').addEventListener('click', () => window.scrollTo({top: 0}));
  window.addEventListener('scroll', () => $('#totop').classList.toggle('on', window.scrollY > 600), {passive: true});
}

load();
