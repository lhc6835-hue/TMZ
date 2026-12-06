// 망자의 군주: 로비 → 출격/덱/도감/뽑기/묘지기 → 전투 → 결과(보상·진화). 화면 하나, 캔버스 하나.
// 캔버스에는 지금 장면(scene: 로비 / 전투 / 연출)이 그려지고, 메뉴와 HUD는 그 위의 HTML이다.
import { loadZombies, loadBoss, loadNecro } from './core/sprites.js';
import { Battle, paintBackground, FIELD, MAX_UNITS } from './game/battle.js';
import { Body } from './game/body.js';
import { unitStats } from './game/unit.js';
import { KITS } from './data/kits.js';
import { REGIONS, DIFFS, diffScale } from './data/bosses.js';
import { ROSTER, GRADES, GRADE_ORDER, ROLES, ELEMENTS, IMPLEMENTED_UPTO } from './data/roster.js';
import { NECRO_STAGES, NECRO_MAX_LV, necroStage, necroPower, necroXpNeed } from './data/necro.js';
import { unlockAudio, sfx, bgm, audio, setVolume } from './core/audio.js';
import * as D from './core/draw.js';
import { clamp } from './core/math.js';
import {
  save, persist, PLAYABLE, LV_CAP, levelCost, canLevel, doLevel, canAwaken, doAwaken, deckSlots, deckCards,
  stageKey, cleared, unlocked, firstClearGems, applyResult, pull, PULL_COST, PULL10_COST, PITY, POOL_INFO, gradeRank,
} from './meta/save.js';
import { GraveScene, Grave10Scene, EvolveScene, paintNight, CANDLE } from './meta/cutscene.js';

const $ = (id) => document.getElementById(id);
const app = $('app'), cv = $('view'), ctx = cv.getContext('2d');
const view = { S: 4, cx: 0, cy: 0, ox: 0, oy: 0, full: true };
let Z, NECRO, bossSprites = {}, bgs = {};
let scene = null, mode = 'boot', battle = null, auto = false;

// ── 화면 모드: data-show 속성으로 보일 것만 보인다 ──
function setMode(m) {
  mode = m; app.dataset.mode = m;
  for (const el of document.querySelectorAll('[data-show]')) {
    const s = el.dataset.show.split(' ');
    el.hidden = !(s.includes(m) || (s.includes('menu') && m === 'lobby'));
  }
  resize();
}
function resize() {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.floor(r.width * dpr)); cv.height = Math.max(1, Math.floor(r.height * dpr));
  if (mode === 'battle') {
    // 위 24px(하늘)은 잘려도 되는 여백으로 보고, 나머지 156px이 화면에 꽉 차게
    const vis = FIELD.H - 24;
    view.S = Math.max(1, Math.floor(Math.min(cv.width / FIELD.W, cv.height / vis)));
    view.ox = Math.floor((cv.width - FIELD.W * view.S) / 2);
    view.oy = Math.floor((cv.height - vis * view.S) / 2 - 24 * view.S);
  } else {
    // 로비와 연출은 320×180 전체. 정수 배율로 최대한 크게, 모자라면 위아래를 조금 자른다.
    view.S = Math.max(1, Math.min(Math.floor(cv.width / 320), Math.ceil(cv.height / 180)));
    if (320 * view.S > cv.width) view.S = Math.max(1, Math.floor(cv.width / 320));
    view.ox = Math.floor((cv.width - 320 * view.S) / 2);
    view.oy = Math.floor((cv.height - 180 * view.S) / 2);
  }
}
addEventListener('resize', resize);

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 1800); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const fmt = (n) => Math.round(n).toLocaleString();

