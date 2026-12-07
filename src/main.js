// 망자의 군주: 타이틀 → 로비 → 출격/덱/도감/뽑기/묘지기 → 전투 → 결과(보상·진화). 화면 하나, 캔버스 하나.
// 캔버스에는 지금 장면(scene: 로비 / 전투 / 연출)이 그려지고, 메뉴와 HUD는 그 위의 HTML이다.
// 화면이 바뀔 때는 픽셀 아이리스(ui/fade.js)가 닫혔다 열리고, 테두리·아이콘은 ui/pixels.js가 코드로 그린다.
import { loadZombies, loadBoss, loadNecro, loadMinions } from './core/sprites.js';
import { WAVES, regionMinions, pickMinion } from './game/horde.js';
import { STAGES, stageReward, stagePower } from './data/stages.js';
import { MINION_BY_ID } from './data/minions.js';
import { Battle, paintBackground, FIELD, MAX_UNITS } from './game/battle.js';
import { Body } from './game/body.js';
import { unitStats } from './game/unit.js';
import { KITS } from './data/kits.js';
import { REGIONS, DIFFS, diffScale } from './data/bosses.js';
import { ROSTER, GRADES, GRADE_ORDER, ROLES, ELEMENTS, IMPLEMENTED_UPTO } from './data/roster.js';
import { NECRO_STAGES, NECRO_MAX_LV, necroStage, necroPower, necroXpNeed } from './data/necro.js';
import { unlockAudio, sfx, bgm, audio } from './core/audio.js';
import * as D from './core/draw.js';
import { clamp } from './core/math.js';
import {
  save, persist, PLAYABLE, LV_CAP, canLevel, doLevel, canAwaken, doAwaken, deckSlots, deckCards,
  stageKey, unlocked, unlockedStage, clearedStage, stageRec, regionTier, NECRO_UP, upCost, canUp, doUp, firstClearGems, applyResult, pull, PULL_COST, PULL10_COST, PITY, POOL_INFO, gradeRank, AWAKEN_COST,
} from './meta/save.js';
import { GraveScene, Grave10Scene, EvolveScene, paintNight, drawGrave, drawCandle, CANDLE } from './meta/cutscene.js';
import { installPixels } from './ui/pixels.js';
import { Fade } from './ui/fade.js';

installPixels();
const $ = (id) => document.getElementById(id);
const app = $('app'), cv = $('view'), ctx = cv.getContext('2d');
const view = { S: 4, cx: 0, cy: 0, ox: 0, oy: 0, F: 4, bx: 0, by: 0 };
const bufCv = document.createElement('canvas'), bufCtx = bufCv.getContext('2d'); // 전투를 정수 배율로 그려 두는 곳
const fade = new Fade($('fade'));
let Z, NECRO, MIN, bossSprites = {}, bgs = {};
let scene = null, mode = 'boot', battle = null, auto = false, lobbyScene = null;

// ── 화면 모드: data-show 속성으로 보일 것만 보인다 ──
function setMode(m) {
  mode = m; app.dataset.mode = m;
  for (const e of document.querySelectorAll('[data-show]')) {
    const s = e.dataset.show.split(' ');
    e.hidden = !(s.includes(m) || (s.includes('menu') && m === 'lobby'));
  }
  resize();
}
function resize() {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.floor(r.width * dpr)); cv.height = Math.max(1, Math.floor(r.height * dpr));
  if (mode === 'battle') {
    // 위 24px(하늘)은 잘려도 되는 여백으로 보고, 나머지 156px이 화면에 꽉 차게
    // 정수 배율만 쓰면 폰에서 전장이 손바닥만 해진다. 정수 배율로 따로 그린 뒤 화면에 꽉 차게(소수 배율로) 옮겨 그린다.
    const vis = FIELD.H - 24, F = Math.max(0.5, Math.min(cv.width / FIELD.W, cv.height / vis));
    view.S = Math.max(1, Math.ceil(F - 0.02));
    view.ox = 0; view.oy = -24 * view.S;
    if (bufCv.width !== FIELD.W * view.S || bufCv.height !== vis * view.S) { bufCv.width = FIELD.W * view.S; bufCv.height = vis * view.S; }
    view.F = F; view.bx = Math.floor((cv.width - FIELD.W * F) / 2); view.by = Math.floor((cv.height - vis * F) / 2);
  } else {
    // 로비와 연출은 320×180을 화면에 꽉 채운다(정수 배율, 넘치는 쪽은 잘림). 바닥이 아래에 붙도록.
    view.S = Math.max(1, Math.ceil(Math.max(cv.width / 320, cv.height / 180) - 0.15));
    view.ox = Math.floor((cv.width - 320 * view.S) / 2);
    view.oy = Math.min(0, Math.floor((cv.height - 180 * view.S) * (mode === 'cine' ? 0.5 : 0.75)));
    if (180 * view.S < cv.height) view.oy = Math.floor((cv.height - 180 * view.S) / 2);
  }
}
addEventListener('resize', resize);

