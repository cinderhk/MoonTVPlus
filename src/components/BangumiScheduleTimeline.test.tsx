import { render, screen, waitFor } from '@testing-library/react';

import { GetAniListScheduleData } from '@/lib/anilist-schedule.client';
import {
  type BangumiScheduleData,
  GetBangumiCalendarData,
  GetBangumiScheduleData,
} from '@/lib/bangumi.client';

import BangumiScheduleTimeline from './BangumiScheduleTimeline';

jest.mock('@/lib/anilist-schedule.client', () => ({
  ...jest.requireActual('@/lib/anilist-schedule.client'),
  GetAniListScheduleData: jest.fn(),
}));
jest.mock('@/lib/bangumi.client', () => ({
  ...jest.requireActual('@/lib/bangumi.client'),
  GetBangumiCalendarData: jest.fn(),
  GetBangumiScheduleData: jest.fn(),
}));
jest.mock('@/components/ImagePlaceholder', () => ({
  ImagePlaceholder: () => null,
}));
jest.mock('@/components/VideoCard', () => ({
  __esModule: true,
  default: ({
    title,
    posterCaption,
  }: {
    title: string;
    posterCaption?: string;
  }) => (
    <div>
      {title} {posterCaption}
    </div>
  ),
}));

const previousConfig = window.RUNTIME_CONFIG;
function schedule(title = ''): BangumiScheduleData {
  return {
    generatedAt: 1,
    season: 'fall',
    year: 2026,
    unknown: [],
    days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(
      (en, weekday) => ({
        en,
        cn: en,
        unknown: [],
        slots: title
          ? [
              {
                time: '20:00',
                items: [
                  {
                    id: `${weekday}`,
                    name: `${title}-${en}`,
                    name_cn: '',
                    weekday,
                  },
                ],
              },
            ]
          : [],
      })
    ),
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(GetBangumiCalendarData).mockResolvedValue([]);
});
afterEach(() => {
  window.RUNTIME_CONFIG = previousConfig;
});

test('automatic schedule selection falls back from unavailable AniList and empty Bangumi to YUC', async () => {
  window.RUNTIME_CONFIG = {
    ...previousConfig,
    ANIME_SCHEDULE_DATA_SOURCE: 'auto',
  };
  jest.mocked(GetAniListScheduleData).mockRejectedValue(new Error('offline'));
  jest
    .mocked(GetBangumiScheduleData)
    .mockImplementation(async (source) =>
      source === 'yuc' ? schedule('YUC') : schedule()
    );
  const view = render(<BangumiScheduleTimeline weekday='Mon' />);
  await screen.findByText('YUC-Mon');
  expect(jest.mocked(GetBangumiScheduleData).mock.calls).toEqual([
    ['bangumi'],
    ['yuc'],
  ]);
  view.rerender(<BangumiScheduleTimeline weekday='Tue' />);
  await screen.findByText('YUC-Tue');
  expect(GetAniListScheduleData).toHaveBeenCalledTimes(1);
  expect(GetBangumiScheduleData).toHaveBeenCalledTimes(2);
});

test('a configured Bangumi source keeps its unknown-time entries and does not request AniList', async () => {
  window.RUNTIME_CONFIG = {
    ...previousConfig,
    ANIME_SCHEDULE_DATA_SOURCE: 'bangumi',
  };
  const data = schedule();
  data.days[0].unknown = [
    { id: '123', name: '时间待定番', name_cn: '', weekday: 0 },
  ];
  jest.mocked(GetBangumiScheduleData).mockResolvedValue(data);
  render(<BangumiScheduleTimeline weekday='Mon' />);
  await screen.findByText('时间待定番');
  await waitFor(() =>
    expect(GetBangumiScheduleData).toHaveBeenCalledWith('bangumi')
  );
  expect(GetAniListScheduleData).not.toHaveBeenCalled();
  expect(GetBangumiCalendarData).not.toHaveBeenCalled();
});
