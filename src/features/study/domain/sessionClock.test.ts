import { createPomodoro, elapsedSeconds, matchReward } from './sessionClock';

const focus = 25 * 60_000;
const rest = 5 * 60_000;

it('handles an overdue tick once and waits for a manual break start', () => {
  const grant = jest.fn();
  const clock = createPomodoro(grant);
  clock.toggle(100);
  clock.tick(100 + focus + rest);
  clock.tick(101 + focus + rest);
  expect(clock.getSnapshot()).toEqual({ running: false, mode: 'break', seconds: 300 });
  expect(grant).toHaveBeenCalledTimes(1);
  expect(grant).toHaveBeenCalledWith(40);
  clock.toggle(200 + focus + rest);
  clock.tick(200 + focus + 2 * rest);
  expect(clock.getSnapshot()).toEqual({ running: false, mode: 'focus', seconds: 1500 });
  expect(grant).toHaveBeenCalledTimes(1);
});

it('preserves fractions of a second across pauses and ignores stale ticks after reset', () => {
  const grant = jest.fn();
  const clock = createPomodoro(grant);
  clock.toggle(0);
  clock.toggle(focus - 150);
  expect(clock.getSnapshot().seconds).toBe(1);
  clock.tick(focus + 1500);
  expect(grant).not.toHaveBeenCalled();
  clock.toggle(focus + 2000);
  clock.tick(focus + 2150);
  expect(grant).toHaveBeenCalledTimes(1);
  clock.reset();
  clock.toggle(2 * focus);
  clock.reset();
  clock.tick(4 * focus);
  expect(grant).toHaveBeenCalledTimes(1);
});

it('uses elapsed time for the final match score even if no interval fired', () => {
  const seconds = elapsedSeconds(40, 25_999);
  expect(seconds).toBe(25);
  expect(elapsedSeconds(40, 30)).toBe(0);
  expect(matchReward(6, seconds, 4, false)).toBe(198);
  expect(matchReward(6, 300, 4, true)).toBe(320);
});
