// 전투 데모: 보스 3종, 덱 8장, 마나·쿨타임·경직·상태 이상·시너지를 한 화면에서.
import { loadZombies, loadBoss } from './core/sprites.js';
import { Battle, paintBackground, makeNecroSprite, FIELD, MAX_UNITS } from './game/battle.js';
import { REGIONS } from './data/bosses.js';
import { ROSTER, GRADES, ROLES, ELEMENTS, IMPLEMENTED_UPTO } from './data/roster.js';
import { unlockAudio, sfx } from './core/audio.js';

const $ = (id) => document.getElementById(id);
const cv = $('view'), ctx = cv.getContext('2d');
const view = { S: 4, cx: 0, cy: 0, ox: 0, oy: 0 };
const state = { region: 'frost', bossOnly: false, auto: false, speed: 1, deck: [1, 4, 10, 7, 23, 25, 31, 40], B: null };
try { const s = JSON.parse(localStorage.getItem('tmz_demo') || 'null'); if (s?.deck?.length) state.deck = s.deck.filter((n) => n <= IMPLEMENTED_UPTO).slice(0, 8); } catch (e) { /* 저장소 없음 */ }
let Z, necro, bossSprites = {}, bgs = {};

function resize() {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  cv.width = Math.max(1, Math.floor(r.width * dpr)); cv.height = Math.max(1, Math.floor(r.height * dpr));
  // 위 24px(하늘)은 잘려도 되는 여백으로 보고, 나머지 156px이 화면에 꽉 차게
  const vis = FIELD.H - 24;
  view.S = Math.max(1, Math.floor(Math.min(cv.width / FIELD.W, cv.height / vis)));
  view.ox = Math.floor((cv.width - FIELD.W * view.S) / 2);
  view.oy = Math.floor((cv.height - vis * view.S) / 2 - 24 * view.S);
}
addEventListener('resize', resize);

function spriteCanvas(no, scale = 3) {
  const s = Z.byNo[no], c = document.createElement('canvas');
  c.width = s.frameWidth; c.height = s.frameHeight;
  c.getContext('2d').drawImage(s.frames[0].img, 0, 0);
  return c;
}

function start() {
  $('result').hidden = true;
  const rg = REGIONS.find((r) => r.id === state.region);
  const B = new Battle({
    region: state.region, diff: 0, sprites: Z, catalog: Z.list, bossSprite: bossSprites[state.region], necroSprite: necro, bgCanvas: bgs[state.region],
    deck: state.bossOnly ? [] : state.deck.map((no) => ({ no, lv: 5, star: 1 })),
    onEnd: (r) => setTimeout(() => showResult(r), 600),
  });
  if (state.bossOnly) { B.necro.hp = B.necro.maxHp = 1e9; B.boss.maxHp = B.boss.hp = 1e9; B.time = -1e9; B.boss.next = 1; }
  B.speed = state.speed;
  state.B = B;
  buildCards();
  $('bossName').textContent = `${rg.bossName} · ${rg.name}`;
  banner(rg.bossName, `${rg.name} — 약점 ${rg.weak.map((e) => ELEMENTS[e].name).join('·')} / 내성 ${rg.resist.map((e) => ELEMENTS[e].name).join('·')}`);
  sfx('roar');
}

function banner(t1, t2) {
  const b = $('banner'); b.innerHTML = '';
  const a = document.createElement('div'); a.className = 't1'; a.textContent = t1;
  const c = document.createElement('div'); c.className = 't2'; c.textContent = t2;
  b.append(a, c); b.classList.add('show'); clearTimeout(banner.t); banner.t = setTimeout(() => b.classList.remove('show'), 2200);
}

function buildCards() {
  const box = $('cards'); box.innerHTML = '';
  state.B.deck.forEach((c, i) => {
    const r = ROSTER[c.no], el = document.createElement('div');
    el.className = 'card'; el.style.setProperty('--g', GRADES[r[0]].color);
    el.title = `${Z.byNo[c.no].name} (${GRADES[r[0]].name} ${ROLES[r[1]].name} · ${ELEMENTS[r[2]].name})\n공격: ${r[5]} — ${r[6]}\n스킬: ${r[7]} — ${r[8]}`;
    const cost = document.createElement('span'); cost.className = 'cost'; cost.textContent = r[3];
    const key = document.createElement('span'); key.className = 'key'; key.textContent = i + 1;
    const nm = document.createElement('div'); nm.className = 'nm'; nm.textContent = Z.byNo[c.no].name;
    const cd = document.createElement('div'); cd.className = 'cd';
    const cdn = document.createElement('div'); cdn.className = 'cdn';
    el.append(cost, key, spriteCanvas(c.no), nm, cd, cdn);
    el.onclick = () => { unlockAudio(); select(i); };
    c.el = el; c.cdEl = cd; c.cdnEl = cdn;
    box.append(el);
  });
  const mb = $('manaBar'); mb.innerHTML = ''; for (let i = 0; i < 10; i++) mb.append(document.createElement('i'));
}
function select(i) {
  const B = state.B;
  B.selected = B.selected === i ? -1 : i;
  sfx('ui');
}

