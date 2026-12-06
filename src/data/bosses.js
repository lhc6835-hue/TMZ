// 보스와 지역 정의. part(x, y)는 원본 그림의 픽셀이 어느 파츠인지 정한다. pivots는 관절 위치(원본 픽셀 좌표).
export const REGIONS = [
  {
    id: 'frost', name: '서리 묘원', boss: 'ice_golem', file: '01_ice_golem.png', bossName: '얼음 골렘',
    sky: ['#1a2236', '#2e3c5a', '#55688a', '#8aa0bc'], ground: ['#c8d8e8', '#9ab0c8', '#6e86a2', '#4a5e7a'], fog: '#cfe4f4', prop: 'grave',
    weak: ['fire'], resist: ['ice'], hp: 12000, atk: 18, def: 0.1, hw: 17, top: 40,
    part: (x, y) => (y <= 12 && x >= 13 && x <= 36 ? 'head' : x <= 12 && y >= 15 ? 'armL' : x >= 35 && y >= 18 ? 'armR' : y >= 33 ? (x < 22 ? 'legL' : 'legR') : 'body'),
    pivots: { head: [24, 13], armL: [11, 19], armR: [35, 20], legL: [18, 33], legR: [28, 33], body: [22, 40] },
    lore: '해 조각 하나를 가슴에 박은 채 얼어붙은 거인. 녹지 않는 겨울을 묘원에 퍼뜨린다.',
  },
  {
    id: 'mire', name: '썩은 늪', boss: 'slime_horror', file: '02_slime_horror.png', bossName: '점액 공포체',
    sky: ['#141e14', '#22341e', '#3e5430', '#62784a'], ground: ['#4e5a34', '#3a4628', '#2a341e', '#1c2414'], fog: '#9ad07a', prop: 'reed',
    weak: ['fire', 'shock'], resist: ['poison'], hp: 14000, atk: 17, def: 0.05, hw: 16, top: 35,
    part: (x, y) => (y <= 13 && x >= 12 && x <= 29 ? 'head' : x >= 30 ? 'tent' : x <= 10 && y >= 5 ? 'armL' : y >= 29 ? 'base' : 'body'),
    pivots: { head: [21, 14], tent: [30, 16], armL: [10, 17], base: [22, 34], body: [21, 34] },
    lore: '가라앉은 교회의 성수를 모두 삼키고 부풀어 오른 점액. 삼킨 것은 무엇이든 늪이 된다.',
  },
  {
    id: 'crater', name: '잿빛 화구', boss: 'rock_golem', file: '03_rock_golem.png', bossName: '용암 바위 골렘',
    sky: ['#1c0c0c', '#3a1610', '#6a2a14', '#a8481c'], ground: ['#4a3a34', '#3a2c28', '#2a1e1c', '#1a1212'], fog: '#ff9a50', prop: 'rock',
    weak: ['ice', 'water'], resist: ['fire'], hp: 16500, atk: 21, def: 0.18, hw: 18, top: 36,
    part: (x, y) => (y <= 10 && x >= 7 && x <= 37 ? 'head' : x <= 12 && y >= 13 ? 'armL' : x >= 33 && y >= 13 ? 'armR' : y >= 29 && x > 12 && x < 33 ? (x < 22 ? 'legL' : 'legR') : 'body'),
    pivots: { head: [22, 11], armL: [10, 15], armR: [34, 15], legL: [16, 29], legR: [30, 29], body: [22, 35] },
    lore: '화구 바닥에서 해 조각의 열을 먹고 자란 바위. 숨 쉴 때마다 틈에서 용암이 흐른다.',
  },
  { id: 'keep', name: '검은 성채', boss: 'dark_knight', file: '04_dark_knight.png', bossName: '암흑 기사', locked: true, lore: '무너진 왕성의 마지막 기사. 그림자가 갑옷을 입고 걷는다.' },
  { id: 'altar', name: '불타는 제단', boss: 'fire_demon', file: '05_fire_demon.png', bossName: '화염 마신', locked: true, lore: '꺼지지 않는 제단의 불이 살을 얻었다.' },
  { id: 'abyss', name: '심연의 해안', boss: 'abyss_spawn', file: '06_abyss_spawn.png', bossName: '심연의 눈알 괴수', locked: true, lore: '바다 밑에서 해를 올려다보던 눈들.' },
  { id: 'harbor', name: '녹슨 항구', boss: 'aqua_mech', file: '07_aqua_mech.png', bossName: '청색 강철 거신', locked: true, lore: '멈춘 공장이 마지막으로 만든 것.' },
  { id: 'throne', name: '황금 왕좌', boss: 'gold_demon', file: '08_gold_demon.png', bossName: '황금 마왕', locked: true, lore: '해의 심장을 쥔 자. 여덟 재앙의 왕.' },
];

export const DIFFS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
export const diffScale = (d) => ({ hp: 1 + 0.75 * d + 0.25 * d * d, atk: 1 + 0.35 * d, gems: 120 + 60 * d, dust: 120 + 90 * d, xp: 40 + 25 * d });
