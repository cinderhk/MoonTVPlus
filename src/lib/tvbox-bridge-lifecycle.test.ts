/** @jest-environment node */

import type { AdminConfig } from './admin.types';
import { getAdminVideoSources } from './admin-video-sources';
import { getConfig } from './config';
import { db } from './db';
import {
  getTVBoxBridgeEndpoint,
  listTVBoxBridgeLives,
} from './tvbox-bridge.server';
import { getActiveTVBoxBridgeConfigUrl } from './tvbox-bridge.shared';
import {
  clearTVBoxLiveSources,
  getLiveSource,
  syncTVBoxLiveSources,
} from './tvbox-live.server';

jest.mock('./config', () => ({ getConfig: jest.fn() }));
jest.mock('./db', () => ({ db: { saveAdminConfig: jest.fn() } }));
jest.mock('./tvbox-bridge.server', () => ({
  ...jest.requireActual('./tvbox-bridge.server'),
  listTVBoxBridgeLives: jest.fn(),
}));

type FixtureConfig = AdminConfig & {
  TVBoxBridgeConfig: NonNullable<AdminConfig['TVBoxBridgeConfig']>;
  LiveConfig: NonNullable<AdminConfig['LiveConfig']>;
};

function fixture(): FixtureConfig {
  return {
    SourceConfig: [
      { key: 'ordinary', name: '普通影视', api: 'https://vod.test' },
    ],
    TVBoxBridgeConfig: {
      Enabled: true,
      BaseUrl: 'https://bridge.test/',
      Token: 'test-token',
      ConfigUrl: ' https://subscription.test/config.json ',
      Sites: [{ key: 'fixture', name: '桥接影视' }],
    },
    LiveConfig: [
      {
        key: 'ordinary-live',
        name: '普通直播',
        url: 'https://live.test/list.m3u',
      },
      {
        key: 'bridge-live',
        name: '桥接直播',
        url: '',
        tvbox: {
          configUrl: 'https://subscription.test/config.json',
          index: 0,
          revision: '1',
        },
      },
    ],
  } as FixtureConfig;
}

beforeEach(() => {
  jest.clearAllMocks();
  clearTVBoxLiveSources(fixture());
});

test('disabling a subscription removes bridge video and live sources while retaining ordinary sources', async () => {
  const config = fixture();
  config.TVBoxBridgeConfig.Enabled = false;
  jest.mocked(getConfig).mockResolvedValue(config);
  expect(getAdminVideoSources(config).map((source) => source.key)).toEqual([
    'ordinary',
  ]);
  expect(await getTVBoxBridgeEndpoint()).toBeNull();
  expect(await getLiveSource('bridge-live')).toBeNull();
  expect(await syncTVBoxLiveSources()).toBe(0);
  expect(config.LiveConfig.map((source) => source.key)).toEqual([
    'ordinary-live',
  ]);
  expect(db.saveAdminConfig).toHaveBeenCalledWith(config);
  expect(listTVBoxBridgeLives).not.toHaveBeenCalled();
});

test('the admin can configure an enabled bridge before loading a subscription', async () => {
  const config = fixture();
  config.TVBoxBridgeConfig.ConfigUrl = '';
  jest.mocked(getConfig).mockResolvedValue(config);
  expect(await getTVBoxBridgeEndpoint()).toBeNull();
  expect(await getTVBoxBridgeEndpoint({ requireSubscription: false })).toEqual({
    baseUrl: 'https://bridge.test',
    token: 'test-token',
  });
  const bridge = config.TVBoxBridgeConfig;
  bridge.ConfigUrl = 'https://depot.test/index.json';
  bridge.Depot = { configUrl: bridge.ConfigUrl, entries: [] };
  expect(getActiveTVBoxBridgeConfigUrl(bridge)).toBeUndefined();
  bridge.SelectedDepotUrl = ' https://depot.test/site.json ';
  expect(getActiveTVBoxBridgeConfigUrl(bridge)).toBe(
    'https://depot.test/site.json'
  );
});

test('an in-flight live discovery cannot reintroduce sources after the bridge is disabled', async () => {
  const config = fixture();
  jest.mocked(getConfig).mockResolvedValue(config);
  let finish!: (
    value: Awaited<ReturnType<typeof listTVBoxBridgeLives>>
  ) => void;
  jest.mocked(listTVBoxBridgeLives).mockImplementation(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  const discovery = syncTVBoxLiveSources(true);
  // Allow getConfig and endpoint discovery to reach the held network request.
  for (let step = 0; step < 10 && !finish; step++) await Promise.resolve();
  expect(finish).toBeDefined();
  config.TVBoxBridgeConfig.Enabled = false;
  clearTVBoxLiveSources(config);
  finish({
    configUrl: 'https://subscription.test/config.json',
    lives: [{ name: '延迟返回的直播', url: 'https://live.test/list.m3u' }],
  });
  expect(await discovery).toBe(0);
  expect(config.LiveConfig.map((source) => source.key)).toEqual([
    'ordinary-live',
  ]);
});