// 좀비 초상(캔버스). mode: 'color' | 'sil'(아직 못 깨운 것) | 'seal'(봉인)
function portrait(no, mode = 'color') {
  const s = Z.byNo[no], c = document.createElement('canvas');
  c.width = s.frameWidth; c.height = s.frameHeight;
  const g = c.getContext('2d'); g.drawImage(s.frames[0].img, 0, 0);
  if (mode !== 'color') { g.globalCompositeOperation = 'source-in'; g.fillStyle = mode === 'seal' ? '#24161e' : '#3a2a36'; g.fillRect(0, 0, c.width, c.height); }
  c.className = 'pix'; return c;
}
function necroPortrait(i, sil = false) {
  const s = NECRO[i], c = document.createElement('canvas'); c.width = s.frameWidth; c.height = s.frameHeight;
  const g = c.getContext('2d'); g.drawImage(s.frames[0].img, 0, 0);
  if (sil) { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#3a2a36'; g.fillRect(0, 0, c.width, c.height); }
  c.className = 'pix'; return c;
}

// ── 상단 자원 표시 ──
function refreshTop() {
  $('gems').textContent = fmt(save.gems); $('dust').textContent = fmt(save.dust);
  const n = save.necro, st = NECRO_STAGES[necroStage(n.lv)];
  $('necroLv').textContent = n.lv; $('necroStageName').textContent = st.name; $('necroStageName').style.color = st.glow;
  $('necroXp').style.width = (n.lv >= NECRO_MAX_LV ? 100 : (n.xp / necroXpNeed(n.lv)) * 100) + '%';
  const total = PLAYABLE.length * DIFFS.length;
  $('sunInfo').innerHTML = `<b>해 조각</b> ${save.sun} / ${total}<small>보스를 처음 쓰러뜨릴 때마다 하나씩 돌아와요</small>`;
}

// ═════════ 로비 장면: 밤 묘지 야영지. 묘지기와 덱 좀비들이 서성인다 ═════════
class LobbyScene {
  constructor() {
    this.bg = paintNight(5, false); this.t = 0;
    const st = necroStage(save.necro.lv);
    this.necro = new Body(NECRO[st], 160, 140); this.necro.facing = 1; this.necroSt = NECRO_STAGES[st];
    this.mobs = deckCards().map((c, i, a) => {
      const ang = Math.PI * (0.15 + 0.7 * (a.length === 1 ? 0.5 : i / (a.length - 1)));
      const hx = 160 - Math.cos(ang) * 44, hy = 146 - Math.sin(ang) * 6 + (i % 2) * 4;
      const b = new Body(Z.byNo[c.no], hx, hy); b.facing = hx < 160 ? 1 : -1;
      return { b, hx, hy, tx: hx, ty: hy, wait: Math.random() * 3 };
    });
    this.wisps = Array.from({ length: 14 }, (_, i) => ({ x: Math.random() * 320, y: 90 + Math.random() * 70, p: Math.random() * 6, s: 0.4 + Math.random() * 0.6 }));
  }
  update(dt) {
    this.t += dt; this.necro.update(dt);
    if (this.necroSt.float) this.necro.z = 3 + Math.sin(this.t * 2.2) * 1.2;
    for (const m of this.mobs) {
      m.wait -= dt;
      if (m.wait <= 0) { m.tx = m.hx + (Math.random() - 0.5) * 16; m.ty = m.hy + (Math.random() - 0.5) * 3; m.wait = 2 + Math.random() * 4; }
      const dx = m.tx - m.b.x, dy = m.ty - m.b.y, d = Math.hypot(dx, dy);
      if (d > 0.5) { const sp = Math.min(d, 6 * dt); m.b.x += (dx / d) * sp; m.b.y += (dy / d) * sp; if (Math.abs(dx) > 1) m.b.facing = dx > 0 ? 1 : -1; }
      m.b.update(dt);
    }
    for (const w of this.wisps) { w.p += dt * w.s; w.x += Math.sin(w.p) * dt * 4; w.y += Math.cos(w.p * 0.7) * dt * 3; }
  }
  draw(ctx, v) {
    ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(this.bg, Math.round(-v.cx * v.S), Math.round(-v.cy * v.S), 320 * v.S, 180 * v.S); ctx.restore();
    // 등불 빛 웅덩이
    // 인물은 두 배로 키워 그린다(배경은 그대로). 중심 (160, 140)이 같은 자리에 오도록 카메라를 맞춘다.
    const z = { S: v.S * 2, cx: 80, cy: 70 };
    const n = this.necro, tip = NECRO[necroStage(save.necro.lv)].tip;
    D.glow(ctx, z, 160, 136, 34, this.necroSt.glow, 0.12 + 0.02 * Math.sin(this.t * 3));
    D.ellipse(ctx, z, 160, 142, 34, 5, this.necroSt.glow, 0.06);
    const all = [...this.mobs.map((m) => m.b), n].sort((a, b) => a.y - b.y);
    for (const b of all) b.draw(ctx, z);
    D.glow(ctx, z, n.x + tip[0], n.y - n.z + tip[1], 5, this.necroSt.glow, 0.6);
    for (const w of this.wisps) { const a = 0.4 + 0.4 * Math.sin(w.p * 3); D.glow(ctx, v, w.x, w.y, 3, '#9ae64a', a * 0.5); D.rect(ctx, v, w.x, w.y, 1, 1, '#d8ffb0', a); }
  }
}

function toLobby() {
  closePanel(); battle = null; $('result').hidden = true;
  scene = new LobbyScene(); setMode('lobby'); refreshTop(); bgm('lobby');
}

// ═════════ 패널 ═════════
let panelKind = null;
function openPanel(kind) {
  panelKind = kind; $('panel').hidden = false; $('panel').dataset.kind = kind;
  ({ sortie: drawSortie, deck: drawDeck, codex: drawCodex, gacha: drawGacha, necro: drawNecro })[kind]();
}
function closePanel() { $('panel').hidden = true; panelKind = null; if (scene instanceof LobbyScene) scene = new LobbyScene(); }
function head(title, sub = '') { $('panelTitle').textContent = title; $('panelSub').innerHTML = sub; const b = $('panelBody'); b.innerHTML = ''; return b; }

// ── 출격 ──
let pick = { region: save.lastRegion, diff: save.lastDiff };
function drawSortie() {
  const body = head('출격', '지역과 난이도를 골라요');
  const wrap = el('div', 'sortie');
  const list = el('div', 'regions-list');
  for (const rg of REGIONS) {
    const open = !rg.locked && unlocked(rg.id, 0);
    const b = el('button', 'region-card' + (rg.id === pick.region ? ' on' : ''));
    b.disabled = !open;
    const stars = rg.locked ? 0 : DIFFS.reduce((a, _, d) => a + (save.stages[stageKey(rg.id, d)]?.stars || 0), 0);
    b.innerHTML = `<b>${rg.name}</b><small>${rg.bossName}</small><span class="st">${rg.locked ? '다음 업데이트' : open ? `★ ${stars}/15` : '앞 지역 Ⅰ을 깨면 열려요'}</span>`;
    b.onclick = () => { pick.region = rg.id; if (!unlocked(rg.id, pick.diff)) pick.diff = 0; sfx('ui'); drawSortie(); };
    list.append(b);
  }
  const rg = REGIONS.find((r) => r.id === pick.region) || PLAYABLE[0];
  const info = el('div', 'region-info');
  const sc = diffScale(pick.diff), key = stageKey(rg.id, pick.diff), rec = save.stages[key];
  info.innerHTML = `<h3>${rg.bossName} <small>${rg.name}</small></h3><p class="lore">${rg.lore}</p>
    <p class="weak">약점 <b>${rg.weak.map((e) => `<i style="color:${ELEMENTS[e].color}">${ELEMENTS[e].name}</i>`).join(' ')}</b> · 내성 <b>${rg.resist.map((e) => `<i style="color:${ELEMENTS[e].color}">${ELEMENTS[e].name}</i>`).join(' ')}</b></p>`;
  const diffs = el('div', 'diffs');
  DIFFS.forEach((nm, d) => {
    const s = save.stages[stageKey(rg.id, d)]?.stars || 0, ok = unlocked(rg.id, d);
    const b = el('button', 'diff' + (d === pick.diff ? ' on' : ''), `<b>${nm}</b><span>${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span>`);
    b.disabled = !ok; b.title = ok ? '' : '앞 난이도를 깨면 열려요';
    b.onclick = () => { pick.diff = d; sfx('ui'); drawSortie(); };
    diffs.append(b);
  });
  info.append(diffs);
  info.append(el('dl', 'stage-dl', `<dt>보스 체력</dt><dd>${fmt(rg.hp * sc.hp)}</dd><dt>보스 공격</dt><dd>×${sc.atk.toFixed(2)}</dd>
    <dt>첫 클리어</dt><dd>${rec?.clears ? '<s>영혼석 ' + firstClearGems(pick.diff) + '</s> 받음' : '영혼석 ' + firstClearGems(pick.diff) + ' · 해 조각'}</dd>
    <dt>반복 보상</dt><dd>뼛가루 약 ${fmt(sc.dust)} · 경험치 ${sc.xp}</dd><dt>최고 기록</dt><dd>${rec?.best ? rec.best + '초' : '-'}</dd>
    <dt>별 조건</dt><dd>클리어 · 90초 안에 · 묘지기 체력 50% 이상</dd>`));
  const dk = el('div', 'deck-mini'); for (const c of deckCards()) { const p = el('span', 'mini'); p.style.borderColor = GRADES[ROSTER[c.no][0]].color; p.append(portrait(c.no)); p.title = Z.byNo[c.no].name; dk.append(p); }
  const go = el('button', 'go big', '출격!'); go.onclick = () => startBattle(rg.id, pick.diff);
  const edit = el('button', '', '덱 편성'); edit.onclick = () => openPanel('deck');
  const row = el('div', 'go-row'); row.append(dk, edit, go); info.append(row);
  wrap.append(list, info); body.append(wrap);
}

// ── 덱 ──
function drawDeck() {
  const slots = deckSlots();
  const body = head('덱 편성', `${save.deck.length}/${slots}칸 · 늪과 화구의 Ⅰ을 깨면 한 칸씩 늘어나요`);
  save.deck = save.deck.filter((no) => save.owned[no]).slice(0, slots);
  const top = el('div', 'deck-slots');
  for (let i = 0; i < slots; i++) {
    const no = save.deck[i], s = el('button', 'slot');
    if (no) { s.append(portrait(no)); s.append(el('small', '', Z.byNo[no].name)); s.style.borderColor = GRADES[ROSTER[no][0]].color; s.onclick = () => { save.deck.splice(i, 1); persist(); sfx('ui'); drawDeck(); }; s.title = '눌러서 빼기'; }
    else s.append(el('small', 'empty', '빈 칸'));
    top.append(s);
  }
  body.append(top);
  body.append(cardGrid(ownedSorted(), (no) => {
    const i = save.deck.indexOf(no);
    if (i >= 0) save.deck.splice(i, 1);
    else if (save.deck.length < slots) save.deck.push(no);
    else { sfx('deny'); toast('덱이 꽉 찼어요. 위에서 하나 빼 주세요'); return; }
    persist(); sfx('ui'); drawDeck();
  }, (no) => save.deck.includes(no)));
}
function ownedSorted() { return Object.keys(save.owned).map(Number).sort((a, b) => gradeRank(ROSTER[b][0]) - gradeRank(ROSTER[a][0]) || a - b); }
function cardGrid(nos, onClick, isOn) {
  const g = el('div', 'zgrid');
  for (const no of nos) {
    const r = ROSTER[no], o = save.owned[no], b = el('button', 'zc' + (isOn && isOn(no) ? ' in' : ''));
    b.style.setProperty('--g', GRADES[r[0]].color);
    b.append(portrait(no));
    b.append(el('div', 'n', Z.byNo[no].name));
    b.append(el('div', 'm', `${'★'.repeat(o.star)} Lv${o.lv} · ${ROLES[r[1]].name} · 마나 ${r[3]}`));
    b.title = `공격: ${r[5]} — ${r[6]}\n스킬: ${r[7]} — ${r[8]}`;
    b.onclick = () => onClick(no);
    g.append(b);
  }
  return g;
}

// ── 도감 · 강화 ──
let codexSel = 1, codexFilter = 'all';
function drawCodex() {
  const own = Object.keys(save.owned).length;
  const body = head('도감 · 강화', `깨운 좀비 ${own} / 200 · 봉인된 좀비는 업데이트마다 풀려요`);
  const wrap = el('div', 'codex');
  const left = el('div', 'codex-left');
  const tabs = el('div', 'tabs');
  for (const [k, nm] of [['all', '전체'], ['own', '보유'], ...GRADE_ORDER.map((g) => [g, GRADES[g].name])]) {
    const b = el('button', codexFilter === k ? 'on' : '', nm); b.onclick = () => { codexFilter = k; drawCodex(); }; tabs.append(b);
  }
  left.append(tabs);
  const grid = el('div', 'cgrid');
  for (let no = 1; no <= 200; no++) {
    const r = ROSTER[no], o = save.owned[no];
    if (codexFilter === 'own' && !o) continue;
    if (GRADES[codexFilter] && (!r || r[0] !== codexFilter)) continue;
    const sealed = no > IMPLEMENTED_UPTO, b = el('button', 'cc' + (no === codexSel ? ' on' : '') + (sealed ? ' seal' : o ? '' : ' sil'));
    if (r) b.style.setProperty('--g', GRADES[r[0]].color);
    b.append(portrait(no, sealed ? 'seal' : o ? 'color' : 'sil'));
    b.append(el('span', 'no', String(no).padStart(3, '0')));
    if (o && o.shards >= (o.star < 5 ? [0, 10, 20, 40, 80][o.star] : 1e9)) b.append(el('span', 'up', '▲'));
    b.onclick = () => { codexSel = no; sfx('ui'); drawCodex(); };
    grid.append(b);
  }
  left.append(grid);
  wrap.append(left, codexDetail(codexSel));
  body.append(wrap);
  // 선택한 칸이 보이게
  requestAnimationFrame(() => { const on = grid.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); });
}
function codexDetail(no) {
  const r = ROSTER[no], z = Z.byNo[no], o = save.owned[no], sealed = no > IMPLEMENTED_UPTO;
  const d = el('div', 'codex-detail');
  const pic = el('div', 'big-pic'); pic.append(portrait(no, sealed ? 'seal' : o ? 'color' : 'sil')); d.append(pic);
  if (sealed) {
    d.append(el('h3', '', `No.${String(no).padStart(3, '0')} · 봉인`));
    d.append(el('p', 'dim', r ? `${GRADES[r[0]].name} · ${ROLES[r[1]].name} — 아직 무덤 깊이 잠들어 있어요. 다음 업데이트에서 깨울 수 있어요.` : '아직 무덤 깊이 잠들어 있어요.'));
    return d;
  }
  const g = GRADES[r[0]];
  d.append(el('h3', '', `<span style="color:${g.color}">${z.name}</span> <small>No.${String(no).padStart(3, '0')}</small>`));
  d.append(el('p', 'tags', `<i style="border-color:${g.color};color:${g.color}">${g.name}</i><i>${ROLES[r[1]].name}</i><i style="color:${ELEMENTS[r[2]].color}">${ELEMENTS[r[2]].name}</i><i>${z.category}</i><i>마나 ${r[3]} · 쿨 ${r[4]}초</i>`));
  d.append(el('p', 'desc', z.description || ''));
  d.append(el('div', 'skill', `<b>공격 · ${r[5]}</b><p>${r[6]}</p><b>스킬 · ${r[7]}</b><p>${r[8]}</p>`));
  if (!o) { d.append(el('p', 'dim', '아직 깨우지 못했어요. 무덤 깨우기에서 만날 수 있어요.')); return d; }
  const s = unitStats(no, o.lv, o.star, KITS[no] || {}), nx = o.lv < LV_CAP(o.star) ? unitStats(no, o.lv + 1, o.star, KITS[no] || {}) : null;
  d.append(el('dl', 'stats', `<dt>별</dt><dd class="gold">${'★'.repeat(o.star)}${'☆'.repeat(5 - o.star)}</dd><dt>레벨</dt><dd>${o.lv} / ${LV_CAP(o.star)}</dd>
    <dt>체력</dt><dd>${fmt(s.hp)}${nx ? ` <s>→ ${fmt(nx.hp)}</s>` : ''}</dd><dt>공격</dt><dd>${s.atk.toFixed(1)}${nx ? ` <s>→ ${nx.atk.toFixed(1)}</s>` : ''}</dd>
    <dt>공격 간격</dt><dd>${s.aspd.toFixed(2)}초</dd><dt>사거리</dt><dd>${s.range ? s.range : '근접'}</dd><dt>혼백 조각</dt><dd>${o.shards}</dd>`));
  const row = el('div', 'up-row');
  const cl = canLevel(no), lb = el('button', 'lvup', cl.cost ? `레벨 업 <small>뼛가루 ${fmt(cl.cost)}</small>` : `레벨 업 <small>${cl.why}</small>`);
  lb.disabled = !cl.ok; lb.onclick = () => { if (doLevel(no)) { sfx('buff'); refreshTop(); drawCodex(); } };
  const ca = canAwaken(no), ab = el('button', 'awaken', o.star >= 5 ? '각성 <small>최대</small>' : `각성 ${o.star}→${o.star + 1}성 <small>조각 ${o.shards}/${ca.cost}</small>`);
  ab.disabled = !ca.ok; ab.onclick = () => { if (doAwaken(no)) { sfx('bigreveal'); toast(`${z.name} ${o.star}성 각성! 능력치 +15%, 레벨 상한 ${LV_CAP(o.star)}`); refreshTop(); drawCodex(); } };
  row.append(lb, ab); d.append(row);
  const inDeck = save.deck.includes(no), db = el('button', '', inDeck ? '덱에서 빼기' : '덱에 넣기');
  db.onclick = () => { if (inDeck) save.deck.splice(save.deck.indexOf(no), 1); else if (save.deck.length < deckSlots()) save.deck.push(no); else { toast('덱이 꽉 찼어요'); return; } persist(); sfx('ui'); drawCodex(); };
  d.append(db);
  return d;
}

