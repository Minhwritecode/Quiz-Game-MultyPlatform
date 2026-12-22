import { createSocialRefreshQueue, type SocialRefresh } from './socialRefresh';

it('coalesces duplicate notifications and unions story and post changes', async () => {
  const read = jest.fn(async (_kind: SocialRefresh) => {});
  const queue = createSocialRefreshQueue(read);
  await Promise.all(Array.from({ length: 20 }, () => queue.request('stories')));
  expect(read.mock.calls).toEqual([['stories']]);
  await Promise.all([queue.request('posts'), queue.request('stories')]);
  await Promise.all([queue.request('posts'), queue.request(), queue.request('stories')]);
  expect(read.mock.calls).toEqual([['stories'], ['feed'], ['directory']]);
});

it('serializes a single trailing request for a burst arriving mid-refresh', async () => {
  let complete!: () => void;
  const wait = new Promise<void>(resolve => { complete = resolve; });
  const read = jest.fn(async (_kind: SocialRefresh) => wait);
  const queue = createSocialRefreshQueue(read);
  const first = queue.request('posts');
  await Promise.resolve();
  for (let i = 0; i < 20; i++) void queue.request('stories');
  expect(read.mock.calls).toEqual([['posts']]);
  complete();
  await first;
  expect(read.mock.calls).toEqual([['posts'], ['stories']]);
});

it('drops queued invalidations after logout', async () => {
  const read = jest.fn(async () => {});
  const queue = createSocialRefreshQueue(read);
  const pending = queue.request('posts');
  queue.dispose();
  await pending;
  expect(read).not.toHaveBeenCalled();
});
