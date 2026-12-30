'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const discoverScript = read('public/js/modules/05-playback/03-home-discover-weather.js');
const dashboardScript = read('public/js/modules/05-playback/03a-home-dashboard.js');
const playlistDetailScript = read('public/js/modules/06-lyrics/02-playlist-detail.js');

function namedFunctionSource(source, name) {
  const match = source.match(new RegExp(`(?:async\\s+)?function\\s+${name}\\s*\\(`));
  assert.ok(match, `expected function ${name}()`);
  const start = match.index;
  let idx = source.indexOf('{', start);
  assert.ok(idx >= 0, `expected body for ${name}()`);
  let depth = 0;
  for (; idx < source.length; idx += 1) {
    const ch = source[idx];
    if (ch === '{') depth += 1;
    else if (ch === '}') {
      depth -= 1;
      if (depth === 0) return source.slice(start, idx + 1);
    }
  }
  assert.fail(`unterminated function ${name}()`);
}

function makeElement() {
  const attrs = new Map();
  const classes = new Set();
  return {
    textContent: '',
    innerHTML: '',
    style: {},
    setAttribute(k, v) { attrs.set(k, String(v)); },
    getAttribute(k) { return attrs.get(k); },
    classList: {
      add(c) { classes.add(c); },
      remove(c) { classes.delete(c); },
      toggle(c, on) {
        if (on) classes.add(c);
        else classes.delete(c);
      },
      contains(c) { return classes.has(c); },
    },
    focus() { this.focused = true; },
    querySelector() { return makeElement(); },
  };
}

test('loadHomeDiscover never falls back to QQ or non-NetEase playlists when NetEase is logged out', async () => {
  const context = {
    homeDiscoverToken: 0,
    homeDiscoverState: { loading: false, loaded: false, loggedIn: false, mode: 'starter', songs: [], playlists: [], podcasts: [], error: '', updatedAt: 0 },
    loginStatus: { loggedIn: false },
    userPlaylists: [
      { id: '123', provider: 'qq', name: 'QQ 音乐 · 我的喜欢', trackCount: 132 },
      { id: '456', provider: 'netease', name: '网易云歌单', trackCount: 10 },
    ],
    normalizePlaylistProvider: (p) => (p === 'qq' ? 'qq' : 'netease'),
    hasAnyPlatformLogin: () => true,
    cloneSong: (s) => ({ ...s }),
    renderHomeDiscover: () => {},
    apiJson: async () => ({ loggedIn: false, dailySongs: [], playlists: [], podcasts: [] }),
    console,
  };
  vm.createContext(context);
  vm.runInContext(namedFunctionSource(discoverScript, 'loadHomeDiscover'), context);

  await context.loadHomeDiscover(true);
  assert.equal(context.homeDiscoverState.loggedIn, true);
  assert.deepEqual(Array.from(context.homeDiscoverState.playlists), []);
});