// ── 뽑기 ──
function drawGacha() {
  const body = head('무덤 깨우기', `영혼석으로 잠든 좀비를 깨워요 · 전설까지 <b>${PITY - save.pity}</b>회 남음`);
  const w = el('div', 'gacha');
  const rates = GRADE_ORDER.map((g) => `<li style="color:${GRADES[g].color}"><i style="background:${CANDLE[g]}"></i>${GRADES[g].name} <b>${Math.round(GRADES[g].rate * 100)}%</b><small>${(POOL_INFO[g] || []).length}종</small></li>`).join('');
  w.append(el('div', 'g-info', `<p>무덤 앞에 혼불을 떨어뜨리면 촛불이 켜져요. <b>불꽃 색이 등급을 귀띔하고</b>, 높은 등급일수록 촛불이 많이 켜져요.</p>
    <ul class="rates">${rates}</ul>
    <p class="dim">10회는 영웅 이상 1개 확정 · ${PITY}회 안에 전설이 안 나오면 다음은 전설 이상 확정 · 이미 있는 좀비는 혼백 조각(일반 5 · 희귀 8 · 영웅 12 · 전설 20 · 신화 30)으로 바뀌어요.</p>`));
  const btns = el('div', 'g-btns');
  const b1 = el('button', 'pull', `1회 깨우기<small>영혼석 ${PULL_COST}</small>`), b10 = el('button', 'pull big', `10회 깨우기<small>영혼석 ${PULL10_COST}</small>`);
  b1.disabled = save.gems < PULL_COST; b10.disabled = save.gems < PULL10_COST;
  b1.onclick = () => doPull(1); b10.onclick = () => doPull(10);
  btns.append(b1, b10);
  w.append(btns);
  w.append(el('p', 'dim small', `지금까지 ${save.pulls}회 깨웠어요. 영혼석은 첫 클리어, 별, 묘지기 레벨(5마다)에서 얻어요.`));
  body.append(w);
}
let lastPull = null;
function doPull(n) {
  unlockAudio();
  const res = pull(n); if (!res) { sfx('deny'); toast('영혼석이 모자라요'); return; }
  lastPull = res; refreshTop(); $('panel').hidden = true;
  const nsp = NECRO[necroStage(save.necro.lv)];
  scene = n === 10 ? new Grave10Scene(res, Z, nsp) : new GraveScene(res[0], Z, nsp);
  scene.onDone = () => showPullSummary(res);
  setMode('cine'); bgm('gacha');
}
function showPullSummary(res) {
  setMode('lobby'); scene = new LobbyScene(); bgm('lobby');
  openPanel('gacha');
  const body = $('panelBody');
  const box = el('div', 'pull-sum');
  box.append(el('h4', '', res.length === 10 ? '깨어난 열 마리' : '깨어난 좀비'));
  const g = el('div', 'zgrid');
  for (const r of res) {
    const b = el('div', 'zc' + (r.isNew ? ' new' : '')); b.style.setProperty('--g', GRADES[r.grade].color);
    b.append(portrait(r.no)); b.append(el('div', 'n', Z.byNo[r.no].name));
    b.append(el('div', 'm', r.isNew ? '<b class="newtag">NEW</b> ' + GRADES[r.grade].name : `${GRADES[r.grade].name} · 혼백 조각 +${r.shards}`));
    g.append(b);
  }
  box.append(g); body.prepend(box);
}

