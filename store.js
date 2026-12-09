// 青番 Web · 本地数据层（对齐 AppState/Store）
// - 全局项：引导标记、主题
// - 账号隔离项：资料 / 待办 / 专注记录 / 每日统计 / 挑战 / 徽章 / 房间专注
//   key = qingfan:<base>:<userKey>；userKey 登录=手机号，游客=guest-<设备id>
(function () {
  'use strict';

  var NS = 'qingfan:';

  var THEMES = {
    green: { name: '青番绿', desc: '清新自然' },
    dark: { name: '薄暮紫', desc: '温柔暮色' },
    dawn: { name: '晨光暖', desc: '温暖明亮' },
    ocean: { name: '静谧蓝', desc: '冷静理性' },
  };
  var THEME_KEYS = ['green', 'dark', 'dawn', 'ocean'];

  var BACKGROUNDS = [
    { key: 'sky', name: '天空', from: '#3E7BB5', to: '#86BCE4' },
    { key: 'mist', name: '晨雾', from: '#A9C79E', to: '#DCEBD2' },
    { key: 'dusk', name: '夕阳', from: '#E8A98D', to: '#C9604F' },
  ];
  var WHITE_NOISES = [
    { key: 'forest', name: '森林', icon: '🍃' },
    { key: 'rain', name: '雨声', icon: '🌧' },
    { key: 'wave', name: '海浪', icon: '🌊' },
    { key: 'mute', name: '静音', icon: '🔇' },
  ];
  var DURATIONS = [25, 15, 5, 1];
  var INTERRUPT_REASONS = ['临时有事', '手机打断', '失去状态', '饿了/累了', '其它'];
  var DIFFICULTY = { easy: '轻松', medium: '适中', hard: '困难' };
  // ===== 徽章（三端统一，2026-10-13）=====
  // 阈值口径与鸿蒙端 Types.BADGE_TIER_GOALS、小程序端 BADGE_CATALOG 完全一致：
  // b1 连续签到天数 / b2 累计番茄个数 / b3 累计专注分钟 / b4 月度冠军次数。
  var BADGE_TIER_NAMES = ['未解锁', '青铜', '白银', '黄金', '钻石'];
  var BADGE_MATERIALS = ['stone', 'bronze', 'silver', 'gold', 'diamond'];
  var BADGE_TIER_GOALS = {
    b1: [7, 14, 30, 60],
    b2: [10, 50, 200, 500],
    b3: [6000, 12000, 30000, 60000],
    b4: [1, 2, 3, 5],
  };
  var BADGE_CATALOG = [
    { id: 'b1', name: '连续 7 天', icon: '🔥', iconKey: 'flame', unit: '天', desc: '连续签到越久，徽章等级越高' },
    { id: 'b2', name: '番茄丰收', icon: '🍅', iconKey: 'tomato', unit: '个', desc: '收获的番茄越多，徽章等级越高' },
    { id: 'b3', name: '专注达人', icon: '⭐', iconKey: 'star', unit: '分钟', desc: '专注越久，徽章等级越高' },
    { id: 'b4', name: '月度冠军', icon: '🏆', iconKey: 'trophy', unit: '次', desc: '夺冠次数越多，徽章等级越高' },
  ];
  // 徽章材质配色：未解锁(灰) / 青铜 / 白银 / 黄金 / 钻石
  // 与小程序端 BADGE_MATERIALS、鸿蒙端 CoinBadge 的 TIERS 是同一套观感，三端配色一致。
  var BADGE_TIER_COLORS = [
    { key: 'stone', name: '未解锁', face: '#D5D9DE', face2: '#C2C7CE', side: [155, 161, 169], glyph: '#7A8088' },
    { key: 'bronze', name: '青铜', face: '#CE9367', face2: '#B87B4E', side: [143, 90, 49], glyph: '#6E4520' },
    { key: 'silver', name: '白银', face: '#DDE2E9', face2: '#C3CAD3', side: [152, 161, 172], glyph: '#6B7480' },
    { key: 'gold', name: '黄金', face: '#F3CB5C', face2: '#E9B83A', side: [190, 143, 30], glyph: '#8A6410' },
    { key: 'diamond', name: '钻石', face: '#8ED9EC', face2: '#6CC6E0', side: [63, 151, 178], glyph: '#2A7189' },
  ];

  // 番茄园等级（按累计收获番茄数）
  var TOMATO_LEVELS = [
    { at: 0, name: '番茄幼苗' },
    { at: 10, name: '小番茄园' },
    { at: 50, name: '茂盛番茄园' },
    { at: 150, name: '番茄农场' },
  ];
  var POMODOROS_PER_TOMATO = 10;

  function userKey() {
    var a = window.QingfanAuth;
    if (a && a.isLoggedIn()) return a.getUserId();
    if (a) return 'guest-' + a.getUserId();
    return 'guest';
  }

  function raw(k, def) {
    try { var s = localStorage.getItem(k); return s == null ? def : JSON.parse(s); }
    catch (e) { return def; }
  }
  function write(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ }
  }

  var Store = {
    userKey: userKey,
    get: function (k, def) { return raw(NS + k, def); },
    set: function (k, v) { write(NS + k, v); },
    acct: function (k, def) { return raw(NS + k + ':' + userKey(), def); },
    setAcct: function (k, v) { write(NS + k + ':' + userKey(), v); },
  };

  // ---- 云端同步（三端互通：待办 / 专注记录 / 统计 / 资料）----
  function isLogged() {
    var a = window.QingfanAuth;
    return !!(a && a.isLoggedIn());
  }
  function push(action, payload) {
    if (!isLogged() || !window.QingfanApi) return;
    try {
      var p = window.QingfanApi.call(action, payload);
      if (p && p.catch) p.catch(function () {});
    } catch (e) { /* ignore */ }
  }
  var _lastPull = 0;
  function cloudPull(force) {
    if (!isLogged() || !window.QingfanApi) return Promise.resolve(false);
    var now = Date.now();
    if (!force && now - _lastPull < 5000) return Promise.resolve(false);
    _lastPull = now;
    return window.QingfanApi.call('data.pull', {}).then(function (d) {
      if (!d) return false;
      if (Array.isArray(d.tasks)) Store.setAcct('tasks', d.tasks);
      if (Array.isArray(d.records)) Store.setAcct('records', d.records);
      if (d.stats && typeof d.stats === 'object') Store.setAcct('stats', mergeStats(Store.acct('stats', {}), d.stats));
      if (d.profile && typeof d.profile === 'object' && Object.keys(d.profile).length) {
        var local = Store.acct('profile', {}) || {};
        var remote = Object.assign({}, d.profile);
        // 月度冠军跨设备合并：月份取并集，次数取较大值
        var lm = Array.isArray(local.championMonths) ? local.championMonths : [];
        var rm = Array.isArray(remote.championMonths) ? remote.championMonths : [];
        var mergedMonths = [];
        lm.concat(rm).forEach(function (m) { if (mergedMonths.indexOf(m) < 0) mergedMonths.push(m); });
        remote.championMonths = mergedMonths;
        remote.championCount = Math.max(remote.championCount || 0, local.championCount || 0, mergedMonths.length);
        Store.setAcct('profile', Object.assign({}, local, remote));
        // 档案合并完还要把昵称回写到登录态：auth 里那份是「登录那一刻」的快照，
        // 页面渲染 / 自习室昵称都会读它，不同步就会把刚拉下来的新昵称盖回去。
        if (remote.nickname && window.QingfanAuth && window.QingfanAuth.setNickname
          && window.QingfanAuth.getNickname() !== String(remote.nickname)) {
          window.QingfanAuth.setNickname(String(remote.nickname));
        }
      }
      return true;
    }).catch(function () { return false; });
  }

  // ---- 主题 ----
  function getTheme() {
    var t = Store.get('theme', 'green');
    return THEME_KEYS.indexOf(t) >= 0 ? t : 'green';
  }
  function setTheme(t) { Store.set('theme', t); applyTheme(t); }
  function applyTheme(t) {
    document.documentElement.setAttribute('data-theme', t || getTheme());
  }

  // ---- 日期 ----
  function pad(n) { return n < 10 ? '0' + n : '' + n; }
  function dateStr(d) {
    d = d || new Date();
    return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
  }
  function today() { return dateStr(new Date()); }

  // ---- 资料 ----
  function defaultProfile() {
    var a = window.QingfanAuth;
    var u = a && a.getUser();
    // 未登录时的占位昵称统一为「游客」，与卡片显示、鸿蒙端「访客」语义一致
    var nick = (u && (u.nickname || u.username)) || '游客';
    return {
      // 头像跟随昵称首字；按码点取，避免 emoji 昵称被劈成半个字符
      nickname: nick, avatarSeed: (Array.from(nick)[0] || '友'), bio: '把专注，种成一片番茄园',
      level: 1, exp: 0, nextLevelExp: 200, streak: 0, lastSignDate: '', signDates: [], notifyEnabled: true, bonusTrees: 0,
      championCount: 0, championMonths: [], tomatoCleared: 0,
    };
  }
  function getProfile() {
    var p = Store.acct('profile', null);
    if (!p) { p = defaultProfile(); Store.setAcct('profile', p); }
    // 兼容旧数据：游客档案早期用的是占位昵称「专注的你」，与卡片显示的「游客」不一致，
    // 会让「编辑资料」里预填的名字和卡片对不上，这里一次性归一。
    else if (!isLogged() && (!p.nickname || p.nickname === '专注的你')) {
      p.nickname = '游客';
      if (!p.avatarSeed || p.avatarSeed === '专') p.avatarSeed = '游';
      Store.setAcct('profile', p);
    }
    // 等级门槛一律按公式现算：档案里存着的 nextLevelExp 可能是旧标尺（或别的端写进来的）残留值
    var need = nextLevelExp(Math.max(1, Math.floor(p.level || 1)));
    if (p.nextLevelExp !== need) {
      p.nextLevelExp = need;
      Store.setAcct('profile', p);
    }
    return p;
  }
  function saveProfile(p) { Store.setAcct('profile', p); push('data.saveProfile', { profile: p }); }
  // 升级所需经验：每提升一级递增（与小程序端 / 鸿蒙端一致）
  function nextLevelExp(level) { return 200 + (level - 1) * 100; }

  // 等级阶段（仿小黑盒等级卡片分段，与小程序端 / 鸿蒙端一致）
  var LEVEL_TIERS = [
    { minLevel: 1,  name: '萌新叶',   color: '#6E9B57', bgFrom: '#4A6B3A', bgTo: '#2E4426' },
    { minLevel: 6,  name: '成长苗',   color: '#5B9B7E', bgFrom: '#3A6B52', bgTo: '#1F4435' },
    { minLevel: 11, name: '繁茂枝',   color: '#D9A441', bgFrom: '#8A6B1E', bgTo: '#4A380E' },
    { minLevel: 21, name: '参天木',   color: '#C08A4E', bgFrom: '#7A5420', bgTo: '#3E2A0E' },
    { minLevel: 31, name: '森林守护', color: '#7B6EA9', bgFrom: '#4A3E6B', bgTo: '#261E3A' },
    { minLevel: 51, name: '传说之森', color: '#E07A5F', bgFrom: '#8A3A2A', bgTo: '#3E1A14' },
  ];
  function tierOfLevel(level) {
    var t = LEVEL_TIERS[0];
    for (var i = 0; i < LEVEL_TIERS.length; i++) if (level >= LEVEL_TIERS[i].minLevel) t = LEVEL_TIERS[i];
    return t;
  }
  function levelInfo(p) {
    var need = nextLevelExp(p.level);
    return {
      level: p.level, exp: p.exp, need: need,
      pct: need > 0 ? Math.min(100, Math.round(p.exp / need * 100)) : 0,
      remain: Math.max(0, need - p.exp),
      tier: tierOfLevel(p.level),
    };
  }

  function addExp(n) {
    var p = getProfile();
    p.exp += n;
    while (p.exp >= nextLevelExp(p.level)) { p.exp -= nextLevelExp(p.level); p.level += 1; }
    p.nextLevelExp = nextLevelExp(p.level);
    saveProfile(p);
    return p;
  }

  // ---- 待办 ----
  function getTasks() { return Store.acct('tasks', []); }
  function saveTasks(t) { Store.setAcct('tasks', t); recordTaskHistory(t); push('data.saveTasks', { tasks: t }); }
  function uid() { return Date.now().toString(36) + Math.random().toString(36).slice(2, 6); }

  // 记录用户出现过的待办（记忆），用于离线推荐 / AI 换新
  function taskHistory() { return Store.acct('taskHistory', []); }
  function recordTaskHistory(tasks) {
    if (!Array.isArray(tasks) || !tasks.length) return;
    var hist = taskHistory();
    var seen = {};
    hist.forEach(function (h) { if (h && h.title) seen[h.title] = true; });
    var changed = false;
    tasks.forEach(function (t) {
      if (t && t.title && !seen[t.title]) {
        hist.push({ title: t.title, durationMin: t.durationMin || 25, difficulty: t.difficulty || 'medium' });
        seen[t.title] = true; changed = true;
      }
    });
    if (changed) Store.setAcct('taskHistory', hist.slice(-100));
  }

  // 引导待办文案（对齐 Web 端交互）
  var GUIDE_TEXTS = [
    '待办是什么：把任务拆成一个个番茄，逐个专注完成',
    '怎么添加：点「今日待办」右上角「＋ 添加」新增，可自定义时长',
    '怎么删除：点待办卡片右侧的「×」即可删除',
    '怎么开始：点待办右侧的「开始」，进入番茄计时并种下一棵番茄',
  ];
  var OLD_SEED_TEXTS = ['阅读 25 分钟', '写一段代码', '整理今日笔记', '复盘今天'];
  var SEED_VER = 2;

  function makeGuideTasks() {
    var now = Date.now();
    return GUIDE_TEXTS.map(function (title, i) {
      return { id: 'guide_' + (i + 1), title: title, durationMin: 25, status: 'todo', difficulty: 'easy', order: i, createdAt: now + i };
    });
  }

  // 新账号首次种入引导待办；并做「种子版本迁移」：
  // - 没有待办 → 种入引导待办
  // - 只有旧版通用引导待办 → 替换为新版引导待办
  // - 有用户自己的待办 → 不动
  function seedTasksIfNeeded() {
    if (Store.acct('seedVer', 0) >= SEED_VER) return;
    var tasks = getTasks();
    var isOldSeed = tasks.length > 0 && tasks.every(function (t) { return OLD_SEED_TEXTS.indexOf(t.title) >= 0; });
    if (tasks.length === 0 || isOldSeed) saveTasks(makeGuideTasks());
    Store.setAcct('seedVer', SEED_VER);
    Store.setAcct('seeded', true);
  }

  // ---- 记录 / 统计 ----
  function getRecords() { return Store.acct('records', []); }
  function addRecord(r) {
    var list = getRecords();
    list.push(r);
    Store.setAcct('records', list);
    // 每日统计
    var stats = Store.acct('stats', {});
    var d = dateStr(new Date(r.endAt || Date.now()));
    var s = stats[d] || { date: d, focusMinutes: 0, pomodoroCount: 0, doneTaskCount: 0, interruptCounts: {} };
    s.focusMinutes += Math.round((r.durationSec || 0) / 60);
    if (r.finished) s.pomodoroCount += 1;
    if (!r.finished && r.interruptReason) {
      s.interruptCounts[r.interruptReason] = (s.interruptCounts[r.interruptReason] || 0) + 1;
    }
    stats[d] = s;
    Store.setAcct('stats', stats);
    push('data.addRecord', { record: r });
    push('data.saveStats', { stats: stats });
  }
  function getStats() { return Store.acct('stats', {}); }

  // 统计合并：本地与云端取较大值，避免拉取覆盖掉刚记录、尚未同步的数据（如打断原因）
  function mergeStats(local, remote) {
    var a = local && typeof local === 'object' ? local : {};
    var b = remote && typeof remote === 'object' ? remote : {};
    var out = {}, keys = {};
    Object.keys(a).forEach(function (k) { keys[k] = true; });
    Object.keys(b).forEach(function (k) { keys[k] = true; });
    Object.keys(keys).forEach(function (k) {
      var x = a[k] || {}, y = b[k] || {}, ic = {};
      [x.interruptCounts || {}, y.interruptCounts || {}].forEach(function (src) {
        Object.keys(src).forEach(function (r) { ic[r] = Math.max(ic[r] || 0, src[r] || 0); });
      });
      out[k] = {
        date: k,
        focusMinutes: Math.max(x.focusMinutes || 0, y.focusMinutes || 0),
        pomodoroCount: Math.max(x.pomodoroCount || 0, y.pomodoroCount || 0),
        doneTaskCount: Math.max(x.doneTaskCount || 0, y.doneTaskCount || 0),
        interruptCounts: ic,
      };
    });
    return out;
  }
  function bumpDoneTask() {
    var stats = Store.acct('stats', {});
    var d = today();
    var s = stats[d] || { date: d, focusMinutes: 0, pomodoroCount: 0, doneTaskCount: 0, interruptCounts: {} };
    s.doneTaskCount += 1;
    stats[d] = s;
    Store.setAcct('stats', stats);
    push('data.saveStats', { stats: stats });
  }

  // ---- 挑战 ----
  function getGoal() {
    var p = getProfile();
    if (p && p.challengeGoal != null) return p.challengeGoal;
    return Store.acct('goal', 4);
  }
  function setGoal(n) {
    var v = Math.max(1, Math.min(20, n));
    Store.setAcct('goal', v);
    var p = getProfile();
    p.challengeGoal = v;
    saveProfile(p);
  }

  // ---- 成长 ----
  function todayFocusMinutes() {
    var s = getStats()[today()];
    return s ? s.focusMinutes : 0;
  }
  function totalPomodoro() {
    var stats = getStats();
    return Object.keys(stats).reduce(function (a, k) { return a + (stats[k].pomodoroCount || 0); }, 0);
  }
  function totalFocusMinutes() {
    var stats = getStats();
    return Object.keys(stats).reduce(function (a, k) { return a + (stats[k].focusMinutes || 0); }, 0);
  }
  function trees() {
    var p = getProfile();
    return Math.floor(totalPomodoro() / 10) + (p.bonusTrees || 0);
  }

  // ===== 番茄园 =====
  function totalInterrupts() {
    var stats = getStats(), t = 0;
    Object.keys(stats).forEach(function (k) {
      var ic = stats[k].interruptCounts || {};
      Object.keys(ic).forEach(function (r) { t += ic[r]; });
    });
    return t;
  }
  function tomatoStats() {
    var p = getProfile();
    var pomo = totalPomodoro();
    var bonus = p.bonusTrees || 0;
    var deadTotal = Math.floor(totalInterrupts() / 3);
    var cleared = Math.min(p.tomatoCleared || 0, deadTotal);
    var dead = deadTotal - cleared;
    var harvested = Math.floor(pomo / POMODOROS_PER_TOMATO) + bonus;
    var focusAvailable = Math.max(0, pomo - cleared * 2);
    return {
      pomo: pomo, harvested: harvested, alive: harvested, dead: dead, cleared: cleared,
      focusAvailable: focusAvailable, level: tomatoLevel(harvested), next: tomatoNextAt(harvested),
      pct: tomatoPct(harvested), clearedTomato: cleared,
    };
  }
  function tomatoLevel(n) {
    var name = TOMATO_LEVELS[0].name;
    TOMATO_LEVELS.forEach(function (l) { if (n >= l.at) name = l.name; });
    return name;
  }
  function tomatoNextAt(n) {
    for (var i = 1; i < TOMATO_LEVELS.length; i++) if (n < TOMATO_LEVELS[i].at) return TOMATO_LEVELS[i];
    return null;
  }
  function tomatoPct(n) {
    var next = tomatoNextAt(n);
    if (!next) return 100;
    var start = 0;
    TOMATO_LEVELS.forEach(function (l) { if (n >= l.at) start = l.at; });
    return Math.min(100, Math.round((n - start) / (next.at - start) * 100));
  }
  function tomatoHint() {
    var s = tomatoStats();
    if (!s.next) return '你的番茄园已满级，继续收获吧！';
    return '再收获 ' + (s.next.at - s.harvested) + ' 个番茄，升级到「' + s.next.name + '」';
  }
  // 番茄园格子：存活 + 枯萎，>12 显示 +N，不足补空位
  function tomatoCells() {
    var s = tomatoStats();
    var MIN = 8, MAX = 12, total = s.alive + s.dead, out = [], i;
    if (total > MAX) {
      var showAlive = Math.min(s.alive, MAX - 1);
      var showDead = Math.min(s.dead, MAX - 1 - showAlive);
      for (i = 0; i < showAlive; i++) out.push({ state: 'tomato' });
      for (i = 0; i < showDead; i++) out.push({ state: 'dead' });
      out.push({ state: 'more', more: total - out.length });
      return out;
    }
    for (i = 0; i < s.alive; i++) out.push({ state: 'tomato' });
    for (i = 0; i < s.dead; i++) out.push({ state: 'dead' });
    var target = Math.max(MIN, total);
    while (out.length < target) out.push({ state: 'empty' });
    return out;
  }
  // 清除 1 棵枯萎：消耗 2 个专注番茄
  function clearDead() {
    var s = tomatoStats();
    if (s.dead <= 0 || s.focusAvailable < 2) return false;
    var p = getProfile();
    p.tomatoCleared = (p.tomatoCleared || 0) + 1;
    saveProfile(p);
    return true;
  }
  function todayPlanted() { return Math.floor(((getStats()[today()] || {}).pomodoroCount || 0) / POMODOROS_PER_TOMATO); }
  function todayProgress() { return ((getStats()[today()] || {}).pomodoroCount || 0) % POMODOROS_PER_TOMATO; }

  // ===== 月度冠军 =====
  function getChampion() {
    var p = getProfile();
    var months = Array.isArray(p.championMonths) ? p.championMonths : [];
    return { count: Math.max(p.championCount || 0, months.length), months: months };
  }
  function recordChampion() {
    var d = new Date();
    var month = d.getFullYear() + '-' + (d.getMonth() + 1);
    var p = getProfile();
    var months = Array.isArray(p.championMonths) ? p.championMonths.slice() : [];
    if (months.indexOf(month) > -1) return false;
    months.push(month);
    p.championMonths = months;
    p.championCount = Math.max(p.championCount || 0, months.length - 1) + 1;
    saveProfile(p);
    return true;
  }
  // 连续 = 连续满足「当日已签到 且 当日专注≥10 分钟」
  // ---- 徽章进度 / 阶段（三端统一口径）----
  // 进度值：b1 连续签到天数 / b2 累计番茄个数 / b3 累计专注分钟 / b4 月度冠军次数
  function badgeProgress(id) {
    if (id === 'b1') return computeStreak();
    if (id === 'b2') return totalPomodoro();
    if (id === 'b3') return totalFocusMinutes();
    if (id === 'b4') return getChampion().count;
    return 0;
  }
  // 数值文案：b3 用分钟存储，超过 60 分钟自动折算成小时，读起来更直观
  function badgeValueText(v, unit) {
    if (unit === '分钟' && v >= 60) return Math.round(v / 60) + ' 小时';
    return v + ' ' + unit;
  }
  // 阶段进度条：当前档 → 下一档的完成度（已满级固定 100）
  function badgePct(progress, start, nextAt) {
    if (nextAt === null) return 100;
    var span = nextAt - start;
    if (span <= 0) return 0;
    return Math.min(100, Math.max(0, Math.round((progress - start) / span * 100)));
  }
  // 徽章列表（含进度、稀有度阶段与文案），「我的」页与徽章弹窗共用
  function badgeList() {
    return BADGE_CATALOG.map(function (b) {
      var goals = BADGE_TIER_GOALS[b.id] || [];
      var progress = badgeProgress(b.id);
      var level = 0;
      for (var i = 0; i < goals.length; i++) if (progress >= goals[i]) level = i + 1;
      var nextAt = level < goals.length ? goals[level] : null;
      var start = level > 0 ? goals[level - 1] : 0;
      var desc;
      if (level === 0) {
        desc = '达到 ' + badgeValueText(goals[0], b.unit) + '解锁青铜 · ' + b.desc;
      } else if (nextAt !== null) {
        desc = '当前 ' + badgeValueText(progress, b.unit) + ' · 达到 ' + badgeValueText(nextAt, b.unit) + '升级' + BADGE_TIER_NAMES[level + 1];
      } else {
        desc = '已达最高等级 · ' + b.desc;
      }
      return {
        id: b.id, name: b.name, icon: b.icon, iconKey: b.iconKey, unit: b.unit, tip: b.desc,
        goals: goals, progress: progress, level: level, unlocked: level > 0,
        rarity: BADGE_MATERIALS[level], rarityName: BADGE_TIER_NAMES[level], tier: level,
        nextAt: nextAt, nextName: nextAt === null ? '' : BADGE_TIER_NAMES[level + 1],
        progressText: badgeValueText(progress, b.unit), desc: desc,
        pct: badgePct(progress, start, nextAt),
      };
    });
  }

  function computeStreak() {
    var p = getProfile();
    var stats = getStats();
    var set = {};
    (p.signDates || []).forEach(function (d) { set[d] = true; });
    var streak = 0;
    var d = new Date();
    for (var i = 0; i < 400; i++) {
      var ds = dateStr(d);
      var s = stats[ds];
      var ok = set[ds] && s && s.focusMinutes >= 10;
      if (ok) streak += 1;
      else if (i > 0) break;
      else if (i === 0) { /* 今天还没达标，继续看昨天 */ }
      d.setDate(d.getDate() - 1);
    }
    return streak;
  }
  function isSignedToday() {
    var p = getProfile();
    return (p.signDates || []).indexOf(today()) >= 0;
  }
  function signInToday() {
    var p = getProfile();
    if ((p.signDates || []).indexOf(today()) >= 0) return { already: true };
    p.signDates = (p.signDates || []).concat([today()]);
    p.lastSignDate = today();
    var streak = computeStreak();
    var gain = streak >= 7 ? 15 : 10;
    saveProfile(p);
    addExp(gain);
    return { already: false, gain: gain };
  }

  window.QFStore = Store;
  window.QFData = {
    THEMES: THEMES, THEME_KEYS: THEME_KEYS, BACKGROUNDS: BACKGROUNDS, WHITE_NOISES: WHITE_NOISES,
    DURATIONS: DURATIONS, INTERRUPT_REASONS: INTERRUPT_REASONS, DIFFICULTY: DIFFICULTY,
    // 徽章（三端统一）
    BADGE_CATALOG: BADGE_CATALOG, BADGE_TIER_NAMES: BADGE_TIER_NAMES,
    BADGE_TIER_COLORS: BADGE_TIER_COLORS, BADGE_TIER_GOALS: BADGE_TIER_GOALS,
    badgeList: badgeList, badgeProgress: badgeProgress,
    getTheme: getTheme, setTheme: setTheme, applyTheme: applyTheme,
    today: today, dateStr: dateStr,
    getProfile: getProfile, saveProfile: saveProfile, nextLevelExp: nextLevelExp, addExp: addExp,
    LEVEL_TIERS: LEVEL_TIERS, tierOfLevel: tierOfLevel, levelInfo: levelInfo,
    getTasks: getTasks, saveTasks: saveTasks, uid: uid, seedTasksIfNeeded: seedTasksIfNeeded,
    getRecords: getRecords, addRecord: addRecord, getStats: getStats, bumpDoneTask: bumpDoneTask,
    getGoal: getGoal, setGoal: setGoal,
    todayFocusMinutes: todayFocusMinutes, totalPomodoro: totalPomodoro, totalFocusMinutes: totalFocusMinutes,
    trees: trees, computeStreak: computeStreak, isSignedToday: isSignedToday, signInToday: signInToday,
    cloudPull: cloudPull,
    // 番茄园
    TOMATO_LEVELS: TOMATO_LEVELS, POMODOROS_PER_TOMATO: POMODOROS_PER_TOMATO,
    tomatoStats: tomatoStats, tomatoLevel: tomatoLevel, tomatoCells: tomatoCells, tomatoHint: tomatoHint,
    clearDead: clearDead, todayPlanted: todayPlanted, todayProgress: todayProgress,
    // 月度冠军
    getChampion: getChampion, recordChampion: recordChampion,
    // 待办记忆
    taskHistory: taskHistory, recordTaskHistory: recordTaskHistory,
  };
})();
