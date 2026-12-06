// 보스와 지역 정의. rig는 스키닝 뼈대(src/game/rig.js 참고). 좌표는 원본 픽셀.
// flip: 원본 그림이 오른쪽을 보고 있으면 true. 좀비는 왼쪽에서 오므로 보스는 언제나 왼쪽을 봐야 한다.
//       그림과 뼈대 좌표를 함께 좌우로 뒤집고, L/R 이름도 화면 기준으로 바꾼다.
export const REGIONS = [
  {
    id: 'frost', name: '서리 묘원', boss: 'ice_golem', file: '01_ice_golem.png', bossName: '얼음 골렘', flip: true,
    sky: ['#1a2236', '#2e3c5a', '#55688a', '#8aa0bc'], ground: ['#c8d8e8', '#9ab0c8', '#6e86a2', '#4a5e7a'], fog: '#cfe4f4', prop: 'grave',
    weak: ['fire'], resist: ['ice'], hp: 12000, atk: 18, def: 0.1, hw: 17, top: 40,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [23, 41], cap: [[23, 41], [23, 41]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [18, 32], cap: [[17, 34], [15, 41]], r: 3.2, soft: 1.4, z: 0 },
        legR: { parent: 'root', pivot: [29, 32], cap: [[29, 34], [30, 41]], r: 3.2, soft: 1.4, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [23, 31], cap: [[23, 29], [23, 15]], r: 8.5, soft: 2.6, z: 1 },
        head: { parent: 'torso', pivot: [23, 14], cap: [[16, 7], [31, 7]], r: 6.5, soft: 2.2, z: 2 },
        armL: { parent: 'torso', pivot: [10, 18], cap: [[8, 22], [7, 36]], r: 4.2, soft: 1.6, z: 3 },
        armR: { parent: 'torso', pivot: [36, 19], cap: [[39, 23], [40, 36]], r: 4.2, soft: 1.6, z: 1.5, mirror: true },
      },
    },
    lore: '해 조각 하나를 가슴에 박은 채 얼어붙은 거인. 녹지 않는 겨울을 묘원에 퍼뜨린다.',
  },
  {
    id: 'mire', name: '썩은 늪', boss: 'slime_horror', file: '02_slime_horror.png', bossName: '점액 공포체',
    sky: ['#141e14', '#22341e', '#3e5430', '#62784a'], ground: ['#4e5a34', '#3a4628', '#2a341e', '#1c2414'], fog: '#9ad07a', prop: 'reed',
    weak: ['fire', 'shock'], resist: ['poison'], hp: 14000, atk: 17, def: 0.05, hw: 16, top: 35,
    rig: {
      fallback: 'torso', core: ['root', 'torso', 'head', 'base', 'claw'],
      bones: {
        root: { pivot: [21, 35], cap: [[21, 35], [21, 35]], r: 0, gain: 0 },
        base: { parent: 'root', pivot: [21, 33], cap: [[11, 33], [31, 33]], r: 2.6, soft: 1.8, z: 0 },
        torso: { parent: 'root', pivot: [20, 30], cap: [[20, 26], [20, 13]], r: 7, soft: 2.6, z: 1 },
        head: { parent: 'torso', pivot: [19, 11], cap: [[18, 2], [19, 8]], r: 4.5, soft: 2, z: 2 },
        // 왼쪽은 두 갈래: 위로 솟은 짧은 갈퀴(claw, 몸통 무리와 부드럽게 이어짐)와 아래로 늘어진 팔(armL)
        claw: { parent: 'torso', pivot: [12, 11], cap: [[11, 9], [7, 6]], r: 3, soft: 1.5, z: 2.5 },
        armL: { parent: 'torso', pivot: [10, 15], cap: [[7, 18], [2, 26]], r: 3.6, soft: 1.6, z: 3, blend: 4.5 },
        tentA: { parent: 'torso', pivot: [31, 12], cap: [[35, 12], [40, 5]], r: 3, soft: 1.6, z: 0.5, mirror: true },
        tentB: { parent: 'torso', pivot: [29, 18], cap: [[33, 20], [38, 27]], r: 3.4, soft: 1.6, z: 1.5, mirror: true },
      },
    },
    lore: '가라앉은 교회의 성수를 모두 삼키고 부풀어 오른 점액. 삼킨 것은 무엇이든 늪이 된다.',
  },
  {
    id: 'crater', name: '잿빛 화구', boss: 'rock_golem', file: '03_rock_golem.png', bossName: '용암 바위 골렘', flip: true,
    sky: ['#1c0c0c', '#3a1610', '#6a2a14', '#a8481c'], ground: ['#4a3a34', '#3a2c28', '#2a1e1c', '#1a1212'], fog: '#ff9a50', prop: 'rock',
    weak: ['ice', 'water'], resist: ['fire'], hp: 16500, atk: 21, def: 0.18, hw: 18, top: 36,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [23, 36], cap: [[23, 36], [23, 36]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [16, 29], cap: [[16, 30], [14, 36]], r: 3.2, soft: 1.4, z: 0 },
        legR: { parent: 'root', pivot: [30, 29], cap: [[30, 30], [31, 36]], r: 3.2, soft: 1.4, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [22, 29], cap: [[22, 25], [22, 9]], r: 9, soft: 2.6, z: 1 },
        head: { parent: 'torso', pivot: [24, 9], cap: [[21, 3], [28, 3]], r: 3.6, soft: 2, z: 2 },
        armL: { parent: 'torso', pivot: [9, 14], cap: [[6, 18], [7, 28]], r: 4.4, soft: 1.5, z: 3 },
        armR: { parent: 'torso', pivot: [36, 14], cap: [[38, 18], [39, 27]], r: 4.4, soft: 1.5, z: 1.5, mirror: true },
      },
    },
    lore: '화구 바닥에서 해 조각의 열을 먹고 자란 바위. 숨 쉴 때마다 틈에서 용암이 흐른다.',
  },
  {
    id: 'keep', name: '검은 성채', boss: 'dark_knight', file: '04_dark_knight.png', bossName: '암흑 기사',
    sky: ['#0e0c18', '#1e1a30', '#3a3050', '#6a5070'], ground: ['#4a4450', '#3a3440', '#2a2430', '#1a1620'], fog: '#8a80a8', prop: 'ruin',
    weak: ['holy'], resist: ['dark'], hp: 19000, atk: 22, def: 0.22, hw: 12, top: 42,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [32, 42], cap: [[32, 42], [32, 42]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [28, 34], cap: [[28, 35], [27, 42]], r: 2.6, soft: 1.4, z: 0 },
        legR: { parent: 'root', pivot: [37, 34], cap: [[37, 35], [38, 42]], r: 2.6, soft: 1.4, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [32, 33], cap: [[32, 31], [31, 17]], r: 6.5, soft: 2.4, z: 1 },
        head: { parent: 'torso', pivot: [30, 15], cap: [[30, 13], [30, 3]], r: 4.2, soft: 2, z: 2 },
        cape: { parent: 'torso', pivot: [41, 18], cap: [[45, 17], [51, 30]], r: 5, soft: 1.6, z: 0.5, mirror: true, blend: 5 },
        armR: { parent: 'torso', pivot: [38, 17], cap: [[39, 20], [40, 27]], r: 2.8, soft: 1.4, z: 1.5, mirror: true },
        armL: { parent: 'torso', pivot: [26, 18], cap: [[25, 21], [23, 26]], r: 3, soft: 1.4, z: 3 },
        sword: { parent: 'armL', pivot: [22, 26], cap: [[20, 28], [2, 38]], r: 2.3, soft: 1.2, z: 3.5, blend: 3 },
      },
    },
    lore: '무너진 왕성의 마지막 기사. 해가 멈춘 날 왕을 지키지 못한 그림자가 갑옷을 입고 걷는다.',
  },
  {
    id: 'altar', name: '불타는 제단', boss: 'fire_demon', file: '05_fire_demon.png', bossName: '화염 마신',
    sky: ['#200808', '#4a1010', '#8a2a10', '#d0601c'], ground: ['#5a3020', '#442418', '#301810', '#1e0e0a'], fog: '#ffb070', prop: 'brazier',
    weak: ['water', 'ice'], resist: ['fire'], hp: 21500, atk: 23, def: 0.12, hw: 16, top: 40,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [21, 40], cap: [[21, 40], [21, 40]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [17, 30], cap: [[17, 31], [16, 40]], r: 2.8, soft: 1.4, z: 0 },
        legR: { parent: 'root', pivot: [27, 30], cap: [[27, 31], [28, 40]], r: 2.8, soft: 1.4, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [22, 30], cap: [[22, 28], [22, 17]], r: 7, soft: 2.6, z: 1 },
        head: { parent: 'torso', pivot: [22, 17], cap: [[22, 15], [22, 4]], r: 5, soft: 2.2, z: 2 },
        armL: { parent: 'torso', pivot: [11, 15], cap: [[9, 19], [7, 34]], r: 3.8, soft: 1.6, z: 3 },
        armR: { parent: 'torso', pivot: [33, 15], cap: [[35, 19], [36, 34]], r: 3.8, soft: 1.6, z: 1.5, mirror: true },
      },
    },
    lore: '꺼지지 않는 제단의 불이 살을 얻었다. 해 조각을 삼키고 스스로 작은 해가 되려 한다.',
  },
  {
    id: 'abyss', name: '심연의 해안', boss: 'abyss_spawn', file: '06_abyss_spawn.png', bossName: '심연의 눈알 괴수',
    sky: ['#0a0818', '#1a1038', '#30205a', '#5a3a80'], ground: ['#2a3a4a', '#1e2c3a', '#16202c', '#0e141e'], fog: '#c88af0', prop: 'coral',
    weak: ['holy', 'shock'], resist: ['water', 'dark'], hp: 24000, atk: 24, def: 0.08, hw: 17, top: 38,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [24, 39], cap: [[24, 39], [24, 39]], r: 0, gain: 0 },
        base: { parent: 'root', pivot: [24, 32], cap: [[9, 35], [40, 35]], r: 3.2, soft: 1.8, z: 0 },
        torso: { parent: 'root', pivot: [24, 30], cap: [[24, 27], [24, 17]], r: 9, soft: 2.6, z: 1 },
        head: { parent: 'torso', pivot: [24, 15], cap: [[17, 9], [31, 9]], r: 5.5, soft: 2.2, z: 2 },
        armL: { parent: 'torso', pivot: [12, 20], cap: [[10, 22], [3, 18]], r: 3.6, soft: 1.5, z: 3 },
        armR: { parent: 'torso', pivot: [36, 20], cap: [[39, 22], [46, 17]], r: 3.6, soft: 1.5, z: 1.5, mirror: true },
      },
    },
    lore: '바다 밑에서 해를 올려다보던 눈들. 해가 멈추자 해변으로 기어올라 빛을 하나씩 뜯어 먹는다.',
  },
  {
    id: 'harbor', name: '녹슨 항구', boss: 'aqua_mech', file: '07_aqua_mech.png', bossName: '청색 강철 거신',
    sky: ['#101820', '#1e3040', '#3a5868', '#6a8a90'], ground: ['#4a4e52', '#3a3e42', '#2a2e32', '#1c1e22'], fog: '#9ad6e0', prop: 'crate',
    weak: ['shock', 'earth'], resist: ['water', 'ice'], hp: 27000, atk: 25, def: 0.28, hw: 18, top: 36,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [22, 36], cap: [[22, 36], [22, 36]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [17, 24], cap: [[16, 26], [15, 36]], r: 3.2, soft: 1.2, z: 0 },
        legR: { parent: 'root', pivot: [28, 24], cap: [[29, 26], [30, 36]], r: 3.2, soft: 1.2, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [22, 23], cap: [[22, 20], [22, 10]], r: 8, soft: 2, z: 1 },
        head: { parent: 'torso', pivot: [22, 9], cap: [[22, 7], [22, 2]], r: 3.6, soft: 1.6, z: 2 },
        armL: { parent: 'torso', pivot: [12, 9], cap: [[9, 6], [5, 30]], r: 4.6, soft: 1.4, z: 3 },
        armR: { parent: 'torso', pivot: [33, 9], cap: [[36, 6], [39, 30]], r: 4.6, soft: 1.4, z: 1.5, mirror: true },
      },
    },
    lore: '멈춘 공장이 마지막으로 만든 것. 주인 없는 명령을 아직도 수행한다: "해를 지켜라."',
  },
  {
    id: 'throne', name: '황금 왕좌', boss: 'gold_demon', file: '08_gold_demon.png', bossName: '황금 마왕',
    sky: ['#1a1004', '#3a2408', '#7a5010', '#d0a030'], ground: ['#5a4a2a', '#4a3a1e', '#342814', '#20180c'], fog: '#ffe27a', prop: 'pillar',
    weak: ['dark'], resist: ['holy', 'fire'], hp: 29000, atk: 24, def: 0.2, hw: 14, top: 40,
    rig: {
      fallback: 'torso',
      bones: {
        root: { pivot: [27, 38], cap: [[27, 38], [27, 38]], r: 0, gain: 0 },
        legL: { parent: 'root', pivot: [23, 30], cap: [[23, 31], [22, 38]], r: 2.2, soft: 1.2, z: 0 },
        legR: { parent: 'root', pivot: [32, 30], cap: [[32, 31], [33, 38]], r: 2.2, soft: 1.2, z: 0, mirror: true },
        torso: { parent: 'root', pivot: [27, 30], cap: [[27, 28], [27, 17]], r: 6, soft: 2.2, z: 1 },
        head: { parent: 'torso', pivot: [27, 15], cap: [[27, 13], [27, 6]], r: 6.5, soft: 2, z: 2 },
        wingL: { parent: 'torso', pivot: [19, 13], cap: [[14, 9], [5, 25]], r: 5, soft: 1.6, z: 0.3, blend: 5 },
        wingR: { parent: 'torso', pivot: [35, 13], cap: [[40, 9], [47, 25]], r: 5, soft: 1.6, z: 0.3, mirror: true, blend: 5 },
        armR: { parent: 'torso', pivot: [33, 19], cap: [[34, 22], [35, 28]], r: 2.4, soft: 1.2, z: 1.5, mirror: true },
        armL: { parent: 'torso', pivot: [21, 19], cap: [[20, 22], [17, 28]], r: 2.6, soft: 1.2, z: 3 },
        sword: { parent: 'armL', pivot: [16, 28], cap: [[14, 29], [1, 35]], r: 2.2, soft: 1.2, z: 3.5, blend: 3 },
      },
    },
    lore: '해의 심장을 쥔 자. 일곱 재앙을 부하로 부리며, 영원한 황혼을 황금으로 굳히려 한다.',
  },
];