// ── 묘지기 ──
function drawNecro() {
  const n = save.necro, cur = necroStage(n.lv), p = necroPower(n.lv);
  const body = head('묘지기', `Lv ${n.lv} / ${NECRO_MAX_LV} · 다음 레벨까지 ${n.lv >= NECRO_MAX_LV ? '-' : fmt(necroXpNeed(n.lv) - n.xp)} 경험치`);
  body.append(el('p', 'dim', '전투에서 얻은 경험치로 레벨이 올라요. 모습은 몇십 레벨에 한 번씩만 천천히 바뀌고, 바뀔 때마다 새 술법을 얻어요(앞 술법도 그대로).'));
  const lad = el('div', 'ladder');
  NECRO_STAGES.forEach((st, i) => {
    const got = i <= cur, c = el('div', 'rung' + (i === cur ? ' on' : '') + (got ? '' : ' locked'));
    c.style.setProperty('--c', st.glow);
    c.append(necroPortrait(i, !got));
    c.append(el('div', 'rt', `<b>${got ? st.name : '???'}</b><small>Lv ${st.lv}부터</small>`));
    c.append(el('div', 'rs', got ? `<b>${st.spell}</b> ${st.desc}` : `Lv ${st.lv}에 드러나요`));
    lad.append(c);
  });
  body.append(lad);
  body.append(el('dl', 'stats', `<dt>체력</dt><dd>${fmt(p.hp)}</dd><dt>마나 회복</dt><dd>+${Math.round((p.regen - 1) * 100)}%</dd><dt>불씨 위력</dt><dd>${p.spark.toFixed(0)}</dd>
    ${cur >= 1 ? `<dt>영혼탄</dt><dd>${p.bolt.toFixed(0)} ×2</dd>` : ''}${cur >= 2 ? `<dt>망령</dt><dd>${(p.wraith * 2).toFixed(0)}/초</dd>` : ''}${cur >= 3 ? `<dt>죽음의 파동</dt><dd>${p.wave.toFixed(0)}</dd>` : ''}`));
}