function toast(msg) { const t = $('toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2000); }
function el(tag, cls, html) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
const fmt = (n) => Math.round(n).toLocaleString();
const ico = (name, cls = '') => `<i class="ico ${cls}" style="--i:var(--i-${name})"></i>`;
const pad3 = (n) => String(n).padStart(3, '0');
// 목록 항목이 차례로 떠오르게: 부모에 st-in, 자식마다 --i
function stagger(box) { box.classList.add('st-in'); [...box.children].forEach((c, i) => c.style.setProperty('--i', i)); return box; }
// 숫자가 목표값까지 굴러간다
function countTo(e, v) {
  const from = +(e.dataset.v ?? v); e.dataset.v = v;
  if (from === v) { e.textContent = fmt(v); return; }
  e.parentElement.classList.remove('bump'); void e.offsetWidth; e.parentElement.classList.add('bump');
  const t0 = performance.now(), dur = 600;
  const step = (now) => { const k = Math.min(1, (now - t0) / dur), q = 1 - (1 - k) ** 3; e.textContent = fmt(from + (v - from) * q); if (k < 1 && e.dataset.v == v) requestAnimationFrame(step); };
  requestAnimationFrame(step);
}

// 좀비 초상(캔버스). mode: 'color' | 'sil'(아직 못 깨운 것) | 'seal'(봉인)
function portrait(no, m = 'color') {
  const s = Z.byNo[no], c = document.createElement('canvas');
  c.width = s.frameWidth; c.height = s.frameHeight;
  const g = c.getContext('2d'); g.drawImage(s.frames[0].img, 0, 0);
  if (m !== 'color') { g.globalCompositeOperation = 'source-in'; g.fillStyle = m === 'seal' ? '#1d1520' : '#3d3242'; g.fillRect(0, 0, c.width, c.height); }
  c.className = 'pix'; return c;
}
function necroPortrait(i, sil = false) {
  const s = NECRO[i], c = document.createElement('canvas'); c.width = s.frameWidth; c.height = s.frameHeight;
  const g = c.getContext('2d'); g.drawImage(s.frames[0].img, 0, 0);
  if (sil) { g.globalCompositeOperation = 'source-in'; g.fillStyle = '#3d3242'; g.fillRect(0, 0, c.width, c.height); }
  c.className = 'pix'; return c;
}
// 묘지기 초상을 숨쉬는 애니메이션으로(명판·HUD)
function paintNecroPic(canvas, t) {
  const st = necroStage(save.necro.lv), s = NECRO[st], a = s.animations.idle;
  let ms = (t * 1000) % a.ms.reduce((p, c) => p + c, 0), i = 0; while (ms > a.ms[i]) { ms -= a.ms[i]; i++; }
  if (canvas.width !== s.frameWidth) { canvas.width = s.frameWidth; canvas.height = s.frameHeight; }
  const g = canvas.getContext('2d'); g.clearRect(0, 0, canvas.width, canvas.height); g.drawImage(s.frames[a.frames[Math.min(i, a.frames.length - 1)]].img, 0, 0);
}

// ── 자원·명판·비석 부제 ──
// 아직 안 깬 가장 앞 칸(지역·난이도·구역)
function nextStage() {
  for (const rg of PLAYABLE) for (let d = 0; d < DIFFS.length; d++) for (let s = 0; s <= STAGES; s++) if (unlockedStage(rg.id, d, s) && !stageRec(rg.id, d, s)?.clears) return [rg, d, s];
  return [PLAYABLE.find((r) => r.id === save.lastRegion) || PLAYABLE[0], save.lastDiff, save.lastStage ?? 0];
}
const stageLabel = (s) => (s >= STAGES ? '보스' : `${s + 1}구역`);
// 잡몹 초상(첫 프레임, 원본 방향)
function minionPic(id, scale = 3) {
  const sp = MIN.byId[id], c = document.createElement('canvas'); c.width = sp.frameWidth; c.height = sp.frameHeight; c.className = 'pix';
  c.getContext('2d').drawImage(sp.frames[0].img, 0, 0); c.style.width = sp.frameWidth * scale + 'px'; c.style.height = sp.frameHeight * scale + 'px'; c.title = sp.name; return c;
}
function stageMinions(rg, s) { const pool = regionMinions(rg), ids = []; WAVES[s].forEach((w, wi) => [...w].forEach((c, i) => { const id = pickMinion(pool, c, s, wi, i); if (!ids.includes(id)) ids.push(id); })); return ids; }
function refreshTop() {
  countTo($('gems'), save.gems); countTo($('dust'), save.dust);
  const n = save.necro, st = NECRO_STAGES[necroStage(n.lv)];
  $('necroLv').textContent = n.lv; $('necroStageName').textContent = st.name; $('necroStageName').style.color = st.glow;
  $('necroXp').style.width = (n.lv >= NECRO_MAX_LV ? 100 : (n.xp / necroXpNeed(n.lv)) * 100) + '%';
  $('necroXpText').textContent = n.lv >= NECRO_MAX_LV ? '최고 레벨' : `${fmt(n.xp)} / ${fmt(necroXpNeed(n.lv))}`;
  const total = PLAYABLE.length * DIFFS.length;
  $('sunInfo').innerHTML = Array.from({ length: total }, (_, i) => ico(i < save.sun ? 'sun' : 'sunOff')).join('') + `<small>해 조각 ${save.sun} / ${total}</small>`;
  // 비석 부제와 알림 배지
  const [rg, d, ns] = nextStage();
  $('subSortie').textContent = `${rg.name} ${DIFFS[d]} ${stageLabel(ns)}`;
  $('subGacha').textContent = save.gems >= PULL10_COST ? '10회 가능' : save.gems >= PULL_COST ? `${Math.floor(save.gems / PULL_COST)}회 가능` : `전설까지 ${PITY - save.pity}`;
  $('subDeck').textContent = `${Math.min(save.deck.length, deckSlots())} / ${deckSlots()}칸`;
  $('subCodex').textContent = `${Object.keys(save.owned).length} / 200`;
  $('subNecro').textContent = `술법 ${necroStage(n.lv) + 1}개`;
  const canAw = Object.entries(save.owned).filter(([no, o]) => o.star < 5 && o.shards >= AWAKEN_COST[o.star]).length;
  badge('codex', canAw); badge('gacha', save.gems >= PULL10_COST ? '!' : 0);
}
function badge(go, v) {
  const b = document.querySelector(`[data-go="${go}"]`); let e = b.querySelector('.badge');
  if (!v) { if (e) e.remove(); return; }
  if (!e) { e = el('span', 'badge'); b.append(e); } e.textContent = v;
}

// ═════════ 로비 장면: 밤 묘지 야영지. 묘지기와 덱 좀비들이 서성이고, 앞 땅에 비석(메뉴)이 선다 ═════════
const HZ = 100; // 로비 지평선: 땅을 넓게 깔아 비석 메뉴가 설 자리를 만든다
class LobbyScene {
  constructor() {
    this.bg = paintNight(5, false, HZ); this.t = 0;
    const st = necroStage(save.necro.lv);
    this.necro = new Body(NECRO[st], 160, 113); this.necro.facing = 1; this.necroSt = NECRO_STAGES[st];
    this.mobs = deckCards().map((c, i, a) => {
      const ang = Math.PI * (0.12 + 0.76 * (a.length === 1 ? 0.5 : i / (a.length - 1)));
      const hx = 160 - Math.cos(ang) * 40, hy = 116 - Math.sin(ang) * 4 + (i % 2) * 3;
      const b = new Body(Z.byNo[c.no], hx, hy); b.facing = hx < 160 ? 1 : -1;
      return { b, hx, hy, tx: hx, ty: hy, wait: Math.random() * 3 };
    });
    this.wisps = Array.from({ length: 16 }, () => ({ x: Math.random() * 320, y: 70 + Math.random() * 90, p: Math.random() * 6, s: 0.4 + Math.random() * 0.6 }));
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
    // 인물은 두 배로 키워 그린다(배경은 그대로). (160, 113)이 화면의 (160, 113)에 오도록 카메라를 맞춘다.
    const z = { S: v.S * 2, cx: 80, cy: 56.5 };
    const n = this.necro, tip = NECRO[necroStage(save.necro.lv)].tip;
    D.glow(ctx, z, 160, 110, 30, this.necroSt.glow, 0.12 + 0.02 * Math.sin(this.t * 3));
    D.ellipse(ctx, z, 160, 115, 32, 4, this.necroSt.glow, 0.06);
    const all = [...this.mobs.map((m) => m.b), n].sort((a, b) => a.y - b.y);
    for (const b of all) b.draw(ctx, z);
    D.glow(ctx, z, n.x + tip[0], n.y - n.z + tip[1], 3, this.necroSt.glow, 0.4);
    for (const w of this.wisps) { const a = 0.4 + 0.4 * Math.sin(w.p * 3); D.glow(ctx, v, w.x, w.y, 3, '#9ae64a', a * 0.5); D.rect(ctx, v, w.x, w.y, 1, 1, '#d8ffb0', a); }
  }
}
function lobby() { if (!lobbyScene) lobbyScene = new LobbyScene(); return lobbyScene; }

// 화면 바꾸기: 안개가 덮인 동안 바꾼다
function swap(fn) { if (fade.busy) return; fade.go(fn); }
function toLobby() {
  closePanel(true); battle = null; $('result').hidden = true;
  lobbyScene = null; scene = lobby(); setMode('lobby'); refreshTop(); bgm('lobby');
}

// ═════════ 패널 ═════════
let panelKind = null;
const PANEL_ICO = { sortie: 'sword', deck: 'cards', codex: 'book', gacha: 'grave', necro: 'lantern' };
function openPanel(kind) {
  const p = $('panel'), fresh = p.hidden || panelKind !== kind;
  panelKind = kind; p.hidden = false; p.classList.remove('out'); p.dataset.kind = kind;
  if (fresh) { p.style.animation = 'none'; void p.offsetWidth; p.style.animation = ''; }
  $('panelIco').style.setProperty('--i', `var(--i-${PANEL_ICO[kind]})`);
  ({ sortie: drawSortie, deck: drawDeck, codex: drawCodex, gacha: drawGacha, necro: drawNecro })[kind](fresh);
}
function closePanel(instant) {
  const p = $('panel'); if (p.hidden) return;
  panelKind = null; altar = null;
  const done = () => { p.hidden = true; p.classList.remove('out'); if (mode === 'lobby') { lobbyScene = null; scene = lobby(); refreshTop(); } };
  if (instant) { done(); return; }
  p.classList.add('out'); setTimeout(done, 190);
}
function head(title, sub = '') { $('panelTitle').textContent = title; $('panelSub').innerHTML = sub; const b = $('panelBody'); b.innerHTML = ''; return b; }

// ── 출격 ──
let pick = { region: save.lastRegion, diff: save.lastDiff, stage: save.lastStage ?? 0 };
// 그 지역·난이도에서 아직 안 깬 첫 구역(다 깼으면 보스)
function firstOpen(rid, d) { for (let s = 0; s <= STAGES; s++) if (unlockedStage(rid, d, s) && !stageRec(rid, d, s)?.clears) return s; return STAGES; }
function drawSortie(fresh) {
  const body = head('출격', '지역과 난이도를 골라요');
  const wrap = el('div', 'sortie');
  const list = el('div', 'regions-list');
  for (const rg of REGIONS) {
    const open = !rg.locked && unlocked(rg.id, 0);
    const b = el('button', 'region-card' + (rg.id === pick.region ? ' on' : ''));
    b.disabled = !open; if (rg.sky) b.style.setProperty('--rc', rg.sky[3]);
    const stars = rg.locked ? 0 : DIFFS.reduce((a, _, d) => a + (save.stages[stageKey(rg.id, d)]?.stars || 0), 0);
    b.innerHTML = `<b>${rg.name}</b><small>${rg.bossName}</small><span class="st">${rg.locked ? '봉인' : open ? `★ ${stars}/15` : '잠김'}</span>`;
    b.title = rg.locked ? '다음 업데이트에서 열려요' : open ? '' : '앞 지역 Ⅰ을 깨면 열려요';
    b.onclick = () => { pick.region = rg.id; if (!unlocked(rg.id, pick.diff)) pick.diff = 0; pick.stage = firstOpen(rg.id, pick.diff); sfx('ui'); drawSortie(false); };
    list.append(b);
  }
  if (fresh) stagger(list);
  const rg = REGIONS.find((r) => r.id === pick.region) || PLAYABLE[0];
  if (!unlockedStage(rg.id, pick.diff, pick.stage)) pick.stage = firstOpen(rg.id, pick.diff);
  const isBoss = pick.stage >= STAGES, rw = stageReward(regionTier(rg.id), pick.stage, pick.diff);
  const info = el('div', 'region-info');
  const sc = diffScale(pick.diff), rec = stageRec(rg.id, pick.diff, pick.stage);
  // 지역 그림: 그 지역 전장 배경 위에 보스가 숨쉰다
  const ban = el('div', 'r-banner');
  const bg = document.createElement('canvas'); bg.width = 320; bg.height = 120; bg.getContext('2d').drawImage(bgs[rg.id], 0, -50); ban.append(bg);
  if (isBoss) { const bsp = bossSprites[rg.id], bc = document.createElement('canvas'); bc.width = bsp.img.width; bc.height = bsp.img.height; bc.getContext('2d').drawImage(bsp.img, 0, 0); bc.className = 'boss pix'; ban.append(bc); }
  else { const row = el('div', 'mobs'); stageMinions(rg, pick.stage).forEach((id, i) => { const c = minionPic(id, 4); c.style.setProperty('--i', i); row.append(c); }); ban.append(row); }
  ban.append(el('h3', '', isBoss ? `${rg.bossName}<small>${rg.name} · 보스</small>` : `${rg.name} ${pick.stage + 1}구역<small>${rg.bossName}의 졸개들</small>`));
  info.append(ban);
  info.append(el('p', 'lore', rg.lore));
  info.append(el('p', 'weak', `약점 <b>${rg.weak.map((e) => `<i style="color:${ELEMENTS[e].color}">${ELEMENTS[e].name}</i>`).join(' ')}</b> · 내성 <b>${rg.resist.map((e) => `<i style="color:${ELEMENTS[e].color}">${ELEMENTS[e].name}</i>`).join(' ')}</b>`));
  const diffs = el('div', 'diffs');
  DIFFS.forEach((nm, d) => {
    const s = save.stages[stageKey(rg.id, d)]?.stars || 0, ok = unlocked(rg.id, d);
    const b = el('button', 'btn diff' + (d === pick.diff ? ' on' : ''), `<b>${nm}</b><span>${'★'.repeat(s)}${'☆'.repeat(3 - s)}</span>`);
    b.disabled = !ok; b.title = ok ? '' : '앞 난이도를 깨면 열려요';
    b.onclick = () => { pick.diff = d; pick.stage = firstOpen(rg.id, d); sfx('ui'); drawSortie(false); };
    diffs.append(b);
  });
  info.append(diffs);
  // 구역 길: 1 → 2 → 3 → 4 → 5 → 보스
  const path = el('div', 'stage-path');
  for (let s2 = 0; s2 <= STAGES; s2++) {
    const ok = unlockedStage(rg.id, pick.diff, s2), r2 = stageRec(rg.id, pick.diff, s2), st2 = r2?.stars || 0;
    const b = el('button', 'node' + (s2 >= STAGES ? ' boss' : '') + (s2 === pick.stage ? ' on' : '') + (st2 ? ' done' : ''), `<b>${s2 >= STAGES ? '보스' : s2 + 1}</b><span>${ok ? '★'.repeat(st2) + '☆'.repeat(3 - st2) : '잠김'}</span>`);
    b.disabled = !ok; b.title = ok ? '' : '앞 구역을 깨면 열려요';
    b.onclick = () => { pick.stage = s2; sfx('ui'); drawSortie(false); };
    path.append(b);
  }
  info.append(path);
  const P = stagePower(regionTier(rg.id), pick.stage) * (isBoss ? sc.hp : (1 + 0.75 * pick.diff));
  info.append(el('dl', 'stage-dl', `${isBoss ? `<dt>보스 체력</dt><dd>${fmt(Math.round(rg.hp * sc.hp))}</dd><dt>보스 공격</dt><dd>×${sc.atk.toFixed(2)}</dd>` : `<dt>권장 전력</dt><dd>${P.toFixed(1)} <small class="dim">(시작 덱 = 1)</small></dd><dt>무리</dt><dd>${WAVES[pick.stage].length}번 몰려와요</dd>`}
    <dt>첫 클리어</dt><dd>${rec?.clears ? '받음' : `<s>영혼석 ${rw.first}${isBoss ? ' · 해 조각' : ''}</s>`}</dd>
    <dt>반복 보상</dt><dd>뼛가루 약 ${fmt(rw.dust)} · 영혼석 ${rw.gems} · 경험치 ${rw.xp}</dd><dt>최고 기록</dt><dd>${rec?.best ? rec.best + '초' : '-'}</dd>
    <dt>별 조건</dt><dd>클리어, 90초 안에, 묘지기 체력 50% 이상</dd>`));
  const dk = el('div', 'deck-mini'); for (const c of deckCards()) { const p = el('span', 'mini'); p.style.setProperty('--g', GRADES[ROSTER[c.no][0]].color); p.append(portrait(c.no)); p.title = Z.byNo[c.no].name; dk.append(p); }
  const go = el('button', 'btn lit xl go', '출격'); go.onclick = () => startBattle(rg.id, pick.diff, pick.stage);
  const edit = el('button', 'btn', '덱 편성'); edit.onclick = () => openPanel('deck');
  const row = el('div', 'go-row'); row.append(dk, edit, go); info.append(row);
  wrap.append(list, info); body.append(wrap);
}

// ── 덱 ──
function drawDeck(fresh) {
  const slots = deckSlots();
  save.deck = save.deck.filter((no) => save.owned[no]).slice(0, slots);
  const body = head('덱 편성', `<b>${save.deck.length}/${slots}</b>칸 · 늪과 화구의 Ⅰ을 깨면 한 칸씩 늘어나요`);
  const top = el('div', 'deck-slots');
  for (let i = 0; i < slots; i++) {
    const no = save.deck[i], s = el('button', 'slot' + (no ? ' filled' : ''));
    if (no) { s.style.setProperty('--g', GRADES[ROSTER[no][0]].color); s.append(portrait(no)); s.append(el('small', '', Z.byNo[no].name)); s.onclick = () => { save.deck.splice(i, 1); persist(); sfx('ui'); drawDeck(false); }; s.title = '눌러서 빼기'; }
    else s.append(el('small', 'empty', '빈 무덤'));
    top.append(s);
  }
  body.append(top);
  const grid = cardGrid(ownedSorted(), (no) => {
    const i = save.deck.indexOf(no);
    if (i >= 0) save.deck.splice(i, 1);
    else if (save.deck.length < slots) save.deck.push(no);
    else { sfx('deny'); toast('덱이 꽉 찼어요. 위에서 하나 빼 주세요'); return; }
    persist(); sfx('ui'); drawDeck(false);
  }, (no) => save.deck.includes(no));
  body.append(fresh ? stagger(grid) : grid);
}
function ownedSorted() { return Object.keys(save.owned).map(Number).sort((a, b) => gradeRank(ROSTER[b][0]) - gradeRank(ROSTER[a][0]) || a - b); }
function cardGrid(nos, onClick, isOn) {
  const g = el('div', 'zgrid');
  for (const no of nos) {
    const r = ROSTER[no], o = save.owned[no], b = el('button', 'zc' + (isOn && isOn(no) ? ' in' : '') + ('LM'.includes(r[0]) ? ' foil' : ''));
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
function drawCodex(fresh) {
  const own = Object.keys(save.owned).length;
  const scroll = $('panelBody').querySelector('.cgrid')?.scrollTop || 0;
  const body = head('도감', `깨운 좀비 <b>${own}</b> / 200${IMPLEMENTED_UPTO < 200 ? " · 봉인된 좀비는 업데이트마다 풀려요" : " · 무덤 깨우기에서 모두 만날 수 있어요"}`);
  const wrap = el('div', 'codex');
  const left = el('div', 'codex-left');
  const tabs = el('div', 'tabs');
  for (const [k, nm] of [['all', '전체'], ['own', '보유'], ...GRADE_ORDER.map((g) => [g, GRADES[g].name])]) {
    const b = el('button', 'btn sm' + (codexFilter === k ? ' on' : ''), nm); b.onclick = () => { codexFilter = k; sfx('ui'); drawCodex(true); }; tabs.append(b);
  }
  left.append(tabs);
  const grid = el('div', 'cgrid');
  for (let no = 1; no <= 200; no++) {
    const r = ROSTER[no], o = save.owned[no];
    if (codexFilter === 'own' && !o) continue;
    if (GRADES[codexFilter] && (!r || r[0] !== codexFilter)) continue;
    const sealed = no > IMPLEMENTED_UPTO, b = el('button', 'cc' + (no === codexSel ? ' on' : '') + (sealed ? ' seal' : o ? '' : ' sil') + (o && 'LM'.includes(r[0]) ? ' foil' : ''));
    if (r) b.style.setProperty('--g', GRADES[r[0]].color);
    b.append(portrait(no, sealed ? 'seal' : o ? 'color' : 'sil'));
    b.append(el('span', 'no', pad3(no)));
    if (o && o.star < 5 && o.shards >= AWAKEN_COST[o.star]) b.append(el('span', 'up', '▲'));
    b.title = sealed ? '봉인' : o ? Z.byNo[no].name : '아직 못 깨움';
    b.onclick = () => { codexSel = no; sfx('ui'); drawCodex(false); };
    grid.append(b);
  }
  left.append(fresh ? stagger(grid) : grid);
  wrap.append(left, codexDetail(codexSel));
  body.append(wrap);
  if (!fresh) grid.scrollTop = scroll;
  else requestAnimationFrame(() => { const on = grid.querySelector('.on'); if (on) on.scrollIntoView({ block: 'nearest' }); });
}
function codexDetail(no) {
  const r = ROSTER[no], z = Z.byNo[no], o = save.owned[no], sealed = no > IMPLEMENTED_UPTO;
  const d = el('div', 'codex-detail');
  const pic = el('div', 'big-pic'); if (r) pic.style.setProperty('--g', GRADES[r[0]].color); pic.append(portrait(no, sealed ? 'seal' : o ? 'color' : 'sil')); d.append(pic);
  if (sealed) {
    d.append(el('h3', '', `봉인된 무덤 <small>No.${pad3(no)}</small>`));
    d.append(el('p', 'dim', r ? `${GRADES[r[0]].name} ${ROLES[r[1]].name}. 아직 무덤 깊이 잠들어 있어요. 다음 업데이트에서 깨울 수 있어요.` : '아직 무덤 깊이 잠들어 있어요.'));
    return d;
  }
  const g = GRADES[r[0]];
  d.append(el('h3', '', `<span style="color:${g.color}">${z.name}</span> <small>No.${pad3(no)}</small>`));
  d.append(el('p', 'tags', `<i style="color:${g.color};box-shadow:inset 0 0 0 1px ${g.color}">${g.name}</i><i>${ROLES[r[1]].name}</i><i style="color:${ELEMENTS[r[2]].color}">${ELEMENTS[r[2]].name}</i><i>${z.category}</i><i>마나 ${r[3]} · 쿨 ${r[4]}초</i>`));
  d.append(el('p', 'desc', z.description || ''));
  d.append(el('div', 'skill', `<b>공격 · ${r[5]}</b><p>${r[6]}</p><b>스킬 · ${r[7]}</b><p>${r[8]}</p>`));
  if (!o) { d.append(el('p', 'dim', '아직 깨우지 못했어요. 무덤 깨우기에서 만날 수 있어요.')); return d; }
  const s = unitStats(no, o.lv, o.star, KITS[no] || {}), nx = o.lv < LV_CAP(o.star) ? unitStats(no, o.lv + 1, o.star, KITS[no] || {}) : null;
  d.append(el('dl', 'stats', `<dt>별</dt><dd class="stars-big">${'★'.repeat(o.star)}<i>${'★'.repeat(5 - o.star)}</i></dd><dt>레벨</dt><dd>${o.lv} / ${LV_CAP(o.star)}</dd>
    <dt>체력</dt><dd>${fmt(s.hp)}${nx ? ` <s>→ ${fmt(nx.hp)}</s>` : ''}</dd><dt>공격</dt><dd>${s.atk.toFixed(1)}${nx ? ` <s>→ ${nx.atk.toFixed(1)}</s>` : ''}</dd>
    <dt>공격 간격</dt><dd>${s.aspd.toFixed(2)}초</dd><dt>사거리</dt><dd>${s.range ? s.range : '근접'}</dd><dt>혼백 조각</dt><dd>${o.shards}</dd>`));
  const row = el('div', 'up-row');
  const cl = canLevel(no), lb = el('button', 'btn lit lvup', cl.cost ? `레벨 업<small>${ico('bone')} ${fmt(cl.cost)}</small>` : `레벨 업<small>${cl.why}</small>`);
  lb.disabled = !cl.ok; lb.onclick = () => { if (doLevel(no)) { sfx('buff'); refreshTop(); drawCodex(false); flashEl('.big-pic'); } };
  const ca = canAwaken(no), ab = el('button', 'btn gold awaken', o.star >= 5 ? '각성<small>최대</small>' : `각성 ${o.star}→${o.star + 1}성<small>조각 ${o.shards}/${ca.cost}</small>`);
  ab.disabled = !ca.ok; ab.onclick = () => { if (doAwaken(no)) { sfx('bigreveal'); toast(`${z.name} ${o.star}성 각성! 능력치 +15%, 레벨 상한 ${LV_CAP(o.star)}`); refreshTop(); drawCodex(false); flashEl('.big-pic'); } };
  row.append(lb, ab); d.append(row);
  const inDeck = save.deck.includes(no), db = el('button', 'btn', inDeck ? '덱에서 빼기' : '덱에 넣기');
  db.onclick = () => { if (inDeck) save.deck.splice(save.deck.indexOf(no), 1); else if (save.deck.length < deckSlots()) save.deck.push(no); else { toast('덱이 꽉 찼어요'); return; } persist(); sfx('ui'); refreshTop(); drawCodex(false); };
  d.append(db);
  return d;
}
// 강화 순간 그림 칸이 하얗게 번쩍인다
function flashEl(sel) { const e = $('panelBody').querySelector(sel); if (!e) return; e.animate([{ filter: 'brightness(2.2)' }, { filter: 'brightness(1)' }], { duration: 380, easing: 'ease-out' }); }

// ── 뽑기: 왼쪽은 촛불이 일렁이는 무덤 제단, 오른쪽은 확률과 천장 ──
let altar = null;
function drawGacha() {
  const body = head('무덤 깨우기', `영혼석으로 잠든 좀비를 깨워요`);
  const w = el('div', 'gacha');
  const alt = el('div', 'g-altar'); const ac = document.createElement('canvas'); ac.width = 320; ac.height = 180; alt.append(ac);
  altar = { c: ac, bg: paintNight(11, false, 118), t: 0 };
  const btns = el('div', 'g-btns');
  const b1 = el('button', 'btn pull', `1회 깨우기<small>${ico('gem')} ${PULL_COST}</small>`), b10 = el('button', 'btn lit pull', `10회 깨우기<small>${ico('gem')} ${PULL10_COST} · 영웅 이상 1 확정</small>`);
  b1.disabled = save.gems < PULL_COST; b10.disabled = save.gems < PULL10_COST;
  b1.onclick = () => doPull(1); b10.onclick = () => doPull(10);
  btns.append(b1, b10); alt.append(btns);
  const rates = GRADE_ORDER.slice().reverse().map((g) => `<li style="color:${GRADES[g].color}"><i style="background:${CANDLE[g]}"></i><span>${GRADES[g].name}</span><b>${Math.round(GRADES[g].rate * 100)}%</b><small>${(POOL_INFO[g] || []).length}종</small></li>`).join('');
  const side = el('div', 'g-side', `<p>혼불을 떨어뜨리면 무덤가 촛불이 켜져요. <b style="color:var(--soul2)">불꽃 색이 등급을 귀띔하고</b>, 높은 등급일수록 촛불이 많이 켜져요.</p>
    <ul class="rates">${rates}</ul>
    <div class="dim small">전설 천장까지 <b class="gold">${PITY - save.pity}</b>회</div><div class="pity"><i style="width:${(save.pity / PITY) * 100}%"></i></div>
    <p class="dim small" style="margin-top:10px">이미 있는 좀비는 혼백 조각으로 바뀌어요(일반 5, 희귀 8, 영웅 12, 전설 20, 신화 30). 지금까지 ${save.pulls}회 깨웠어요.</p>`);
  w.append(alt, side); body.append(w);
}
function drawAltar(dt) {
  if (!altar || !altar.c.isConnected) { altar = null; return; }
  altar.t += dt; const g = altar.c.getContext('2d'), v = { S: 1, cx: 0, cy: 0 }, t = altar.t;
  g.imageSmoothingEnabled = false; g.drawImage(altar.bg, 0, 0);
  drawGrave(g, v, 160, 130, 1.6, { lift: 0 });
  const cols = ['#9ab89a', '#5aa0ff', '#b77cf0', '#f2c14e', '#ff3a4a'];
  [[-40, 133], [40, 133], [-56, 138], [56, 138], [-28, 141], [28, 141]].forEach(([dx, y], i) => drawCandle(g, v, 160 + dx, y, cols[Math.floor(t * 0.5 + i) % 5], 1, t, i));
  // 무덤 위로 혼불 하나가 맴돈다
  const wx = 160 + Math.sin(t * 1.3) * 18, wy = 90 + Math.sin(t * 2.1) * 5;
  D.glow(g, v, wx, wy, 10, '#9ae64a', 0.6); D.disc(g, v, wx, wy, 2, '#d8ffb0');
}
let lastPull = null;
function doPull(n) {
  unlockAudio();
  if (save.gems < (n === 10 ? PULL10_COST : PULL_COST)) { sfx('deny'); toast('영혼석이 모자라요'); return; }
  swap(() => {
    const res = pull(n); lastPull = res; refreshTop(); closePanel(true);
    const nsp = NECRO[necroStage(save.necro.lv)];
    scene = n === 10 ? new Grave10Scene(res, Z, nsp) : new GraveScene(res[0], Z, nsp);
    scene.onDone = () => swap(() => showPullSummary(res));
    setMode('cine'); bgm('gacha');
  });
}
function showPullSummary(res) {
  setMode('lobby'); lobbyScene = null; scene = lobby(); bgm('lobby'); refreshTop();
  openPanel('gacha');
  const box = el('div', 'pull-sum');
  box.append(el('h4', '', res.length === 10 ? '깨어난 열 마리' : '깨어난 좀비'));
  const g = el('div', 'zgrid');
  for (const r of res) {
    const b = el('div', 'zc' + (r.isNew ? ' new' : '') + ('LM'.includes(r.grade) ? ' foil' : '')); b.style.setProperty('--g', GRADES[r.grade].color);
    b.append(portrait(r.no)); b.append(el('div', 'n', Z.byNo[r.no].name));
    b.append(el('div', 'm', r.isNew ? '<b class="newtag">NEW</b> ' + GRADES[r.grade].name : `${GRADES[r.grade].name} · 혼백 조각 +${r.shards}`));
    g.append(b);
  }
  box.append(stagger(g)); $('panelBody').prepend(box);
}

// ── 묘지기 ──
function drawNecro(fresh) {
  const n = save.necro, cur = necroStage(n.lv), p = necroPower(n.lv);
  const body = head('묘지기', `Lv <b>${n.lv}</b> / ${NECRO_MAX_LV} · 다음 레벨까지 ${n.lv >= NECRO_MAX_LV ? '-' : fmt(necroXpNeed(n.lv) - n.xp)} 경험치`);
  body.append(el('p', 'dim', '전투 경험치로 레벨이 올라요. 모습은 몇십 레벨에 한 번씩만 바뀌고, 바뀔 때마다 새 술법이 더해져요. 앞 술법도 그대로 남아요.'));
  // 강화: 뼛가루로 사는 영구 능력치
  body.append(el('h4', 'up-head', `강화 <small>뼛가루 ${fmt(save.dust)}</small>`));
  const ups = el('div', 'necro-ups');
  for (const [k, d] of Object.entries(NECRO_UP)) {
    const l = save.necro.up[k] || 0, c = canUp(k), row = el('div', 'up-row');
    row.append(el('div', 'ut', `<b>${d.name}</b><small>${d.desc}</small>`));
    row.append(el('div', 'pips', Array.from({ length: d.max }, (_, i) => `<i class="${i < l ? 'on' : ''}"></i>`).join('') + `<small>${d.fmt(l)}</small>`));
    const b = el('button', 'btn' + (c.ok ? ' lit' : ''), l >= d.max ? '최대' : `${ico('bone')} ${fmt(c.cost)}`);
    b.disabled = !c.ok; b.title = c.why || '';
    b.onclick = () => { if (doUp(k)) { sfx('buff'); toast(`${d.name} ${l + 1}단계`); refreshTop(); drawNecro(false); const r2 = $('panelBody').querySelectorAll('.up-row')[Object.keys(NECRO_UP).indexOf(k)]; if (r2) { r2.classList.remove('pop'); void r2.offsetWidth; r2.classList.add('pop'); } } };
    row.append(b); ups.append(row);
  }
  body.append(fresh ? stagger(ups) : ups);
  const lad = el('div', 'ladder');
  NECRO_STAGES.forEach((st, i) => {
    const got = i <= cur, c = el('div', 'rung' + (i === cur ? ' on' : '') + (got ? '' : ' locked'));
    c.style.setProperty('--c', st.glow);
    c.append(necroPortrait(i, !got));
    c.append(el('div', 'rt', `<b>${got ? st.name : '???'}</b><small>Lv ${st.lv}부터</small>`));
    c.append(el('div', 'rs', got ? `<b>${st.spell}</b>${st.desc}` : `Lv ${st.lv}에 드러나요`));
    lad.append(c);
  });
  body.append(fresh ? stagger(lad) : lad);
  body.append(el('dl', 'stats', `<dt>체력</dt><dd>${fmt(p.hp)}</dd><dt>마나 회복</dt><dd>+${Math.round((p.regen - 1) * 100)}%</dd><dt>불씨 위력</dt><dd>${p.spark.toFixed(0)}</dd>
    ${cur >= 1 ? `<dt>영혼탄</dt><dd>${p.bolt.toFixed(0)} ×2</dd>` : ''}${cur >= 2 ? `<dt>망령</dt><dd>${(p.wraith * 2).toFixed(0)}/초</dd>` : ''}${cur >= 3 ? `<dt>죽음의 파동</dt><dd>${p.wave.toFixed(0)}</dd>` : ''}`));
}

// ═════════ 전투 ═════════
function startBattle(rid, diff, stage = STAGES) {
  unlockAudio();
  if (!deckCards().length) { toast('덱이 비었어요'); openPanel('deck'); return; }
  swap(() => beginBattle(rid, diff, stage));
}
function beginBattle(rid, diff, stage = STAGES) {
  closePanel(true);
  const rg = REGIONS.find((r) => r.id === rid);
  battle = new Battle({
    region: rid, diff, sprites: Z, catalog: Z.list, bossSprite: bossSprites[rid], bgCanvas: bgs[rid],
    necroSprites: NECRO, necroLv: save.necro.lv, deck: deckCards(), stage, minions: MIN, up: save.necro.up,
    onEnd: (r) => setTimeout(() => showResult(r), 900),
  });
  battle.speed = save.opts.speed;
  $('speed').textContent = '×' + battle.speed;
  scene = { kind: 'battle', update: (dt) => { if (auto && battle.state === 'fight') for (let i = 0; i < battle.deck.length; i++) if (battle.canSummon(i) && Math.random() < 0.02) battle.summon(i, 30 + Math.random() * 40, 122 + Math.random() * 40); battle.update(dt); }, draw: drawBattle };
  setMode('battle'); $('result').hidden = true;
  buildCards();
  hudPrev = { hp: battle.boss.hp };
  const isBoss = stage >= STAGES, title = isBoss ? rg.bossName : `${rg.name} ${stage + 1}구역`;
  $('bossName').textContent = title; $('stageTag').textContent = `${rg.name} ${DIFFS[diff]} · ${stageLabel(stage)}`;
  $('necroPlateName').textContent = `${NECRO_STAGES[battle.necroStage].name} Lv ${save.necro.lv}`;
  banner(title, `${isBoss ? rg.name + ' ' + DIFFS[diff] : rg.bossName + '의 졸개들'} · 약점 ${rg.weak.map((e) => ELEMENTS[e].name).join(', ')} · 내성 ${rg.resist.map((e) => ELEMENTS[e].name).join(', ')}`);
  sfx(isBoss ? 'roar' : 'warn'); bgm('battle');
}
function drawBattle(ctx) {
  const B = battle, sh = B.shakeOffset(), g = bufCtx;
  g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#0d0810'; g.fillRect(0, 0, bufCv.width, bufCv.height);
  g.setTransform(1, 0, 0, 1, Math.round(view.ox + sh.x * view.S), Math.round(view.oy + sh.y * view.S));
  g.imageSmoothingEnabled = false;
  g.save(); g.beginPath(); g.rect(0, 0, FIELD.W * view.S, FIELD.H * view.S); g.clip();
  B.render(g, view); g.restore();
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = false;
  ctx.drawImage(bufCv, view.bx, view.by, Math.round(bufCv.width * view.F / view.S), Math.round(bufCv.height * view.F / view.S));
  hud();
}
function banner(t1, t2) {
  const b = $('banner'); b.innerHTML = '';
  b.append(el('div', 't1', t1), el('div', 't2', t2));
  b.classList.remove('show'); void b.offsetWidth; b.classList.add('show');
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
  const mb = $('manaBar'); mb.innerHTML = ''; for (let i = 0; i < battle.manaMax; i++) mb.append(document.createElement('i'));
  $('manaMax').textContent = '/' + battle.manaMax;
}
const ST_NAMES = { burn: ['화상', '#ff9a50'], poison: ['독', '#a8e64a'], bleed: ['출혈', '#ff5a6a'], chill: ['냉기', '#bfe8ff'], frozen: ['빙결', '#eafcff'], wet: ['젖음', '#9ad6ff'], rot: ['부패', '#8ac43a'], armor: ['방어 파괴', '#d4d4d6'], melt: ['용해', '#ffa030'], blind: ['실명', '#e8c890'], fear: ['공포', '#fffcf0'], vuln: ['취약', '#ff7a6a'], slow: ['둔화', '#9ad6ff'] };
let hudPrev = { hp: 0 }, hudT = 0;
function hud() {
  const B = battle, bs = B.boss, pct = (Math.max(0, bs.hp) / bs.maxHp) * 100;
  $('hpFill').style.width = pct + '%'; $('hpGhost').style.width = pct + '%';
  // 큰 한 방이 들어가면 보스 명판이 흔들린다
  if (hudPrev.hp - bs.hp > bs.maxHp * 0.012) { const p = $('bossPlate'); p.classList.remove('hit'); void p.offsetWidth; p.classList.add('hit'); }
  hudPrev.hp = bs.hp;
  $('shieldFill').style.width = bs.shieldMax ? (bs.shield / bs.maxHp) * 100 + '%' : '0%';
  $('hpText').textContent = `${fmt(Math.max(0, Math.ceil(bs.hp)))} / ${fmt(bs.maxHp)}`;
  $('bossPhase').textContent = bs.horde ? `무리 ${bs.wave + 1}/${bs.waves.length}` : bs.phase === 2 ? '2페이즈' : '';
  const gro = bs.groggyT > 0; $('stgFill').style.width = (gro ? 100 : (bs.stagger / bs.staggerMax) * 100) + '%'; $('stgFill').parentElement.classList.toggle('full', gro);
  const t = Math.max(0, B.time), tm = $('timer');
  tm.textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`; tm.classList.toggle('rage', t > 120);
  const chips = Object.entries(bs.st).filter(([k]) => ST_NAMES[k]).map(([k, s]) => `<span class="chip" style="color:${ST_NAMES[k][1]}">${ST_NAMES[k][0]}${s.n ? ' ' + s.n : ''}</span>`);
  if (gro) chips.unshift('<span class="chip" style="color:#d8ffb0">경직</span>');
  if (bs.coreT > 0) chips.unshift('<span class="chip" style="color:#ffe14a">핵 노출</span>');
  const ch = chips.join(''); if ($('chips')._h !== ch) { $('chips').innerHTML = ch; $('chips')._h = ch; }
  const nk = Math.min(100, (B.necro.hp / B.necro.maxHp) * 100), np = $('necroFill').closest('.necro-plate');
  $('necroFill').style.width = nk + '%'; $('necroGhost').style.width = nk + '%';
  $('necroText').textContent = `체력 ${Math.max(0, Math.ceil(B.necro.hp))} / ${Math.ceil(B.necro.maxHp)}`;
  if (hudPrev.nhp != null && B.necro.hp < hudPrev.nhp - 0.5) { np.classList.remove('hit'); void np.offsetWidth; np.classList.add('hit'); }
  hudPrev.nhp = B.necro.hp;
  np.classList.toggle('low', nk < 35 && B.state !== 'end'); document.body.classList.toggle('lowhp', nk < 35 && B.state === 'fight');
  hudT += 1 / 60; paintNecroPic($('necroPic'), hudT);
  const alive = B.units.filter((u) => !u.dead).length;
  const gs = Math.round(B.guardShare() * 100);
  const sy = (B.boss.horde ? '' : `<span class="chip guard" style="color:${gs ? '#b8f070' : '#ff5a5a'}" title="살아 있는 좀비가 묘지기 대신 공격을 막아 줍니다">수호 ${gs}%</span>`) + `<span class="chip" style="color:#b9a99a">좀비 ${alive}/${MAX_UNITS}</span>` + Object.entries(B.syn).map(([k, n]) => `<span class="chip" style="color:#f2c14e">${k} ${n}</span>`).join('');
  if ($('syn')._h !== sy) { $('syn').innerHTML = sy; $('syn')._h = sy; }
  $('manaNum').textContent = Math.floor(B.mana);
  [...$('manaBar').children].forEach((e, i) => { const f = clamp(B.mana - i); e.style.setProperty('--f', f * 100 + '%'); e.classList.toggle('full', f >= 1); });
  for (const [i, c] of B.deck.entries()) {
    if (!c.el) continue;
    c.cdEl.style.setProperty('--p', (c.cd / c.cdMax) * 100 + '%');
    c.cdnEl.textContent = c.cd > 0 ? Math.ceil(c.cd) : '';
    c.el.classList.toggle('poor', B.mana < c.cost);
    c.el.classList.toggle('ready', B.canSummon(i));
    c.el.classList.toggle('sel', B.selected === i);
    if (c._cd0 === 0 && c.cd > 0) { c.el.classList.remove('go'); void c.el.offsetWidth; c.el.classList.add('go'); } // 막 소환됐다
    c._cd0 = c.cd > 0 ? 1 : 0;
  }
}
function toWorld(e) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  return { x: ((e.clientX - r.left) * dpr - view.bx) / view.F, y: ((e.clientY - r.top) * dpr - view.by) / view.F + 24 };
}
cv.addEventListener('pointerdown', (e) => {
  unlockAudio();
  if (mode === 'cine') { advanceCine(); return; }
  if (mode === 'title') { enterGame(); return; }
  if (mode !== 'battle' || !battle || battle.selected < 0) return;
  const p = toWorld(e);
  if (battle.summon(battle.selected, p.x, p.y)) battle.selected = -1;
});
addEventListener('keydown', (e) => {
  if (mode === 'cine' && (e.key === ' ' || e.key === 'Enter')) { advanceCine(); return; }
  if (mode === 'title' && (e.key === ' ' || e.key === 'Enter')) { enterGame(); return; }
  if (e.key === 'Escape') { if (!$('panel').hidden) { sfx('ui'); closePanel(); } return; }
  if (mode !== 'battle' || !battle) return;
  const n = +e.key;
  if (n >= 1 && n <= 8) { unlockAudio(); battle.summon(n - 1, 30 + Math.random() * 40, 122 + Math.random() * 40); }
});

function showResult(r) {
  document.body.classList.remove('lowhp');
  r.bossMax = battle.boss.maxHp;
  const rw = applyResult(r), box = $('result');
  const rg = REGIONS.find((q) => q.id === r.region);
  const lvUp = rw.lvAfter > rw.lvBefore, evo = rw.stageAfter > rw.stageBefore;
  const st0 = r.stage ?? STAGES, nx = st0 + 1, nextOk = r.win && st0 < STAGES && unlockedStage(r.region, r.diff, nx);
  let k = 0; const rwd = (h) => `<span style="--i:${k++}">${h}</span>`;
  box.className = 'result ' + (r.win ? 'win' : 'lose');
  box.innerHTML = `<div class="box"><h2>${r.win ? (rw.sun ? '해 조각 회수' : rw.first && st0 < STAGES ? '구역 돌파' : '승리') : '패배'}</h2>
    <p class="dim">${(r.stage ?? STAGES) >= STAGES ? rg.bossName : rg.name + ' ' + (r.stage + 1) + '구역'} · ${rg.name} ${DIFFS[r.diff]}</p>
    <div class="stars">${[0, 1, 2].map((i) => ico('star', i < r.stars ? '' : 'off')).join('')}</div>
    <dl><dt>시간</dt><dd>${Math.floor(r.time)}초</dd><dt>총 피해</dt><dd>${fmt(r.stats.damage)}</dd><dt>최대 한 방</dt><dd>${fmt(r.stats.maxHit)}</dd>
    <dt>소환 · 스킬 · 경직</dt><dd>${r.stats.summons} · ${r.stats.skills} · ${r.stats.groggy}</dd></dl>
    <div class="rewards">${rw.gems ? rwd(`${ico('gem')}+${fmt(rw.gems)}`) : ''}${rwd(`${ico('bone')}+${fmt(rw.dust)}`)}${rwd(`<b class="xp">경험치 +${rw.xp}</b>`)}${rw.sun ? rwd(`${ico('sun')}<b class="sun">해 조각</b>`) : ''}</div>
    ${rw.first ? `<p class="gold">첫 클리어 영혼석 ${rw.firstGems}${rw.newStars ? ` · 새 별 ${rw.newStars}개` : ''}</p>` : rw.newStars ? `<p class="gold">새 별 ${rw.newStars}개 · 영혼석 +${rw.newStars * 30}</p>` : ''}
    ${lvUp ? `<p class="lvup">묘지기 Lv ${rw.lvBefore} → <b>${rw.lvAfter}</b>${evo ? ' · 몸에 변화가 일어나요' : ''}</p>` : ''}
    <div class="btns"><button id="again" class="btn">다시 도전</button>${nextOk ? '<button id="nextSt" class="btn lit">다음 ' + stageLabel(nx) + '</button>' : ''}<button id="toLobby" class="btn${nextOk ? '' : ' lit'}">${evo ? '계속' : '로비로'}</button></div></div>`;
  box.hidden = false;
  sfx(r.win ? 'bigreveal' : 'groan');
  setTimeout(refreshTop, 1100);
  $('again').onclick = () => { if (evo) playEvolve(rw, () => beginBattle(r.region, r.diff, st0)); else startBattle(r.region, r.diff, st0); };
  if (nextOk) $('nextSt').onclick = () => { pick = { region: r.region, diff: r.diff, stage: nx }; if (evo) playEvolve(rw, () => beginBattle(r.region, r.diff, nx)); else startBattle(r.region, r.diff, nx); };
  $('toLobby').onclick = () => { if (evo) playEvolve(rw, toLobby); else swap(toLobby); };
}
function playEvolve(rw, then) {
  swap(() => {
    $('result').hidden = true; closePanel(true);
    scene = new EvolveScene(NECRO[rw.stageBefore], NECRO[rw.stageAfter], NECRO_STAGES[rw.stageAfter]);
    scene.onDone = () => swap(then);
    setMode('cine'); bgm('gacha');
  });
}

// ── 연출 진행: 누르면 다음 장면, 건너뛰기는 이름표까지 ──
function advanceCine() { if (!scene || !scene.skip) return; if (scene.atPlate) scene.done = true; }
$('cineSkip').onclick = (e) => { e.stopPropagation(); if (scene && scene.skip) { if (scene instanceof Grave10Scene && !scene.full) scene.done = true; else scene.skip(); } };

// ═════════ 루프 ═════════
let last = performance.now(), tt = 0;
const portraitQ = matchMedia('(orientation: portrait) and (max-width: 600px)');
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now; tt += dt;
  fade.update(dt);
  if (scene) {
    if (!(mode === 'battle' && portraitQ.matches)) scene.update(dt); // 세로로 들고 있으면 전투를 잠시 멈춘다
    if (scene.done && scene.onDone) { const f = scene.onDone; scene.onDone = null; f(); }
    if (mode !== 'battle') {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0d0810'; ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.setTransform(1, 0, 0, 1, view.ox, view.oy); ctx.imageSmoothingEnabled = false;
      scene.draw(ctx, { S: view.S, cx: 0, cy: 0 });
      if (mode === 'cine') $('cineTap').classList.toggle('show', !!scene.atPlate);
    } else {
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0d0810'; ctx.fillRect(0, 0, cv.width, cv.height);
      scene.draw(ctx);
    }
  }
  if (mode === 'lobby') paintNecroPic($('keeperPic'), tt);
  if (altar) drawAltar(dt);
  requestAnimationFrame(loop);
}

// ── 버튼 ──
for (const b of document.querySelectorAll('[data-go]')) b.onclick = () => { unlockAudio(); sfx('ui'); openPanel(b.dataset.go); };
$('panelClose').onclick = () => { sfx('ui'); closePanel(); };
$('auto').onclick = (e) => { auto = !auto; e.currentTarget.classList.toggle('on', auto); sfx('ui'); };
$('speed').onclick = (e) => { const s = save.opts.speed; save.opts.speed = s === 1 ? 2 : 1; persist(); e.currentTarget.textContent = '×' + save.opts.speed; if (battle) battle.speed = save.opts.speed; sfx('ui'); };
$('retreat').onclick = () => { if (battle && battle.state === 'fight' && confirm('후퇴할까요? 이번 전투는 패배로 처리돼요.')) { battle.o.onEnd = null; battle.end(false); showResult(battle.result); } };
// ── 전체화면: 첫 터치·클릭·키 입력에서 자동으로 들어간다(브라우저는 사용자 동작 없이는 허락하지 않는다).
// 휴대폰은 나갔다가도 다시 화면을 누르면 돌아오고, 컴퓨터는 처음 한 번만. 버튼으로 끄면 다시 켤 때까지 자동으로 들어가지 않는다.
const fsEl = document.documentElement, fsReq = fsEl.requestFullscreen || fsEl.webkitRequestFullscreen;
const fsOn = () => !!(document.fullscreenElement || document.webkitFullscreenElement);
let fsAsked = false;
function enterFs() {
  if (!fsReq || fsOn()) return;
  try { const p = fsReq.call(fsEl, { navigationUI: 'hide' }); if (p && p.then) p.then(() => screen.orientation?.lock?.('landscape').catch(() => {})).catch(() => {}); } catch (e) { /* 막힌 브라우저 */ }
}
function exitFs() { (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {}); }
function fsIcon() { const b = $('fsBtn'); b.hidden = !fsReq; b.innerHTML = ico(fsOn() ? 'win' : 'full'); }
function autoFs(e) {
  if (save.opts.fs === false || fsOn() || (e.target && e.target.closest && e.target.closest('#fsBtn'))) return;
  if (!fsAsked || e.pointerType === 'touch') { fsAsked = true; enterFs(); }
}
addEventListener('pointerdown', autoFs, true);
addEventListener('keydown', autoFs, true);
document.addEventListener('fullscreenchange', () => { fsIcon(); resize(); });
document.addEventListener('webkitfullscreenchange', () => { fsIcon(); resize(); });
$('fsBtn').onclick = () => { sfx('ui'); if (fsOn()) { save.opts.fs = false; exitFs(); } else { save.opts.fs = true; enterFs(); } persist(); };
fsIcon();
function soundIcon() { $('soundBtn').innerHTML = ico(audio.on ? 'note' : 'mute'); }
$('soundBtn').onclick = () => { unlockAudio(); audio.on = !audio.on; save.opts.mute = !audio.on; persist(); soundIcon(); bgm(audio.on ? (mode === 'battle' ? 'battle' : 'lobby') : null); };
$('startBtn').onclick = () => enterGame();
// 타이틀에서 들어가기: 첫 입력이라 여기서 오디오를 깨운다(브라우저 자동 재생 정책)
function enterGame() {
  if (mode !== 'title' || !Z) return;
  unlockAudio(); sfx('summon');
  swap(() => { setMode('lobby'); refreshTop(); if (audio.on) bgm('lobby'); });
}

function loadBg(id) {
  return new Promise((ok) => {
    const im = new Image();
    im.onload = () => { const c = document.createElement('canvas'); c.width = FIELD.W; c.height = FIELD.H; c.getContext('2d').drawImage(im, 0, 0, FIELD.W, FIELD.H); ok(c); };
    im.onerror = () => ok(null);
    im.src = `assets/backgrounds/${id}.png`;
  });
}

// ═════════ 부팅 ═════════
(async () => {
  setMode('title'); $('startBtn').disabled = true;
  if (save.opts.mute) audio.on = false; soundIcon();
  // 글꼴·스프라이트·보스 그림을 한꺼번에 받는다(index.html의 preload로 이미 내려받는 중)
  $('bootMsg').textContent = '좀비 이백 구를 깨우는 중…';
  const fonts = document.fonts ? Promise.all(['8px Galmuri7', '10px Galmuri9', '12px Galmuri11', '14px Galmuri14'].map((f) => document.fonts.load(f).catch(() => {}))) : null;
  [Z, NECRO, MIN] = await Promise.all([loadZombies(), loadNecro(NECRO_STAGES), loadMinions(), fonts]);
  $('bootMsg').textContent = '재앙들이 눈을 뜨는 중…';
  await Promise.all(PLAYABLE.map(async (rg) => {
    // 보스 그림과 지역 배경(assets/backgrounds/<지역>.png, 320×180)을 함께 받는다. 배경을 못 받으면 예전처럼 코드로 그린다
    const [sp, bg] = await Promise.all([loadBoss('assets/bosses/' + rg.file, undefined, rg.flip), loadBg(rg.id)]);
    bossSprites[rg.id] = sp; bgs[rg.id] = bg || paintBackground(rg, rg.id.length * 7);
  }));
  // 개발용 주소 매개변수: ?lv=46 묘지기 레벨, ?gems=9999 영혼석, ?go=frost:0 보스 / ?go=frost:0:2 잡몹 3구역 바로 전투, ?panel=codex, ?skip 타이틀 건너뛰기
  const q = new URLSearchParams(location.search);
  if (q.get('lv')) { save.necro.lv = clamp(+q.get('lv'), 1, NECRO_MAX_LV); save.necro.xp = 0; }
  if (q.get('gems')) save.gems = +q.get('gems');
  scene = lobby(); refreshTop();
  $('startBtn').disabled = false;
  $('bootMsg').textContent = save.pulls || Object.keys(save.stages).length ? `묘지기 Lv ${save.necro.lv} · 이어서 해요` : '처음 오셨네요. 좀비 여섯이 기다리고 있어요';
  // 연출 확인용: 보석을 쓰지 않고 정해진 좀비로 뽑기 장면만 튼다. 예) __tmz.demoPull([187]) / __tmz.demoPull([1,2,…10])
  const demoPull = (nos) => { const res = nos.map((no) => ({ no, grade: ROSTER[no][0], isNew: true, shards: 0 })); const nsp = NECRO[necroStage(save.necro.lv)]; closePanel(true); scene = res.length > 1 ? new Grave10Scene(res, Z, nsp) : new GraveScene(res[0], Z, nsp); scene.onDone = () => swap(() => showPullSummary(res)); setMode('cine'); };
  window.__tmz = { save, startBattle, beginBattle, openPanel, doPull, demoPull, playEvolve, toLobby, get scene() { return scene; }, get battle() { return battle; }, get mode() { return mode; } };
  if (q.has('skip') || q.get('go') || q.get('panel')) { setMode('lobby'); refreshTop(); }
  if (q.get('go')) { const [rid, d, st] = q.get('go').split(':'); beginBattle(rid, +d || 0, st == null || st === 'b' ? STAGES : +st); }
  if (q.get('panel')) openPanel(q.get('panel'));
  requestAnimationFrame(loop);
})();