export const DIFFS = ['Ⅰ', 'Ⅱ', 'Ⅲ', 'Ⅳ', 'Ⅴ'];
export const diffScale = (d) => ({ hp: 1 + 0.75 * d + 0.25 * d * d, atk: 1 + 0.35 * d, gems: 120 + 60 * d, dust: 120 + 90 * d, xp: 40 + 25 * d });

// 보스 밸런스 손잡이. 여기 숫자만 바꾸면 모든 보스에 한꺼번에 적용된다.
export const BOSS_BAL = {
  atk: 6,           // 보스 공격력 배율
  hp: 1.45,         // 보스 체력 배율
  tierHp: 0.1,       // 지역이 하나 뒤로 갈 때마다 체력 +10%
  tierAtk: 0.28,     // 지역이 하나 뒤로 갈 때마다 공격력 +28%
  rest: [1.5, 1.05], // 패턴 사이 쉬는 시간(1페이즈, 2페이즈)
  restRand: 0.6,     // 쉬는 시간 흔들림
  stagger: 220,      // 첫 경직까지 필요한 경직치
  stagGrow: 1.5,     // 경직이 터질 때마다 다음 경직치 배율
  groggy: 2.6,       // 경직 시간(초)
  necro: 0.16,       // 묘지기가 장판에 같이 맞을 때 잃는 최대 체력 비율(보스 기본 공격 1회 기준)
};