// ═════════ 전투 ═════════
function startBattle(rid, diff) {
  unlockAudio(); closePanel();
  const rg = REGIONS.find((r) => r.id === rid);
  const cards = deckCards(); if (!cards.length) { toast('덱이 비었어요'); openPanel('deck'); return; }
  battle = new Battle({
    region: rid, diff, sprites: Z, catalog: Z.list, bossSprite: bossSprites[rid], bgCanvas: bgs[rid],
    necroSprites: NECRO, necroLv: save.necro.lv, deck: cards,
    onEnd: (r) => setTimeout(() => showResult(r), 900),
  });
  battle.speed = save.opts.speed;
  $('speed').textContent = '×' + battle.speed;
  scene = { kind: 'battle', update: (dt) => { if (auto && battle.state === 'fight') for (let i = 0; i < battle.deck.length; i++) if (battle.canSummon(i) && Math.random() < 0.02) battle.summon(i, 30 + Math.random() * 40, 122 + Math.random() * 40); battle.update(dt); }, draw: drawBattle };
  setMode('battle'); $('result').hidden = true;
  buildCards();
  $('bossName').textContent = `${rg.bossName} ${DIFFS[diff]}`;
  $('necroPlateName').textContent = `${NECRO_STAGES[battle.necroStage].name} Lv ${save.necro.lv}`;
  banner(rg.bossName, `${rg.name} ${DIFFS[diff]} — 약점 ${rg.weak.map((e) => ELEMENTS[e].name).join('·')} / 내성 ${rg.resist.map((e) => ELEMENTS[e].name).join('·')}`);
  sfx('roar'); bgm('battle');
}
function drawBattle(ctx) {
  const B = battle, sh = B.shakeOffset();
  ctx.setTransform(1, 0, 0, 1, Math.round(view.ox + sh.x * view.S), Math.round(view.oy + sh.y * view.S));
  ctx.imageSmoothingEnabled = false;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, FIELD.W * view.S, FIELD.H * view.S); ctx.clip();
  B.render(ctx, view); ctx.restore();
  hud();
}
function banner(t1, t2) {
  const b = $('banner'); b.innerHTML = '';
  b.append(el('div', 't1', t1), el('div', 't2', t2));
  b.classList.add('show'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('show'), 2200);
}
function buildCards() {
  const box = $('cards'); box.innerHTML = '';
  battle.deck.forEach((c, i) => {
    const r = ROSTER[c.no], e = el('div', 'card'); e.style.setProperty('--g', GRADES[r[0]].color);
    e.title = `${Z.byNo[c.no].name} (${GRADES[r[0]].name} ${ROLES[r[1]].name} · ${ELEMENTS[r[2]].name}) Lv${c.lv} ${'★'.repeat(c.star)}\n공격: ${r[5]} — ${r[6]}\n스킬: ${r[7]} — ${r[8]}`;
    const cd = el('div', 'cd'), cdn = el('div', 'cdn');
    e.append(el('span', 'cost', r[3]), el('span', 'key', i + 1), portrait(c.no), el('div', 'nm', Z.byNo[c.no].name), cd, cdn);
    e.onclick = () => { unlockAudio(); battle.selected = battle.selected === i ? -1 : i; sfx('ui'); };
    c.el = e; c.cdEl = cd; c.cdnEl = cdn; box.append(e);
  });
  const mb = $('manaBar'); mb.innerHTML = ''; for (let i = 0; i < 10; i++) mb.append(document.createElement('i'));
}
const ST_NAMES = { burn: ['화상', '#ff9a50'], poison: ['독', '#a8e64a'], bleed: ['출혈', '#ff5a6a'], chill: ['냉기', '#bfe8ff'], frozen: ['빙결', '#eafcff'], wet: ['젖음', '#9ad6ff'], rot: ['부패', '#8ac43a'], armor: ['방어 파괴', '#d4d4d6'], melt: ['용해', '#ffa030'], blind: ['실명', '#e8c890'], fear: ['공포', '#fffcf0'], vuln: ['취약', '#ff7a6a'], slow: ['둔화', '#9ad6ff'] };
function hud() {
  const B = battle, bs = B.boss;
  $('hpFill').style.width = (Math.max(0, bs.hp) / bs.maxHp) * 100 + '%';
  $('shieldFill').style.width = bs.shieldMax ? (bs.shield / bs.maxHp) * 100 + '%' : '0%';
  $('hpText').textContent = `${fmt(Math.max(0, Math.ceil(bs.hp)))} / ${fmt(bs.maxHp)}${bs.phase === 2 ? ' · 2페이즈' : ''}`;
  $('stgFill').style.width = (bs.groggyT > 0 ? 100 : (bs.stagger / bs.staggerMax) * 100) + '%';
  const t = Math.max(0, B.time), tm = $('timer');
  tm.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; tm.classList.toggle('rage', t > 120);
  const chips = Object.entries(bs.st).filter(([k]) => ST_NAMES[k]).map(([k, s]) => `<span class="chip" style="color:${ST_NAMES[k][1]};border-color:${ST_NAMES[k][1]}">${ST_NAMES[k][0]}${s.n ? ' ' + s.n : ''}</span>`);
  if (bs.groggyT > 0) chips.unshift('<span class="chip" style="color:#a0ffe8;border-color:#a0ffe8">경직</span>');
  if (bs.coreT > 0) chips.unshift('<span class="chip" style="color:#ffe14a;border-color:#ffe14a">핵 노출</span>');
  const ch = chips.join(''); if ($('chips')._h !== ch) { $('chips').innerHTML = ch; $('chips')._h = ch; }
  $('necroFill').style.width = Math.min(100, (B.necro.hp / B.necro.maxHp) * 100) + '%';
  const alive = B.units.filter((u) => !u.dead).length;
  const sy = `<span class="chip" style="color:#b8a49a;border-color:#6a4a5a">좀비 ${alive}/${MAX_UNITS}</span>` + Object.entries(B.syn).map(([k, n]) => `<span class="chip" style="color:#f2c14e;border-color:#f2c14e">${k} ${n}</span>`).join('');
  if ($('syn')._h !== sy) { $('syn').innerHTML = sy; $('syn')._h = sy; }
  $('manaNum').textContent = Math.floor(B.mana);
  [...$('manaBar').children].forEach((e, i) => e.style.setProperty('--f', clamp(B.mana - i) * 100 + '%'));
  for (const [i, c] of B.deck.entries()) {
    if (!c.el) continue;
    c.cdEl.style.setProperty('--p', (c.cd / c.cdMax) * 100 + '%');
    c.cdnEl.textContent = c.cd > 0 ? Math.ceil(c.cd) : '';
    c.el.classList.toggle('poor', B.mana < c.cost);
    c.el.classList.toggle('sel', B.selected === i);
  }
}
function toWorld(e) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  return { x: ((e.clientX - r.left) * dpr - view.ox) / view.S, y: ((e.clientY - r.top) * dpr - view.oy) / view.S };
}
cv.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (mode === 'cine') { advanceCine(); return; }
  if (mode !== 'battle' || !battle || battle.selected < 0) return;
  const p = toWorld(e);
  if (battle.summon(battle.selected, p.x, p.y)) battle.selected = -1;
});
addEventListener('keydown', (e) => {
  if (mode === 'cine' && (e.key === ' ' || e.key === 'Enter')) { advanceCine(); return; }
  if (e.key === 'Escape') { if (!$('panel').hidden) closePanel(); return; }
  if (mode !== 'battle' || !battle) return;
  const n = +e.key;
  if (n >= 1 && n <= 8) { unlockAudio(); battle.summon(n - 1, 30 + Math.random() * 40, 122 + Math.random() * 40); }
});