// 전장 클릭 → 소환진 안에 소환
function toWorld(e) {
  const r = cv.getBoundingClientRect(), dpr = window.devicePixelRatio || 1;
  return { x: ((e.clientX - r.left) * dpr - view.ox) / view.S, y: ((e.clientY - r.top) * dpr - view.oy) / view.S };
}
cv.addEventListener('pointerdown', (e) => {
  unlockAudio();
  const B = state.B; if (!B || B.selected < 0) return;
  const p = toWorld(e);
  if (B.summon(B.selected, p.x, p.y)) B.selected = -1;
});
addEventListener('keydown', (e) => {
  const B = state.B; if (!B) return;
  const n = +e.key;
  if (n >= 1 && n <= 8) {
    unlockAudio();
    // 숫자키: 바로 소환진 안 무작위 위치에
    B.summon(n - 1, 30 + Math.random() * 40, 122 + Math.random() * 40);
  }
});

function hud() {
  const B = state.B, bs = B.boss;
  $('hpFill').style.width = (Math.max(0, bs.hp) / bs.maxHp) * 100 + '%';
  $('shieldFill').style.width = bs.shieldMax ? (bs.shield / bs.maxHp) * 100 + '%' : '0%';
  $('hpText').textContent = state.bossOnly ? '보스 모션 보기' : `${Math.max(0, Math.ceil(bs.hp)).toLocaleString()} / ${bs.maxHp.toLocaleString()}${bs.phase === 2 ? ' · 2페이즈' : ''}`;
  $('stgFill').style.width = (bs.groggyT > 0 ? 100 : (bs.stagger / bs.staggerMax) * 100) + '%';
  const t = Math.max(0, B.time), tm = $('timer');
  tm.textContent = state.bossOnly ? '' : `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  tm.classList.toggle('rage', t > 120);
  const names = { burn: ['화상', '#ff9a50'], poison: ['독', '#a8e64a'], bleed: ['출혈', '#ff5a6a'], chill: ['냉기', '#bfe8ff'], frozen: ['빙결', '#eafcff'], wet: ['젖음', '#9ad6ff'], rot: ['부패', '#8ac43a'], armor: ['방어 파괴', '#d4d4d6'], melt: ['용해', '#ffa030'], blind: ['실명', '#e8c890'], fear: ['공포', '#fffcf0'], vuln: ['취약', '#ff7a6a'], slow: ['둔화', '#9ad6ff'] };
  const chips = Object.entries(bs.st).filter(([k]) => names[k]).map(([k, s]) => `<span class="chip" style="color:${names[k][1]};border-color:${names[k][1]}">${names[k][0]}${s.n ? ' ' + s.n : ''}</span>`);
  if (bs.groggyT > 0) chips.unshift('<span class="chip" style="color:#a0ffe8;border-color:#a0ffe8">경직</span>');
  if (bs.coreT > 0) chips.unshift('<span class="chip" style="color:#ffe14a;border-color:#ffe14a">핵 노출</span>');
  $('chips').innerHTML = chips.join('');
  $('necroFill').style.width = Math.min(100, (B.necro.hp / B.necro.maxHp) * 100) + '%';
  const alive = B.units.filter((u) => !u.dead).length;
  $('syn').innerHTML = `<span class="chip" style="color:#b8a49a;border-color:#6a4a5a">좀비 ${alive}/${MAX_UNITS}</span>` + Object.entries(B.syn).map(([k, n]) => `<span class="chip" style="color:#f2c14e;border-color:#f2c14e">${k} ${n}</span>`).join('');
  $('manaNum').textContent = Math.floor(B.mana);
  [...$('manaBar').children].forEach((el, i) => el.style.setProperty('--f', Math.max(0, Math.min(1, B.mana - i)) * 100 + '%'));
  for (const [i, c] of B.deck.entries()) {
    if (!c.el) continue;
    c.cdEl.style.setProperty('--p', (c.cd / c.cdMax) * 100 + '%');
    c.cdnEl.textContent = c.cd > 0 ? Math.ceil(c.cd) : '';
    c.el.classList.toggle('poor', B.mana < c.cost);
    c.el.classList.toggle('sel', B.selected === i);
  }
}

function showResult(r) {
  const B = state.B, box = $('result');
  box.innerHTML = `<div class="box"><h2>${r.win ? '해 조각 회수' : '패배'}</h2><div class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(3 - r.stars)}</div>
    <dl><dt>시간</dt><dd>${Math.floor(r.time)}초</dd><dt>총 피해</dt><dd>${Math.round(r.stats.damage).toLocaleString()}</dd><dt>최대 한 방</dt><dd>${Math.round(r.stats.maxHit).toLocaleString()}</dd>
    <dt>소환</dt><dd>${r.stats.summons}</dd><dt>스킬</dt><dd>${r.stats.skills}</dd><dt>경직</dt><dd>${r.stats.groggy}</dd><dt>쓰러진 좀비</dt><dd>${r.stats.deaths}</dd></dl>
    <button id="again">다시 도전</button></div>`;
  box.hidden = false; $('again').onclick = start;
}

let last = performance.now();
function loop(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const B = state.B;
  if (B) {
    if (state.auto && B.state === 'fight') {
      for (let i = 0; i < B.deck.length; i++) if (B.canSummon(i) && Math.random() < 0.02) B.summon(i, 30 + Math.random() * 40, 122 + Math.random() * 40);
    }
    B.update(dt);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = '#0c060a'; ctx.fillRect(0, 0, cv.width, cv.height);
    const sh = B.shakeOffset();
    ctx.setTransform(1, 0, 0, 1, Math.round(view.ox + sh.x * view.S), Math.round(view.oy + sh.y * view.S));
    ctx.imageSmoothingEnabled = false;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, FIELD.W * view.S, FIELD.H * view.S); ctx.clip();
    B.render(ctx, view);
    ctx.restore();
    hud();
  }
  requestAnimationFrame(loop);
}

function buildRegions() {
  const nav = $('regions'); nav.innerHTML = '';
  for (const rg of REGIONS) {
    const b = document.createElement('button'); b.textContent = rg.bossName;
    if (rg.locked) { b.disabled = true; b.title = '다음 업데이트'; }
    b.classList.toggle('on', rg.id === state.region);
    b.onclick = () => { state.region = rg.id; buildRegions(); start(); };
    nav.append(b);
  }
}
function buildDeckPanel() {
  const g = $('deckGrid'); g.innerHTML = '';
  for (let no = 1; no <= IMPLEMENTED_UPTO; no++) {
    const r = ROSTER[no], el = document.createElement('button'); el.className = 'dz';
    el.style.borderColor = state.deck.includes(no) ? '' : GRADES[r[0]].dark;
    el.classList.toggle('in', state.deck.includes(no));
    const n = document.createElement('div'); n.className = 'n'; n.textContent = `${Z.byNo[no].name}`; n.style.color = GRADES[r[0]].color;
    const m = document.createElement('div'); m.className = 'm'; m.textContent = `${GRADES[r[0]].name} · ${ROLES[r[1]].name} · ${ELEMENTS[r[2]].name} · 마나 ${r[3]}`;
    el.title = `공격: ${r[5]} — ${r[6]}\n스킬: ${r[7]} — ${r[8]}`;
    el.append(spriteCanvas(no), n, m);
    el.onclick = () => {
      const i = state.deck.indexOf(no);
      if (i >= 0) state.deck.splice(i, 1); else if (state.deck.length < 8) state.deck.push(no); else { sfx('deny'); return; }
      sfx('ui'); buildDeckPanel();
    };
    g.append(el);
  }
  $('deckCount').textContent = `${state.deck.length}/8`;
}

(async () => {
  resize();
  Z = await loadZombies();
  necro = makeNecroSprite();
  for (const rg of REGIONS.filter((r) => !r.locked)) {
    bossSprites[rg.id] = await loadBoss('assets/bosses/' + rg.file, undefined, rg.flip);
    bgs[rg.id] = paintBackground(rg, rg.id.length * 7);
  }
  buildRegions();
  $('bossOnly').onclick = (e) => { state.bossOnly = !state.bossOnly; e.target.classList.toggle('on', state.bossOnly); start(); };
  $('auto').onclick = (e) => { state.auto = !state.auto; e.target.classList.toggle('on', state.auto); };
  $('speed').onclick = (e) => { state.speed = state.speed === 1 ? 2 : state.speed === 2 ? 0.25 : 1; e.target.textContent = '×' + state.speed; if (state.B) state.B.speed = state.speed; };
  $('restart').onclick = start;
  $('deckBtn').onclick = () => { buildDeckPanel(); $('deckPanel').hidden = false; };
  $('deckDone').onclick = () => {
    if (state.deck.length < 1) return;
    $('deckPanel').hidden = true;
    try { localStorage.setItem('tmz_demo', JSON.stringify({ deck: state.deck })); } catch (e) { /* 무시 */ }
    start();
  };
  start();
  requestAnimationFrame(loop);
})();
