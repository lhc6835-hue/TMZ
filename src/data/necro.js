// 묘지기(주인공 강령술사)의 성장. 레벨 1~80, 모습은 여러 레벨에 걸쳐 한 번씩만 천천히 바뀐다.
// 단계가 오를 때마다 새 술법이 더해지고, 앞 단계 술법도 그대로 이어진다(누적).
export const NECRO_MAX_LV = 80;
export const NECRO_STAGES = [
  { id: 'apprentice', lv: 1, name: '견습 강령술사', strip: '1_apprentice.png', fw: 16, fh: 13, frames: 6, float: false, glow: '#e8d8b0',
    spell: '영혼 불씨', desc: '해골 지팡이 끝에서 6초마다 작은 영혼 불씨를 쏴요.' },
  { id: 'necromancer', lv: 12, name: '강령술사', strip: '2_necromancer.png', fw: 16, fh: 13, frames: 6, float: false, glow: '#9ae64a',
    spell: '영혼탄', desc: '영혼석의 힘을 깨워 불씨가 영혼탄 두 발로 바뀌고, 마나가 5% 빨리 차요.' },
  { id: 'death_lord', lv: 28, name: '망령 군주', strip: '3_death_lord.png', fw: 16, fh: 13, frames: 6, float: false, glow: '#9ae64a',
    spell: '맴도는 망령', desc: '망령 둘이 보스 주위를 맴돌며 1초마다 갉아먹어요.' },
  { id: 'lich', lv: 46, name: '리치', strip: '4_lich.png', fw: 16, fh: 15, frames: 5, float: true, glow: '#b4ff6a',
    spell: '죽음의 파동', desc: '육신을 버리고 떠올라 12초마다 죽음의 파동으로 보스를 휘청이게 해요.' },
  { id: 'lich_king', lv: 66, name: '리치 왕', strip: '5_lich_king.png', fw: 20, fh: 18, frames: 5, float: true, glow: '#d4ff8a',
    spell: '군단 기상', desc: '30초마다 쓰러진 좀비를 둘까지 되살리고 마나 2를 돌려받아요.' },
];
export const necroStage = (lv) => { let s = 0; NECRO_STAGES.forEach((st, i) => { if (lv >= st.lv) s = i; }); return s; };
// 레벨별 수치: 술법 위력은 레벨에 따라 조금씩 오른다(단계 사이에서도 성장이 느껴지게)
export const necroPower = (lv) => ({ spark: 9 + lv * 1.3, bolt: 12 + lv * 1.5, wraith: 7 + lv * 0.7, wave: 50 + lv * 3.2, hp: 100 + lv * 4, regen: 1 + Math.min(0.3, lv * 0.01) });
// 레벨업 경험치: 초반은 빠르게, 뒤로 갈수록 천천히
export const necroXpNeed = (lv) => Math.round(60 + lv * 22 + lv * lv * 1.6);