function showResult(r) {
  r.bossMax = battle.boss.maxHp;
  const rw = applyResult(r), box = $('result');
  refreshTop();
  const rg = REGIONS.find((q) => q.id === r.region);
  const lvUp = rw.lvAfter > rw.lvBefore, evo = rw.stageAfter > rw.stageBefore;
  box.innerHTML = `<div class="box"><h2>${r.win ? (rw.first ? '해 조각 회수!' : '승리') : '패배'}</h2>
    <p class="dim">${rg.bossName} ${DIFFS[r.diff]}</p>
    <div class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</div>
    <dl><dt>시간</dt><dd>${Math.floor(r.time)}초</dd><dt>총 피해</dt><dd>${fmt(r.stats.damage)}</dd><dt>최대 한 방</dt><dd>${fmt(r.stats.maxHit)}</dd>
    <dt>소환 · 스킬 · 경직</dt><dd>${r.stats.summons} · ${r.stats.skills} · ${r.stats.groggy}</dd></dl>
    <div class="rewards">${rw.gems ? `<span class="gem"><i></i>+${fmt(rw.gems)}</span>` : ''}<span class="dust"><i></i>+${fmt(rw.dust)}</span><span class="xp">경험치 +${rw.xp}</span>${rw.sun ? '<span class="sun">해 조각 +1</span>' : ''}</div>
    ${rw.first ? `<p class="gold">첫 클리어 보상 영혼석 ${firstClearGems(r.diff)}${rw.newStars ? ` · 새 별 ${rw.newStars}개` : ''}</p>` : rw.newStars ? `<p class="gold">새 별 ${rw.newStars}개 · 영혼석 +${rw.newStars * 30}</p>` : ''}
    ${lvUp ? `<p class="lvup">묘지기 Lv ${rw.lvBefore} → <b>${rw.lvAfter}</b></p>` : ''}
    <div class="btns"><button id="again">다시 도전</button><button id="toLobby" class="big">${evo ? '계속' : '로비로'}</button></div></div>`;
  box.hidden = false;
  $('again').onclick = () => { if (evo) { playEvolve(rw, () => startBattle(r.region, r.diff)); } else startBattle(r.region, r.diff); };
  $('toLobby').onclick = () => { if (evo) playEvolve(rw, toLobby); else toLobby(); };
}
function playEvolve(rw, then) {
  $('result').hidden = true; $('panel').hidden = true;
  scene = new EvolveScene(NECRO[rw.stageBefore], NECRO[rw.stageAfter], NECRO_STAGES[rw.stageAfter]);
  scene.onDone = then;
  setMode('cine'); bgm('gacha');
}