test('renderHomePlatformRecommendations keeps QQ playlists out of NetEase tab and renders them under QQ tab', () => {
  const mask = makeElement();
  const list = makeElement();
  const status = makeElement();
  const tabs = [makeElement(), makeElement()];
  tabs[0].setAttribute('data-home-recommend-source', 'netease');
  tabs[1].setAttribute('data-home-recommend-source', 'qq');

  const context = {
    document: {
      getElementById(id) {
        if (id === 'home-platform-recommend-mask') return mask;
        if (id === 'home-platform-recommend-list') return list;
        if (id === 'home-platform-recommend-status') return status;
        return null;
      },
      querySelectorAll() { return tabs; },
    },
    homePlatformRecommendationState: { source: 'netease', neteaseLoading: false, qqLoading: false, feeds: {} },
    homeDiscoverState: {
      loading: false,
      loaded: true,
      loggedIn: true,
      error: '',
      songs: [],
      playlists: [
        { id: '999', provider: 'qq', name: 'QQ 音乐 · 我的喜欢', trackCount: 132 },
      ],
    },
    loginStatus: { loggedIn: false },
    qqLoginStatus: { loggedIn: true },
    userPlaylists: [
      { id: '999', provider: 'qq', name: 'QQ 音乐 · 我的喜欢', trackCount: 132 },
      { id: '888', provider: 'netease', name: '喜欢的音乐', trackCount: 12 },
    ],
    normalizePlaylistProvider: (p) => (['qq', 'kugou', 'qishui', 'spotify', 'mineradio'].includes(p) ? p : 'netease'),
    escHtml: (s) => String(s ?? ''),
    cssImageUrl: (s) => String(s ?? ''),
    compactHomeCount: (n) => String(n),
    homeDashboardSubtitle: () => '',
    homeDashboardSongCover: () => '',
    renderHomePlatformDailyWindow: () => {},
  };
  vm.createContext(context);
  for (const name of [
    'homePlatformRecommendationSourceLabel',
    'homePlatformRecommendationFeedConfig',
    'homePlatformPlaylistProvider',
    'homePlatformQqPlaylists',
    'homePlatformRecommendationCard',
    'homePlatformRecommendationEmptyHtml',
    'renderHomePlatformRecommendations',
  ]) {
    vm.runInContext(namedFunctionSource(dashboardScript, name), context);
  }

  context.renderHomePlatformRecommendations();
  assert.equal(list.innerHTML.includes('QQ 音乐 · 我的喜欢'), false);
  assert.equal(list.innerHTML.includes('网易云推荐歌单'), false);
  assert.match(list.innerHTML, /登录网易云后可读取推荐歌单与每日推荐/);

  context.homePlatformRecommendationState.source = 'qq';
  context.renderHomePlatformRecommendations();
  assert.match(status.textContent, /已同步 1 个 QQ 音乐歌单/);
  assert.match(list.innerHTML, /data-home-recommend-kind="qq-playlist"/);
  assert.match(list.innerHTML, /QQ 音乐 · 我的喜欢/);
  assert.equal(list.innerHTML.includes('喜欢的音乐'), false);
});

test('openHomePlatformQqPlaylist loads the playlist with qq provider prefix', () => {
  const calls = [];
  const context = {
    homeForcedOpen: true,
    homeSuppressed: true,
    userPlaylists: [
      { id: '12345', provider: 'qq', name: 'QQ 音乐 · 我的喜欢' },
      { id: '67890', provider: 'netease', name: 'NE 歌单' },
    ],
    normalizePlaylistProvider: (p) => (p === 'qq' ? 'qq' : 'netease'),
    playlistPanelProviderId: (provider, id) => (provider === 'qq' ? `qq:${id}` : id),
    setHomeControlsLocked: (v) => calls.push(['lock', v]),
    openPlaylistPanelTab: (tab, focus) => calls.push(['tab', tab, focus]),
    loadPlaylistIntoQueueById: (id, autoplay, name) => calls.push(['load', id, autoplay, name]),
  };
  vm.createContext(context);
  for (const name of ['homePlatformPlaylistProvider', 'homePlatformQqPlaylists', 'openHomePlatformQqPlaylist']) {
    vm.runInContext(namedFunctionSource(dashboardScript, name), context);
  }

  context.openHomePlatformQqPlaylist(0);
  assert.deepEqual(calls, [
    ['lock', false],
    ['tab', 'playlists', true],
    ['load', 'qq:12345', true, 'QQ 音乐 · 我的喜欢'],
  ]);
});

test('openHomePlatformRecommendations defaults to qq when only QQ Music is logged in', () => {
  const mask = makeElement();
  let requestedSource = null;
  const context = {
    document: { activeElement: null, getElementById: () => mask },
    homePlatformRecommendationState: { open: false, source: 'netease', previousFocus: null },
    loginStatus: { loggedIn: false },
    qqLoginStatus: { loggedIn: true },
    qishuiLoginStatus: { loggedIn: false, configured: false },
    kugouLoginStatus: { loggedIn: false },
    bindHomePlatformRecommendationControls: () => {},
    loadHomePlatformRecommendations: (source) => { requestedSource = source; },
    setTimeout: () => 0,
  };
  vm.createContext(context);
  vm.runInContext(namedFunctionSource(dashboardScript, 'openHomePlatformRecommendations'), context);

  context.openHomePlatformRecommendations();
  assert.equal(requestedSource, 'qq');
});

test('renderUserPlaylistsList refreshes open QQ recommendation view', () => {
  assert.match(
    namedFunctionSource(playlistDetailScript, 'renderUserPlaylistsList'),
    /homePlatformRecommendationState\.source\s*===\s*'qq'[\s\S]*?renderHomePlatformRecommendations\s*\(\s*\)/
  );
});
