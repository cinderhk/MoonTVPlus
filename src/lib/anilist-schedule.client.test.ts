import {
  findBangumiTitleMatch,
  GetAniListScheduleData,
  indexBangumiTitles,
} from './anilist-schedule.client';
import type {
  BangumiCalendarData,
  BangumiScheduleItem,
} from './bangumi.client';

const originalFetch = global.fetch;
const originalTimeout = AbortSignal.timeout;

beforeAll(() => {
  // Jest 27's jsdom predates AbortSignal.timeout; requests are mocked here.
  if (!originalTimeout)
    Object.defineProperty(AbortSignal, 'timeout', {
      configurable: true,
      value: () => new AbortController().signal,
    });
});

afterAll(() => {
  if (!originalTimeout) Reflect.deleteProperty(AbortSignal, 'timeout');
});

afterEach(() => {
  global.fetch = originalFetch;
  localStorage.clear();
  jest.restoreAllMocks();
});

test('AniList groups broadcasts by Beijing week and caches until the next Beijing day', async () => {
  const now = Date.parse('2026-12-06T15:30:00Z'); // Sunday 23:30 in Beijing.
  jest.spyOn(Date, 'now').mockReturnValue(now);
  const fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({
      data: {
        Page: {
          pageInfo: { hasNextPage: false },
          airingSchedules: [
            {
              id: 123,
              airingAt: Date.parse('2026-12-06T15:00:00Z') / 1000,
              episode: 10,
              media: {
                title: { native: '测试番', romaji: 'Test' },
                synonyms: [],
                coverImage: { large: 'https://cdn.test/cover.jpg' },
                averageScore: 84,
                startDate: { year: 2026 },
              },
            },
          ],
        },
      },
    }),
  });
  global.fetch = fetch;
  const result = await GetAniListScheduleData();
  expect(result.expiresAt).toBe(Date.parse('2026-12-06T16:00:00Z'));
  expect(result.data.days[0].date).toBe('2026-11-30');
  expect(result.data.days[6].slots[0]).toMatchObject({
    time: '23:00',
    items: [
      { id: '123', name: '测试番', weekday: 6, episode: 10, rating: '8.4' },
    ],
  });
  const init = fetch.mock.calls[0][1];
  expect(init.credentials).toBe('omit');
  expect(JSON.parse(init.body).variables).toEqual({
    from: Date.parse('2026-11-29T16:00:00Z') / 1000 - 1,
    to: Date.parse('2026-12-06T16:00:00Z') / 1000,
    page: 1,
  });
  expect(await GetAniListScheduleData()).toEqual(result);
  expect(fetch).toHaveBeenCalledTimes(1);
});

test('AniList does not cache GraphQL failures as an empty successful schedule', async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: true,
    json: async () => ({ errors: [{ message: 'unavailable' }] }),
  });
  await expect(GetAniListScheduleData()).rejects.toThrow(
    '未返回有效的时刻表数据'
  );
  expect(localStorage.length).toBe(0);
});

test('title matching understands season notation without merging different seasons or ambiguous names', () => {
  const index = indexBangumiTitles([
    {
      items: [
        { id: 1, name: 'Anime 第二季', name_cn: '动画 第二季' },
        { id: 2, name: 'Shared', name_cn: '同名' },
        { id: 3, name: 'Other', name_cn: '同名' },
      ],
    },
  ] as BangumiCalendarData[]);
  const item = (name: string, alternateTitles: string[] = []) =>
    ({ name, alternateTitles } as BangumiScheduleItem);
  expect(findBangumiTitleMatch(item('Anime Season 2'), index)?.id).toBe(1);
  expect(
    findBangumiTitleMatch(item('Anime III', ['Anime Season 2']), index)
  ).toBeUndefined();
  expect(findBangumiTitleMatch(item('同名'), index)).toBeUndefined();
});