// ── 연출 진행: 누르면 다음 장면, 건너뛰기는 이름표까지 ──
function advanceCine() { if (!scene || !scene.skip) return; if (scene.atPlate) scene.done = true; }
$('cineSkip').onclick = (e) => { e.stopPropagation(); if (scene && scene.skip) { if (scene instanceof Grave10Scene && !scene.full) scene.done = true; else scene.skip(); } };

// ═════════ 루프 ═════════
let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  if (scene) {
    scene.update(dt);
    if (scene.done && scene.onDone) { const f = scene.onDone; scene.onDone = null; f(); }
    if (mode !== 'battle') {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#07060f'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(1, 0, 0, 1, view.ox, view.oy); ctx.imageSmoothingEnabled = false;
      scene.draw(ctx, { S: view.S, cx: 0, cy: 0 });
      if (mode === 'cine') $('cineTap').classList.toggle('show', !!scene.atPlate);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0c060a'; ctx.fillRect(0, 0, cv.width, cv.height);
      scene.draw(ctx);
    }
  }
  requestAnimationFrame(loop);
}

// ── 버튼 ──
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { unlockAudio(); sfx('ui'); openPanel(b.dataset.go); };
$('panelClose').onclick = () => { sfx('ui'); closePanel(); };
$('auto').onclick = (e) => { auto = !auto; e.target.classList.toggle('on', auto); };
$('speed').onclick = (e) => { const s = save.opts.speed; save.opts.speed = s === 1 ? 2 : 1; persist(); e.target.textContent = '×' + save.opts.speed; if (battle) battle.speed = save.opts.speed; };
$('retreat').onclick = () => { if (battle && battle.state === 'fight' && confirm('후퇴할까요? 이번 전투 보상은 패배로 처리돼요.')) { battle.o.onEnd = null; battle.end(false); showResult(battle.result); } };
$('soundBtn').onclick = (e) => { unlockAudio(); audio.on = !audio.on; save.opts.mute = !audio.on; persist(); e.target.textContent = audio.on ? '소리 켬' : '소리 끔'; bgm(audio.on ? (mode === 'battle' ? 'battle' : 'lobby') : null); };
// 첫 입력에서 오디오를 깨우고 로비 음악을 튼다(브라우저 자동 재생 정책)
addEventListener('pointerdown', () => { if (!bgm._started && audio.on) { bgm._started = true; unlockAudio(); bgm(mode === 'battle' ? 'battle' : mode === 'cine' ? 'gacha' : 'lobby'); } }, { once: false });

