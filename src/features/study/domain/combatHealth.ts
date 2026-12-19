export const MAX_HP = 100;

// A single roll per resolved mistake. Equal odds for the player and the bots.
export function takeHit(hp: number, roll = Math.random()) {
  const critical = roll >= 0.89;
  let damage: number;
  if (roll >= 0.99) damage = MAX_HP;
  else if (critical) damage = 35 + Math.floor((roll - 0.89) * 260);
  else if (roll >= 0.45) damage = 13 + Math.floor((roll - 0.45) * 13 / 0.44);
  else damage = 5 + Math.floor(roll * 8 / 0.45);
  const remaining = Math.max(0, hp - damage);
  return { remaining, damage: hp - remaining, critical };
}
