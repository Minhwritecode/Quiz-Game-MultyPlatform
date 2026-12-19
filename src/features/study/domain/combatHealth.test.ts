import { MAX_HP, takeHit } from './combatHealth';

it('allows both a one-hit knockout and seven glancing hits', () => {
  expect(takeHit(MAX_HP, 0.99)).toEqual({ remaining: 0, damage: 100, critical: true });
  let hp = MAX_HP;
  for (let hit = 0; hit < 7; hit++) hp = takeHit(hp, 0.44).remaining;
  expect(hp).toBe(16);
});

it('caps the displayed loss at remaining HP and distinguishes critical hits', () => {
  expect(takeHit(8, 0.95)).toEqual({ remaining: 0, damage: 8, critical: true });
  expect(takeHit(MAX_HP, 0.89).damage).toBeGreaterThan(takeHit(MAX_HP, 0.88).damage);
  expect(takeHit(0, 0.6).remaining).toBe(0);
});
