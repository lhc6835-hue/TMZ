// 진행 곡선: 지역마다 잡몹 구역 1~5 → 보스. 모든 수치(잡몹 세기·보상)는 '필요 전력' 하나에서 나온다.
// 전력 1 = 시작 덱 Lv1. 지역 보스를 꽤 이길 만한 덱 전력(시뮬 기준)이 NEED이고,
// 잡몹 구역은 앞 보스와 이번 보스 사이를 기하급수로 잇는다 → 구역 하나 깰 때마다 조금씩 세진다.
export const STAGES = 5;
export const NEED = [1.0, 1.3, 1.6, 2.6, 3.4, 3.8, 4.4, 8.0]; // frost mire crater keep altar abyss harbor throne
export const stagePower = (tier, s) => {
  const prev = tier > 0 ? NEED[tier - 1] : 0.75, need = NEED[Math.min(tier, NEED.length - 1)];
  return s >= STAGES ? need : prev * Math.pow(need / prev, (s + 1) / (STAGES + 1));
};
// 보상: 뼛가루는 전력에 가파르게 비례(강화 비용 곡선을 따라가도록), 영혼석은 완만하게
export const stageReward = (tier, s, diff = 0) => {
  const P = stagePower(tier, s) * (1 + 0.5 * diff), boss = s >= STAGES;
  return {
    dust: Math.round(220 * Math.pow(P, 1.8) * (boss ? 2.5 : 1)),
    gems: Math.round((boss ? 40 : 8) + 3 * P),                  // 반복 클리어마다
    first: Math.round(boss ? 150 + 75 * diff : 40 + 12 * P),   // 첫 클리어
    xp: Math.round((boss ? 60 : 22) * Math.pow(P, 0.8)),
  };
};
