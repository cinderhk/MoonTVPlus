/** @jest-environment node */

import { parseYucSchedule } from './yuc-schedule.server';

const now = new Date('2026-12-02T12:00:00Z');
const card = (name: string, time: string) => `
  <div><div class="div_date"><span class="imgep">10/3首播</span>
    <span class="imgtext4">${time}</span><img data-src="/covers/anime.jpg">
  </div><table><tr><td class="date_title_1">${name}</td></tr></table></div>`;

test('YUC groups late night broadcasts into the following weekday and sorts slots', () => {
  const result = parseYucSchedule(
    `<!-- 周日 -->
    ${card('深夜番', '25:30')}
    <!-- 周一 -->${card('晚间番', '23:00')}${card('下午番', '18:00')}`,
    now
  );
  const monday = result.days[0];
  expect(monday.slots.map((slot) => slot.time)).toEqual([
    '01:30',
    '18:00',
    '23:00',
  ]);
  expect(monday.slots[0].items[0]).toMatchObject({
    name: '深夜番',
    weekday: 0,
    time: '01:30',
    air_date: '2026-10-03',
    images: { large: 'https://yuc.wiki/covers/anime.jpg' },
  });
  expect(result.days[6].slots).toEqual([]);
});

test('YUC retains online release labels and rejects pages without usable broadcasts', () => {
  const result = parseYucSchedule(
    `<!-- 网络放送&其他 -->
    <div><div class="div_date_"><img src="https://cdn.test/poster.jpg"></div>
      <span class="pmfs2">1/5 全集上线</span>
      <table><tr><td class="date_title_1">网络番<br>特别篇</td></tr></table>
    </div><!-- 新番介绍部分 -->`,
    now
  );
  expect(result.online).toEqual([
    expect.objectContaining({
      name: '网络番 特别篇',
      weekday: -1,
      scheduleLabel: '1/5 全集上线',
      air_date: '2027-01-05',
    }),
  ]);
  expect(() =>
    parseYucSchedule('<!-- 周一 -->' + card('错误时间', '18:99'), now)
  ).toThrow('未解析到时刻表条目');
});