// ═════════ 부팅 ═════════
(async () => {
  setMode('boot');
  if (save.opts.mute) { audio.on = false; $('soundBtn').textContent = '소리 끔'; }
  if (document.fonts) await Promise.all(['8px Galmuri7', '10px Galmuri9', '12px Galmuri11'].map((f) => document.fonts.load(f).catch(() => {})));
  [Z, NECRO] = await Promise.all([loadZombies(), loadNecro(NECRO_STAGES)]);
  for (const rg of PLAYABLE) {
    bossSprites[rg.id] = await loadBoss('assets/bosses/' + rg.file, undefined, rg.flip);
    bgs[rg.id] = paintBackground(rg, rg.id.length * 7);
  }
  // 개발용 주소 매개변수: ?lv=46 묘지기 레벨, ?gems=9999 영혼석, ?go=frost:0 바로 전투, ?panel=codex
  const q = new URLSearchParams(location.search);
  if (q.get('lv')) { save.necro.lv = clamp(+q.get('lv'), 1, NECRO_MAX_LV); save.necro.xp = 0; }
  if (q.get('gems')) save.gems = +q.get('gems');
  toLobby();
  if (q.get('go')) { const [rid, d] = q.get('go').split(':'); startBattle(rid, +d || 0); }
  if (q.get('panel')) openPanel(q.get('panel'));
  window.__tmz = { save, startBattle, openPanel, doPull, playEvolve, get scene() { return scene; }, get battle() { return battle; } };
  requestAnimationFrame(loop);
})();
