export const ELO_START = 1200;
export const ELO_K = 32;

export function expectedScore(eloA, eloB) {
  return 1 / (1 + Math.pow(10, (eloB - eloA) / 400));
}

export function eloDelta(eloA, eloB, scoreA, k = ELO_K) {
  const ea = expectedScore(eloA, eloB);
  return {
    a: Math.round(k * (scoreA - ea)),
    b: Math.round(k * (1 - scoreA - (1 - ea))),
  };
}
