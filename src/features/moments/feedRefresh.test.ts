import { feedRefresh } from './feedRefresh';

it('coalesces polls and duplicate revisions but replays an invalidation that raced a read', async () => {
  let finish!: () => void;
  const read = jest
    .fn()
    .mockImplementationOnce(
      () =>
        new Promise<void>((done) => {
          finish = done;
        }),
    )
    .mockResolvedValue(undefined);
  const queue = feedRefresh(read);
  const snapshot = queue.refresh();
  queue.refresh(false);
  queue.invalidate('r1');
  queue.invalidate('r2');
  queue.invalidate('r2');
  expect(read).toHaveBeenCalledTimes(1);
  finish();
  await snapshot;
  expect(read).toHaveBeenCalledTimes(2);
  queue.invalidate('r2');
  expect(read).toHaveBeenCalledTimes(2);
  await queue.refresh();
  expect(read).toHaveBeenCalledTimes(3);
});

it('does not perform trailing reads after closing or changing the account', async () => {
  const read = jest.fn(async () => {});
  const queue = feedRefresh(read);
  const current = queue.refresh();
  queue.invalidate('changed');
  queue.dispose();
  await current;
  await queue.refresh();
  expect(read).toHaveBeenCalledTimes(1);
});
