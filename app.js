// 青番 Web · 单页应用（对齐鸿蒙端功能与原型）
// 路由：#/today #/focus #/complete #/timeline #/data #/me #/ai #/studyroom #/onboarding
(function () {
  'use strict';

  var D = window.QFData;
  var api = window.QingfanApi;
  var auth = window.QingfanAuth;

  var $view = document.getElementById('view');
  var $modal = document.getElementById('modalRoot');

  // ---------- 工具 ----------
  function h(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }
  function toast(msg) { api.toast(msg); }
  function esc(v) { return h(v); }
  // #RRGGBB → rgba(r,g,b,a)，用于把段位色作为半透明点缀叠加到主题渐变卡上
  function hexA(hex, a) {
    var m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(String(hex || ''));
    if (!m) return 'rgba(255,255,255,' + a + ')';
    return 'rgba(' + parseInt(m[1], 16) + ',' + parseInt(m[2], 16) + ',' + parseInt(m[3], 16) + ',' + a + ')';
  }

  // ---------- 昵称 / 个性签名（三端统一规格） ----------
  var MAX_NICK = 12;   // 昵称上限（字符）
  var MAX_BIO = 30;    // 个性签名上限（字符）
  // 以下三个都按「码点」处理：emoji、生僻字都算 1 个字符，
  // 且截断时不会把 emoji 劈成半个代理对（出现 � 乱码）。
  function cpArr(s) { return Array.from(String(s == null ? '' : s)); }
  function cpLen(s) { return cpArr(s).length; }
  function cpCut(s, n) { var a = cpArr(s); return a.length <= n ? a.join('') : a.slice(0, n).join(''); }
  function firstCp(s) { var a = cpArr(s); return a.length ? a[0] : ''; }
  function fmtClock(sec) {
    var m = Math.floor(sec / 60), s = sec % 60;
    return (m < 10 ? '0' + m : m) + ':' + (s < 10 ? '0' + s : s);
  }
  function fmtTime(ts) {
    var d = new Date(ts), p = function (n) { return n < 10 ? '0' + n : n; };
    return p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes());
  }
  function isLogged() { return auth.isLoggedIn(); }
  function requireLogin() {
    if (isLogged()) return true;
    toast('登录后可用，请先登录');
    setTimeout(function () { location.href = 'login.html'; }, 800);
    return false;
  }

  // ---------- 弹窗 ----------
  function openModal(html) {
    $modal.innerHTML = '<div class="modal"><div class="modal__mask" data-close></div>' +
      '<div class="modal__panel">' + html + '</div></div>';
    $modal.querySelector('[data-close]').addEventListener('click', closeModal);
    return $modal.querySelector('.modal__panel');
  }
  function closeModal() { $modal.innerHTML = ''; }
  window.__qfCloseModal = closeModal;

  // ---------- 专注会话 ----------
  var session = null; // { taskId, taskTitle, roomId, roomName, minutes, bg, noise, started, elapsed, remain, timer }

  // ================= 引导 =================
  var SLIDES = [
    { emoji: '🤖', title: 'AI 更懂你', desc: '根据你的专注节奏与打断原因，AI 给出可执行的建议，还能一键排待办。' },
    { emoji: '🍅', title: '待办 + 专注', desc: '把待办拆成番茄，一键开始专注；圆环倒计时、专注背景、白噪音帮你进入状态。' },
    { emoji: '🌿', title: '自习室共学', desc: '创建或加入自习室，和好友一起专注、互相监督，房间留言互相打气。' },
    { emoji: '🍅', title: '看得见的成长', desc: '每 10 个番茄种植 1 棵番茄，连续打卡、徽章与番茄园记录你的坚持。' },
  ];
  var obIndex = 0;
  function screenOnboarding() {
    $view.innerHTML = '<div class="onboard">' +
      '<div class="onboard__slide" id="obSlide"></div>' +
      '<div class="onboard__dots" id="obDots"></div>' +
      '<div class="onboard__foot"><button class="btn btn--primary" style="width:100%" id="obNext"></button>' +
      '<div class="center" style="margin-top:10px"><button class="btn btn--ghost btn--sm" id="obSkip">跳过</button></div></div></div>';
    function paint() {
      var s = SLIDES[obIndex];
      document.getElementById('obSlide').innerHTML =
        '<div class="onboard__emoji">' + s.emoji + '</div>' +
        '<div class="onboard__title">' + h(s.title) + '</div>' +
        '<div class="onboard__desc">' + h(s.desc) + '</div>';
      document.getElementById('obDots').innerHTML = SLIDES.map(function (_, i) {
        return '<i class="' + (i === obIndex ? 'on' : '') + '" data-i="' + i + '"></i>';
      }).join('');
      document.getElementById('obNext').textContent = obIndex === SLIDES.length - 1 ? '开始使用' : '下一步';
    }
    paint();
    document.getElementById('obDots').addEventListener('click', function (e) {
      var i = e.target.dataset.i; if (i == null) return; obIndex = Number(i); paint();
    });
    document.getElementById('obSkip').addEventListener('click', finish);
    document.getElementById('obNext').addEventListener('click', function () {
      if (obIndex < SLIDES.length - 1) { obIndex += 1; paint(); } else finish();
    });
    function finish() { D.getTheme(); QFStore.set('onboarded', true); go('today'); }
  }

  // ================= 今日 =================
  function screenToday() {
    D.seedTasksIfNeeded();
    var p = D.getProfile();
    var tasks = D.getTasks().slice().sort(function (a, b) { return a.order - b.order; });
    var goal = D.getGoal();
    var done = D.getStats()[D.today()];
    var pomo = done ? done.pomodoroCount : 0;
    var min = D.todayFocusMinutes();
    var streak = D.computeStreak();
    // 以「本地档案」为准（它会被云端拉取覆盖），登录态里的昵称只作兜底：
    // 反过来优先取 auth.getNickname() 的话，别的端改过的名字会被登录时写入的旧会话值盖住。
    var name = (p.nickname || auth.getNickname() || '专注的你');
    var d = new Date();
    var wk = ['日', '一', '二', '三', '四', '五', '六'][d.getDay()];

    $view.innerHTML =
      '<div class="between">' +
      '<div><div class="greet__date">' + d.getFullYear() + ' 年 ' + (d.getMonth() + 1) + ' 月 ' + d.getDate() + ' 日 · 周' + wk + '</div>' +
      '<div class="greet__hi">' + h(greeting()) + '，' + h(name) + '</div></div>' +
      '<button class="btn btn--primary btn--sm" id="signBtn">' + (D.isSignedToday() ? '已签到' : '签到') + '</button>' +
      '</div>' +

      '<div class="card" style="margin-top:16px"><div class="overview">' +
      cell(min, '今日专注(分)') + cell(pomo, '番茄') + cell(streak, '连续天数') +
      '</div></div>' +

      '<div class="card"><div class="between"><div><b>今日挑战</b> <span class="muted3">目标 ' + goal + ' 个番茄</span></div>' +
      '<div class="row"><button class="btn btn--ghost btn--sm" id="goalMinus">−</button><button class="btn btn--ghost btn--sm" id="goalPlus">＋</button></div></div>' +
      '<div class="progress" style="margin-top:12px"><div class="progress__bar" style="width:' + Math.min(100, Math.round(pomo / goal * 100)) + '%"></div></div>' +
      '<div class="muted3" style="font-size:12px;margin-top:6px">已完成 ' + pomo + ' / ' + goal + '</div></div>' +

      '<div class="card aicard"><div class="row" style="justify-content:space-between">' +
      '<div><b>AI 建议</b><div style="font-size:12.5px;opacity:.9;margin-top:4px">' + aiTip(pomo, min, streak) + '</div></div>' +
      '<button class="btn btn--sm" id="aiBtn">去对话</button></div></div>' +

      '<div class="section-title between">今日待办<button class="btn btn--sm" id="addTask">＋ 添加</button></div>' +
      '<div id="taskList"></div>';

    renderTasks(tasks);
    setTimeout(maybeTodoRefresh, 300);

    document.getElementById('signBtn').addEventListener('click', function () {
      if (!requireLogin()) return;
      var r = D.signInToday();
      if (r.already) { toast('今天已经签过到了'); return; }
      toast('签到成功 +' + r.gain + ' 经验');
      go('today');
    });
    document.getElementById('goalMinus').addEventListener('click', function () { D.setGoal(D.getGoal() - 1); go('today'); });
    document.getElementById('goalPlus').addEventListener('click', function () { D.setGoal(D.getGoal() + 1); go('today'); });
    document.getElementById('aiBtn').addEventListener('click', function () { go('ai'); });
    document.getElementById('addTask').addEventListener('click', addTaskModal);
  }

  function cell(num, label) {
    return '<div class="overview__cell"><div class="overview__num">' + num + '</div><div class="overview__lbl">' + label + '</div></div>';
  }
  function greeting() {
    var hh = new Date().getHours();
    if (hh < 6) return '夜深了';
    if (hh < 11) return '早上好';
    if (hh < 14) return '中午好';
    if (hh < 18) return '下午好';
    return '晚上好';
  }
  function aiTip(pomo, min, streak) {
    if (pomo === 0 && min === 0) return '今天还没开始，先来一个 25 分钟番茄吧。';
    if (streak >= 7) return '连续 ' + streak + ' 天啦，保持节奏，别断更。';
    if (pomo >= 4) return '今天状态不错，注意中途拉伸休息一下。';
    return '已专注 ' + min + ' 分钟，再加一个番茄就达标了。';
  }

  function renderTasks(tasks) {
    var box = document.getElementById('taskList');
    if (!tasks.length) { box.innerHTML = '<div class="empty-hint">还没有待办，点右上角「添加」开始</div>'; return; }
    box.innerHTML = tasks.map(function (t, i) {
      return '<div class="task ' + (t.status === 'done' ? 'is-done' : '') + '" data-id="' + t.id + '">' +
        '<div class="task__check" data-act="toggle">' + (t.status === 'done' ? '✓' : '') + '</div>' +
        '<div class="grow"><div class="task__title">' + h(t.title) + '</div>' +
        '<div class="task__meta">' + t.durationMin + ' 分钟 · ' + D.DIFFICULTY[t.difficulty] + '</div></div>' +
        '<button class="btn btn--ghost btn--sm" data-act="up">↑</button>' +
        '<button class="btn btn--ghost btn--sm" data-act="down">↓</button>' +
        (t.status === 'todo' ? '<button class="btn btn--primary btn--sm" data-act="start">开始</button>' : '') +
        '<button class="btn btn--ghost btn--sm" data-act="del">×</button>' +
        '</div>';
    }).join('');
  }

  function addTaskModal() {
    var panel = openModal(
      '<div class="modal__title">添加待办</div>' +
      '<input class="input" id="tTitle" placeholder="要做的事" style="margin-top:12px">' +
      '<div class="row" style="margin-top:12px;flex-wrap:wrap" id="durRow">' +
      D.DURATIONS.map(function (m) { return '<button class="pill ' + (m === 25 ? 'is-on' : '') + '" data-m="' + m + '">' + m + ' 分</button>'; }).join('') +
      '<input class="input" id="tCustom" placeholder="自定义" style="width:110px" inputmode="numeric">' +
      '</div>' +
      '<div class="row" style="margin-top:10px" id="diffRow">' +
      Object.keys(D.DIFFICULTY).map(function (k, i) { return '<button class="pill ' + (i === 1 ? 'is-on' : '') + '" data-d="' + k + '">' + D.DIFFICULTY[k] + '</button>'; }).join('') +
      '</div>' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--primary" id="tSave">添加</button></div>'
    );
    panel.querySelector('.modal__mask');
    var dur = 25, diff = 'medium';
    panel.querySelectorAll('#durRow .pill').forEach(function (b) {
      b.addEventListener('click', function () {
        dur = Number(b.dataset.m); panel.querySelectorAll('#durRow .pill').forEach(function (x) { x.classList.remove('is-on'); }); b.classList.add('is-on');
      });
    });
    panel.querySelectorAll('#diffRow .pill').forEach(function (b) {
      b.addEventListener('click', function () {
        diff = b.dataset.d; panel.querySelectorAll('#diffRow .pill').forEach(function (x) { x.classList.remove('is-on'); }); b.classList.add('is-on');
      });
    });
    panel.querySelector('#tSave').addEventListener('click', function () {
      var title = panel.querySelector('#tTitle').value.trim();
      var custom = Number(panel.querySelector('#tCustom').value);
      if (!title) { toast('请输入待办内容'); return; }
      var m = custom > 0 ? Math.max(1, Math.min(600, custom)) : dur;
      var list = D.getTasks();
      list.push({ id: D.uid(), title: title, durationMin: m, status: 'todo', difficulty: diff, order: list.length, createdAt: Date.now() });
      D.saveTasks(list);
      closeModal(); toast('已添加'); go('today');
    });
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
  }

  function bindTaskList() {
    var box = document.getElementById('taskList');
    if (!box) return;
    box.addEventListener('click', function (e) {
      var btn = e.target.closest('[data-act]'); if (!btn) return;
      var el = e.target.closest('.task'); var id = el.dataset.id;
      var list = D.getTasks();
      var t = list.find(function (x) { return x.id === id; }); if (!t) return;
      var act = btn.dataset.act;
      if (act === 'toggle') {
        t.status = t.status === 'done' ? 'todo' : 'done';
        if (t.status === 'done') D.bumpDoneTask();
        D.saveTasks(list); go('today');
      } else if (act === 'del') {
        D.saveTasks(list.filter(function (x) { return x.id !== id; })); go('today');
      } else if (act === 'up' || act === 'down') {
        var i = list.findIndex(function (x) { return x.id === id; });
        var j = act === 'up' ? i - 1 : i + 1;
        if (j < 0 || j >= list.length) return;
        var tmp = list[i].order; list[i].order = list[j].order; list[j].order = tmp;
        list.sort(function (a, b) { return a.order - b.order; });
        list.forEach(function (x, k) { x.order = k; });
        D.saveTasks(list); go('today');
      } else if (act === 'start') {
        startFocus({ taskId: t.id, taskTitle: t.title, minutes: t.durationMin });
      }
    });
  }

  // ================= 专注 =================
  function startFocus(opts) {
    session = Object.assign({
      taskId: '', taskTitle: '', roomId: '', roomName: '',
      minutes: 25, bg: 'sky', noise: 'forest', started: false, elapsed: 0, remain: 25 * 60, timer: null,
    }, opts || {});
    session.remain = session.minutes * 60;
    go('focus');
  }

  function screenFocus() {
    if (!session) { go('today'); return; }
    var s = session;
    $view.innerHTML =
      '<div class="focus-screen">' +
      '<div class="focus-screen__top">' +
      '<button class="focus-top__back" id="fBack" type="button">‹</button>' +
      '<div class="focus-screen__sub">' + h(s.taskTitle || s.roomName || '自由专注') + '</div>' +
      '<div class="focus-screen__no">第 ' + (D.totalPomodoro() + 1) + ' 个番茄</div>' +
      '</div>' +
      '<div class="focus-screen__body">' +
      '<div class="focus-ring">' +
      '<svg width="230" height="230" viewBox="0 0 230 230">' +
      '<defs>' +
      '<radialGradient id="tomatoG" cx="38%" cy="28%" r="80%"><stop offset="0%" stop-color="#FF9C82"/><stop offset="52%" stop-color="#E7604A"/><stop offset="100%" stop-color="#B83A2A"/></radialGradient>' +
      '<filter id="tomatoShadow" x="-40%" y="-40%" width="180%" height="180%"><feDropShadow dx="0" dy="10" stdDeviation="12" flood-color="#000000" flood-opacity="0.3"/></filter>' +
      '</defs>' +
      '<g filter="url(#tomatoShadow)">' +
      '<g fill="#5E8C4A" transform="translate(115 40)">' +
      ['0', '-45', '45', '-90', '90'].map(function (a) { return '<path d="M0 -22 C-6 -12 -6 -2 0 5 C6 -2 6 -12 0 -22 Z" transform="rotate(' + a + ')"/>'; }).join('') +
      '</g>' +
      '<path d="M115 22 q7 -11 15 -14" stroke="#4C7A3E" stroke-width="3.5" fill="none" stroke-linecap="round"/>' +
      '<ellipse cx="115" cy="118" rx="100" ry="96" fill="url(#tomatoG)"/>' +
      '<ellipse cx="84" cy="82" rx="28" ry="18" fill="rgba(255,255,255,0.32)" transform="rotate(-28 84 82)"/>' +
      '</g>' +
      '<ellipse cx="115" cy="118" rx="100" ry="96" fill="none" stroke="rgba(255,255,255,0.30)" stroke-width="7"/>' +
      '<ellipse id="ring" cx="115" cy="118" rx="100" ry="96" fill="none" stroke="#FFFFFF" stroke-width="7" stroke-linecap="round" stroke-dasharray="616" stroke-dashoffset="0" transform="rotate(-90 115 118)"/>' +
      '</svg>' +
      '<div class="focus-ring__time" style="padding-top:6px"><b id="ftime">' + fmtClock(s.remain) + '</b><span id="fstate">' + (s.started ? '专注中' : '准备开始') + '</span></div>' +
      '</div>' +
      (s.taskId
        ? ''
        : '<div class="row" style="justify-content:center;margin-top:10px" id="durRow2">' +
          D.DURATIONS.map(function (m) { return '<button class="pill ' + (m === s.minutes ? 'is-on' : '') + '" data-m="' + m + '">' + m + ' 分</button>'; }).join('') +
          '</div>') +
      '<div class="focus-ctl">' +
      '<button class="focus-btn' + (s.started ? ' is-run' : '') + '" id="fStart" type="button">' + (s.started ? '⏸ 暂停' : '▶ 开始专注') + '</button>' +
      '<button class="focus-exit" id="fExit" type="button">提前退出</button>' +
      '</div>' +
      '</div>' +
      '</div>';

    document.getElementById('fBack').addEventListener('click', function () { if (s.started) { s.started = false; stopTimer(); } session = null; go('today'); });
    document.getElementById('fStart').addEventListener('click', toggleTimer);
    document.getElementById('fExit').addEventListener('click', earlyExit);
    document.querySelectorAll('#durRow2 .pill').forEach(function (b) {
      b.addEventListener('click', function () {
        if (s.started) { toast('专注进行中，无法改时长'); return; }
        s.minutes = Number(b.dataset.m); s.remain = s.minutes * 60;
        document.querySelectorAll('#durRow2 .pill').forEach(function (x) { x.classList.remove('is-on'); }); b.classList.add('is-on');
        paintTimer();
      });
    });
    paintTimer();
  }
  function paintTimer() {
    var s = session; if (!s) return;
    var total = s.minutes * 60;
    var ratio = total ? s.remain / total : 0;
    var ring = document.getElementById('ring');
    if (ring) ring.setAttribute('stroke-dashoffset', String(Math.round(616 * (1 - ratio))));
    var ft = document.getElementById('ftime'); if (ft) ft.textContent = fmtClock(s.remain);
    var fs = document.getElementById('fstate'); if (fs) fs.textContent = s.started ? '专注中' : '准备开始';
  }
  function toggleTimer() {
    var s = session; if (!s) return;
    if (s.started) { s.started = false; stopTimer(); }
    else { s.started = true; tick(); s.timer = setInterval(tick, 1000); }
    paintTimer();
    var fb = document.getElementById('fStart');
    if (fb) { fb.textContent = s.started ? '⏸ 暂停' : '▶ 开始专注'; fb.classList.toggle('is-run', s.started); }
  }
  function stopTimer() { if (session && session.timer) { clearInterval(session.timer); session.timer = null; } }
  function tick() {
    var s = session; if (!s) return;
    s.remain -= 1;
    if (s.remain <= 0) { s.remain = 0; stopTimer(); s.started = false; finishFocus(true); return; }
    paintTimer();
  }
  function finishFocus(finished) {
    var s = session; if (!s) return;
    var durationSec = finished ? s.minutes * 60 : (s.minutes * 60 - s.remain);
    var rec = {
      id: D.uid(), taskId: s.taskId, taskTitle: s.taskTitle || s.roomName || '专注',
      startAt: Date.now() - durationSec * 1000, endAt: Date.now(), durationSec: durationSec,
      finished: finished, interruptReason: finished ? '' : (s.interruptReason || ''), backgroundKey: s.bg, whiteNoise: s.noise, roomId: s.roomId,
    };
    D.addRecord(rec);
    if (finished) {
      D.addExp(20);
      var list = D.getTasks();
      var t = list.find(function (x) { return x.id === s.taskId; });
      if (t) { t.status = 'done'; D.saveTasks(list); D.bumpDoneTask(); }
      if (s.roomId) { api.call('focus.record', { roomId: s.roomId, minutes: s.minutes }).catch(function () {}); }
    }
    session = null;
    if (finished) { completeInfo = { min: s.minutes, total: D.totalPomodoro() }; }
    go(finished ? 'complete' : 'today');
  }
  var completeInfo = null;
  function earlyExit() {
    var s = session; if (!s) return;
    if (!s.started) { session = null; go('today'); return; }
    var panel = openModal('<div class="modal__title">提前退出</div><div class="muted" style="font-size:13px;margin-top:8px">本次不计番茄，选择中断原因：</div>' +
      '<div class="row" style="flex-wrap:wrap;margin-top:12px" id="reasons">' +
      D.INTERRUPT_REASONS.map(function (r) { return '<button class="pill" data-r="' + h(r) + '">' + h(r) + '</button>'; }).join('') +
      '</div><div class="modal__actions"><button class="btn" data-close>继续专注</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    panel.querySelector('#reasons').addEventListener('click', function (e) {
      var b = e.target.closest('[data-r]'); if (!b) return;
      s.interruptReason = b.dataset.r;
      stopTimer(); closeModal(); finishFocus(false);
    });
  }

  // ================= 完成 =================
  function screenComplete() {
    var info = completeInfo || { min: 25, total: D.totalPomodoro() };
    completeInfo = null;
    $view.innerHTML = '<div class="center" style="padding:60px 20px">' +
      '<div style="font-size:72px">🎉</div>' +
      '<h2 style="font-family:Georgia,serif;margin:14px 0 6px">专注完成！</h2>' +
      '<div class="muted">本次专注 ' + info.min + ' 分钟，累计番茄 ' + info.total + ' 个</div>' +
      '<button class="btn btn--primary" style="margin-top:26px;min-width:160px" id="cBack">回到今日</button></div>';
    document.getElementById('cBack').addEventListener('click', function () { go('today'); });
  }

  // ================= 时间轴 =================
  var tlRange = 'day';
  function screenTimeline() {
    if (!requireLogin()) return;
    var recs = D.getRecords().slice().sort(function (a, b) { return b.endAt - a.endAt; });
    var now = new Date();
    function inRange(r) {
      var d = new Date(r.endAt);
      if (tlRange === 'day') return D.dateStr(d) === D.today();
      if (tlRange === 'week') return (now - d) < 7 * 864e5;
      return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
    }
    var list = recs.filter(inRange);
    $view.innerHTML = '<h2 class="display" style="margin:0 0 4px">时间轴</h2><div class="muted3" style="font-size:12px;margin-bottom:12px">完成记录</div>' +
      '<div class="row" id="tlTabs">' + tabPill('day', '日') + tabPill('week', '周') + tabPill('month', '月') + '</div>' +
      '<div class="card" style="margin-top:14px">' +
      (list.length ? list.map(function (r) {
        return '<div class="timeline__item"><div class="ic-round">' + (r.finished ? '🍅' : '⏸') + '</div>' +
          '<div class="grow"><div style="font-size:14px;font-weight:600">' + h(r.taskTitle) + '</div>' +
          '<div class="muted3" style="font-size:11.5px">' + fmtTime(r.endAt) + ' · ' + Math.round(r.durationSec / 60) + ' 分钟' +
          (r.finished ? '' : ' · 中断：' + h(r.interruptReason || '未记录')) + '</div></div></div>';
      }).join('') : '<div class="empty-hint">这个时间段还没有完成记录</div>') +
      '</div>';
    document.getElementById('tlTabs').addEventListener('click', function (e) {
      var b = e.target.closest('[data-t]'); if (!b) return; tlRange = b.dataset.t; go('timeline');
    });
  }
  function tabPill(k, label) { return '<button class="pill ' + (tlRange === k ? 'is-on' : '') + '" data-t="' + k + '">' + label + '</button>'; }

  // ================= 数据 =================
  // ===== 月度专注统计（对齐鸿蒙端 DataStats：折线/面积图 + 热力图）=====
  var dataMonthOffset = 0;
  function mpad2(n) { return n < 10 ? '0' + n : '' + n; }
  function monthDate(off) { var now = new Date(); return new Date(now.getFullYear(), now.getMonth() + off, 1); }
  function monthTitle(off) { var d = monthDate(off); return d.getFullYear() + '年' + (d.getMonth() + 1) + '月'; }
  function daysInMonth(off) { var d = monthDate(off); return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(); }
  function dayMinutes(off, day) {
    var d = monthDate(off);
    var k = d.getFullYear() + '-' + mpad2(d.getMonth() + 1) + '-' + mpad2(day);
    var s = D.getStats()[k];
    return s ? (s.focusMinutes || 0) : 0;
  }
  function monthMax(off) { var n = daysInMonth(off), mx = 0; for (var i = 1; i <= n; i++) { var v = dayMinutes(off, i); if (v > mx) mx = v; } return mx; }
  function monthStep(off) {
    var base = monthMax(off) > 0 ? monthMax(off) : 25;
    var raw = base / 5;
    var nice = [1, 2, 5, 10, 15, 20, 25, 30, 50, 60, 100, 120, 180, 240, 300, 600];
    for (var i = 0; i < nice.length; i++) if (raw <= nice[i]) return nice[i];
    return Math.ceil(raw / 60) * 60;
  }
  function monthNiceMax(off) {
    var base = monthMax(off) > 0 ? monthMax(off) : 25;
    var step = monthStep(off);
    var nice = Math.max(step, Math.ceil(base / step) * step);
    while (nice / step < 4) nice += step;
    return nice;
  }
  function monthYLabels(off) {
    var step = monthStep(off), nice = monthNiceMax(off), lines = Math.round(nice / step), out = [];
    for (var r = 0; r <= lines; r++) out.push((nice - r * step) + '分');
    return out;
  }
  function heatOpacity(m) { if (m <= 0) return 1; if (m < 60) return 0.25; if (m < 120) return 0.6; return 1; }
  function durText(m) { return m < 60 ? '<1h' : (Math.round(m / 6) / 10) + 'h'; }
  function monthChartSvg(off) {
    var n = daysInMonth(off), step = monthStep(off), nice = monthNiceMax(off);
    var padT = 10, padB = 10, ch = 158 - padT - padB, baseY = padT + ch, dx = 44, padX = 22;
    var x0 = padX, x1 = padX + (n - 1) * dx, W = n * dx;
    var lines = Math.round(nice / step), grid = '';
    for (var r = 0; r <= lines; r++) {
      var y = padT + ch * r / lines;
      grid += '<line x1="' + x0 + '" y1="' + y + '" x2="' + x1 + '" y2="' + y + '" stroke="var(--line)" stroke-width="1"/>';
    }
    grid += '<line x1="' + x0 + '" y1="' + baseY + '" x2="' + x1 + '" y2="' + baseY + '" stroke="var(--ink3)" stroke-width="1"/>';
    var pts = [], area = 'M' + x0 + ' ' + baseY;
    for (var i = 0; i < n; i++) {
      var xx = x0 + i * dx, yv = baseY - ch * dayMinutes(off, i + 1) / nice;
      pts.push([xx, yv]); area += ' L' + xx + ' ' + yv;
    }
    area += ' L' + x1 + ' ' + baseY + ' Z';
    var line = '', dots = '';
    pts.forEach(function (p, i) { line += (i ? ' L' : 'M') + p[0] + ' ' + p[1]; });
    pts.forEach(function (p) { dots += '<circle cx="' + p[0] + '" cy="' + p[1] + '" r="2.5" fill="var(--tomato)"/>'; });
    return '<svg width="' + W + '" height="158" viewBox="0 0 ' + W + ' 158" style="display:block">' + grid +
      '<path d="' + area + '" fill="var(--tomato-soft)"/>' +
      '<path d="' + line + '" fill="none" stroke="var(--tomato)" stroke-width="2"/>' + dots + '</svg>';
  }
  function monthXLabels(off) {
    var n = daysInMonth(off), mo = monthDate(off).getMonth() + 1, out = [];
    for (var i = 1; i <= n; i++) out.push('<span style="width:44px;display:inline-block;text-align:center;font-size:10px;color:var(--ink3)">' + mo + '-' + i + '</span>');
    return out.join('');
  }
  function monthCardHtml() {
    var off = dataMonthOffset;
    return '<div class="card" style="margin-top:14px">' +
      '<div class="between">' +
      '<div class="row" style="gap:8px"><span style="font-family:Georgia,serif;font-size:15px;font-weight:600;color:var(--tomato)">月度专注统计</span>' +
      '<span style="font-size:14px;font-weight:600;color:var(--tomato)">' + monthTitle(off) + '</span></div>' +
      '<div class="row" style="gap:2px">' +
      '<button class="btn btn--ghost btn--sm" id="heatBtn" title="热力图" style="padding:4px 8px">🗓</button>' +
      '<button class="btn btn--ghost btn--sm" id="mPrev" style="padding:4px 8px">‹</button>' +
      '<button class="btn btn--ghost btn--sm" id="mNext" style="padding:4px 8px;color:' + (off >= 0 ? 'var(--line)' : 'var(--tomato)') + '">›</button>' +
      '</div></div>' +
      '<div class="row" style="margin-top:12px;align-items:stretch">' +
      '<div style="width:40px;height:158px;display:flex;flex-direction:column;justify-content:space-between;padding:4px 0;font-size:10px;color:var(--ink3)">' +
      monthYLabels(off).map(function (s) { return '<div>' + s + '</div>'; }).join('') + '</div>' +
      '<div style="flex:1;min-width:0;overflow-x:auto;margin-left:4px">' + monthChartSvg(off) +
      '<div style="margin-top:4px;white-space:nowrap">' + monthXLabels(off) + '</div></div>' +
      '</div></div>';
  }
  function heatCells(off) {
    var d = monthDate(off), n = daysInMonth(off), first = new Date(d.getFullYear(), d.getMonth(), 1);
    var lead = (first.getDay() + 6) % 7, cells = [];
    for (var i = 0; i < lead; i++) cells.push({ day: 0, minutes: 0 });
    for (var day = 1; day <= n; day++) cells.push({ day: day, minutes: dayMinutes(off, day) });
    return cells;
  }
  function heatWeeks(off) {
    var cells = heatCells(off), weeks = [];
    for (var i = 0; i < cells.length; i += 7) {
      var w = cells.slice(i, i + 7);
      while (w.length < 7) w.push({ day: 0, minutes: 0 });
      weeks.push(w);
    }
    return weeks;
  }
  function heatHtml() {
    var off = dataMonthOffset;
    var wd = ['一', '二', '三', '四', '五', '六', '日'].map(function (s) {
      return '<span style="flex:1;text-align:center;font-size:10px;color:var(--ink3)">' + s + '</span>';
    }).join('');
    var weeks = heatWeeks(off).map(function (week) {
      return '<div class="row" style="gap:0">' + week.map(function (c) {
        var box;
        if (c.day === 0) box = '<div style="width:34px;height:34px"></div>';
        else box = '<div style="position:relative;width:34px;height:34px">' +
          (c.minutes > 0
            ? '<div style="position:absolute;inset:0;border-radius:9px;background:var(--tomato);opacity:' + heatOpacity(c.minutes) + '"></div>'
            : '<div style="position:absolute;inset:0;border-radius:9px;background:var(--surface2)"></div>') +
          (c.minutes > 0 ? '<div style="position:relative;width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:9px;color:#fff">' + durText(c.minutes) + '</div>' : '') +
          '</div>';
        return '<div style="flex:1;display:flex;flex-direction:column;align-items:center">' + box +
          '<div style="font-size:10px;color:var(--ink3);margin-top:3px">' + (c.day > 0 ? c.day : '') + '</div></div>';
      }).join('') + '</div>';
    }).join('');
    return '<div>' +
      '<div class="row" style="justify-content:space-between;align-items:center">' +
      '<button id="hPrev" style="border:none;background:transparent;font-size:22px;color:var(--tomato);cursor:pointer">‹</button>' +
      '<div style="font-family:Georgia,serif;font-size:18px;font-weight:700">热力图</div>' +
      '<button id="hNext" style="border:none;background:transparent;font-size:22px;cursor:pointer;color:' + (off >= 0 ? 'var(--line)' : 'var(--tomato)') + '">›</button>' +
      '</div>' +
      '<div style="font-size:13px;color:var(--ink3);text-align:center;margin:6px 0 12px">' + monthTitle(off) + '</div>' +
      '<div class="row" style="gap:0;margin-bottom:6px">' + wd + '</div>' + weeks +
      '<div class="row" style="justify-content:center;gap:4px;margin-top:14px;align-items:center;font-size:10px;color:var(--ink3)">少' +
      '<span style="width:10px;height:10px;border-radius:2px;background:var(--tomato);opacity:.25"></span>' +
      '<span style="width:10px;height:10px;border-radius:2px;background:var(--tomato);opacity:.6"></span>' +
      '<span style="width:10px;height:10px;border-radius:2px;background:var(--tomato)"></span>多</div>' +
      '</div>';
  }
  function openHeat() {
    var panel = openModal(heatHtml());
    function bind(p) {
      p.querySelector('#hPrev').addEventListener('click', function () { dataMonthOffset -= 1; p.innerHTML = heatHtml(); bind(p); });
      p.querySelector('#hNext').addEventListener('click', function () { if (dataMonthOffset < 0) { dataMonthOffset += 1; p.innerHTML = heatHtml(); bind(p); } });
    }
    bind(panel);
  }

  function screenData() {
    if (!requireLogin()) return;
    var stats = D.getStats();
    var totalMin = D.totalFocusMinutes(), totalPomo = D.totalPomodoro();
    var todayS = stats[D.today()] || { focusMinutes: 0, pomodoroCount: 0, doneTaskCount: 0 };
    var days = Object.keys(stats);
    var avg = days.length ? Math.round(totalMin / days.length) : 0;
    // 任务占比（按记录时长聚合）
    var byTask = {};
    D.getRecords().forEach(function (r) { byTask[r.taskTitle] = (byTask[r.taskTitle] || 0) + Math.round(r.durationSec / 60); });
    var taskArr = Object.keys(byTask).map(function (k) { return { name: k, min: byTask[k] }; }).sort(function (a, b) { return b.min - a.min; }).slice(0, 6);
    var sum = taskArr.reduce(function (a, b) { return a + b.min; }, 0) || 1;
    var colors = ['#6E9B57', '#E07A5F', '#D9A441', '#7FA1B0', '#B08BC0', '#C09B6E'];
    var stops = []; var acc = 0;
    taskArr.forEach(function (t, i) { var p = t.min / sum * 100; stops.push(colors[i % colors.length] + ' ' + acc + '% ' + (acc + p) + '%'); acc += p; });
    var pieBg = taskArr.length ? 'conic-gradient(' + stops.join(',') + ')' : 'var(--surface2)';
    // 本月打断原因
    var interrupts = {};
    days.forEach(function (d) {
      var s = stats[d]; if (!s || !s.interruptCounts) return;
      Object.keys(s.interruptCounts).forEach(function (k) { interrupts[k] = (interrupts[k] || 0) + s.interruptCounts[k]; });
    });
    var interArr = Object.keys(interrupts).map(function (k) { return { k: k, v: interrupts[k] }; });
    var interMax = interArr.reduce(function (a, b) { return Math.max(a, b.v); }, 1);
    // 月度专注统计见 monthCardHtml()

    $view.innerHTML = '<h2 class="display" style="margin:0 0 12px">数据</h2>' +
      '<div class="card"><div class="overview">' + cell(totalMin, '累计专注(分)') + cell(totalPomo, '累计番茄') + cell(avg, '日均(分)') + '</div></div>' +
      '<div class="card"><div class="between"><b>当日专注</b><span class="muted3" style="font-size:12px">' + D.today() + '</span></div>' +
      '<div class="overview" style="margin-top:8px">' + cell(todayS.focusMinutes, '分钟') + cell(todayS.pomodoroCount, '番茄') + cell(todayS.doneTaskCount, '完成任务') + '</div></div>' +
      '<div class="section-title">专注时长分布</div>' +
      '<div class="card"><div class="row" style="gap:18px"><div style="width:120px;height:120px;border-radius:50%;background:' + pieBg + '"></div>' +
      '<div class="grow">' + (taskArr.length ? taskArr.map(function (t, i) {
        return '<div class="row" style="justify-content:space-between;font-size:12.5px;margin-bottom:4px"><span><i style="display:inline-block;width:10px;height:10px;border-radius:3px;background:' + colors[i % colors.length] + ';margin-right:6px"></i>' + h(t.name) + '</span><span class="muted3">' + t.min + ' 分</span></div>';
      }).join('') : '<div class="empty-hint" style="padding:10px">暂无数据</div>') + '</div></div></div>' +

      monthCardHtml() +

      '<div class="section-title">打断原因分布</div><div class="card">' +
      (interArr.length ? interArr.map(function (x) {
        return '<div style="margin-bottom:8px"><div class="between" style="font-size:12.5px"><span>' + h(x.k) + '</span><span class="muted3">' + x.v + ' 次</span></div>' +
          '<div class="progress" style="margin-top:4px"><div class="progress__bar" style="width:' + Math.round(x.v / interMax * 100) + '%"></div></div></div>';
      }).join('') : '<div class="empty-hint">暂无打断记录</div>') + '</div>' +

      '<div class="section-title">AI 洞察</div><div class="card aicard" id="insightCard"><div style="font-size:13px;line-height:1.6" id="insightText">正在生成…</div></div>';

    loadInsight();
    document.getElementById('mPrev').addEventListener('click', function () { dataMonthOffset -= 1; route(); });
    document.getElementById('mNext').addEventListener('click', function () { if (dataMonthOffset < 0) { dataMonthOffset += 1; route(); } });
    document.getElementById('heatBtn').addEventListener('click', openHeat);
  }
  function loadInsight() {
    var el = document.getElementById('insightText'); if (!el) return;
    var ctx = {
      focusMinutesToday: D.todayFocusMinutes(), pomodoroToday: D.totalPomodoro(), streak: D.computeStreak(),
      tasks: D.getTasks().filter(function (t) { return t.status === 'todo'; }).slice(0, 5).map(function (t) { return t.title; }),
    };
    api.call('ai.insight', { context: ctx, platform: 'web' })
      .then(function (data) { if (el) el.textContent = (data && data.reply) || '继续保持专注节奏。'; })
      .catch(function () { if (el) el.textContent = aiTip(ctx.pomodoroToday, ctx.focusMinutesToday, ctx.streak); });
  }

  // ================= AI =================
  var aiMsgs = [];
  function screenAi() {
    if (!requireLogin()) return;
    aiMsgs = QFStore.acct('aiChat', []).slice(-200);
    $view.innerHTML = '<div class="between"><h2 class="display" style="margin:0">AI 助手</h2><button class="btn btn--ghost btn--sm" id="aiClear">清空</button></div>' +
      '<div class="card" id="aiList" style="margin-top:12px;min-height:300px"></div>' +
      '<div class="row" style="margin-top:12px"><input class="input" id="aiInput" placeholder="问问 AI，例如：帮我排一下今天的计划"><button class="btn btn--primary" id="aiSend">发送</button></div>' +
      '<div class="row" style="margin-top:10px;flex-wrap:wrap">' +
      ['帮我制定今日计划', '我最近总被打断怎么办', '如何提升专注时长'].map(function (q) { return '<button class="pill" data-q="' + h(q) + '">' + h(q) + '</button>'; }).join('') + '</div>';
    paintAi();
    function saveAi() { QFStore.setAcct('aiChat', aiMsgs.slice(-200)); }
    function paintAi() {
      var list = document.getElementById('aiList');
      list.innerHTML = aiMsgs.length ? aiMsgs.map(function (m) {
        return '<div class="msg" style="margin-bottom:12px"><div class="msg__avatar">' + (m.role === 'user' ? '我' : '🤖') + '</div>' +
          '<div class="msg__text" style="' + (m.role === 'user' ? '' : 'color:var(--leaf-deep)') + '">' + h(m.content) + '</div></div>';
      }).join('') : '<div class="empty-hint">和 AI 聊聊你的专注计划吧</div>';
      list.scrollTop = list.scrollHeight;
    }
    function send(text) {
      text = (text || '').trim(); if (!text) return;
      aiMsgs.push({ role: 'user', content: text }); saveAi(); paintAi();
      document.getElementById('aiInput').value = '';
      var ctx = { nickname: auth.getNickname(), todayFocusMinutes: D.todayFocusMinutes(), streak: D.computeStreak() };
      // 用户想“创建/添加任务、制定计划”等时都需要模型返回待办 JSON
      var wantPlan = /计划|规划|安排|清单|制定|创建|新增|添加|建个|加个|帮我做|提醒|日程|排个|排一下|待办|任务/.test(text);
      api.call('ai.chat', { messages: aiMsgs.slice(-8), context: ctx, wantPlan: wantPlan, platform: 'web' })
        .then(function (data) {
          aiMsgs.push({ role: 'assistant', content: (data && data.reply) || '……' }); saveAi(); paintAi();
          var todos = (data && data.todos) || [];
          if (todos.length) {
            var list = D.getTasks();
            todos.forEach(function (t) { list.push({ id: D.uid(), title: t.title, durationMin: t.durationMin || 25, status: 'todo', difficulty: t.difficulty || 'medium', order: list.length, createdAt: Date.now() }); });
            D.saveTasks(list); toast('已添加 ' + todos.length + ' 个待办，可在「今日」查看');
          } else if (wantPlan) {
            toast('AI 未返回可添加的待办，换个说法再试试');
          }
        })
        .catch(function (err) {
          aiMsgs.push({ role: 'assistant', content: localReply(text) }); saveAi(); paintAi(); toast(err.message || 'AI 暂不可用，已用本地建议');
        });
    }
    document.getElementById('aiSend').addEventListener('click', function () { send(document.getElementById('aiInput').value); });
    document.getElementById('aiInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') send(e.target.value); });
    document.getElementById('aiClear').addEventListener('click', function () {
      if (!confirm('清空对话记录？')) return;
      aiMsgs = []; QFStore.setAcct('aiChat', []); paintAi();
    });
    document.querySelectorAll('[data-q]').forEach(function (b) { b.addEventListener('click', function () { send(b.dataset.q); }); });
  }
  function localReply(text) {
    if (/计划|安排|清单/.test(text)) return '可以先把今天要做的事列成 3~5 个 25 分钟番茄，按「先难后易」排序，完成一个就休息 5 分钟。';
    if (/打断/.test(text)) return '把手机调静音并放到视线外，专注前先写下「回来要做的事」，避免大脑惦记。';
    return '建议保持 25 分钟专注 + 5 分钟休息的节奏，连续 4 个番茄后休息 15~20 分钟。';
  }

  // ================= 我的 =================
  // 徽章区：按稀有度材质上色（青铜/白银/黄金/钻石）+ 未解锁半透明带锁角标，
  // 点击打开 3D 奖章看进度。口径与鸿蒙端「我的徽章」、小程序端徽章墙一致。
  function badgeSection() {
    var list = D.badgeList();
    var got = list.filter(function (b) { return b.unlocked; }).length;
    return '<div class="section-title between">我的徽章<span class="badge-level" id="badgeCount">已获得 ' + got + ' / ' + list.length + '</span></div>' +
      '<div class="badges">' + list.map(function (b, i) {
        return '<div class="badge r-' + b.rarity + (b.unlocked ? '' : ' off') + '" data-badge="' + i + '">' +
          '<div class="badge__icon">' + b.icon + (b.unlocked ? '' : '<span class="badge__lock">🔒</span>') + '</div>' +
          '<div class="badge__name">' + b.name + '</div>' +
          '<div class="badge__rar">' + b.rarityName + '</div>' +
          '</div>';
      }).join('') + '</div>';
  }

  function screenMe() {
    var p = D.getProfile();
    var guest = !isLogged();
    // 游客也允许改昵称/签名（与鸿蒙端一致，仅本地保存不上云）。
    // 一律以本地档案为准：登录后 auth 里那份是「登录那一刻」的快照，
    // 别的端改过的名字只会体现在档案里，用它兜底才不会盖住同步过来的新值。
    var name = (p.nickname || auth.getNickname() || '游客');
    var li = D.levelInfo(p);
    var ts = D.tomatoStats();

    $view.innerHTML = '<h2 class="display" style="margin:0 0 12px">我的</h2>' +
      // 等级卡片（仿小黑盒，对齐小程序端 / 鸿蒙端）
      // 底色由当前主题 --lv-* 决定，随主题切换而变化；段位色仅作右上角点缀
      // 点整卡进入「编辑资料」（与小程序端 / 鸿蒙端入口一致）
      '<div class="level-card" id="lvCard" style="--lv-accent-soft:' + hexA(li.tier.color, 0.34) + '">' +
      '<div class="level-card__head">' +
      '<div class="level-card__ava">' + h(firstCp(p.avatarSeed || name)) +
      '<span class="level-card__lv" style="background:' + li.tier.color + '">Lv.' + li.level + '</span></div>' +
      '<div class="level-card__info"><div class="level-card__name">' +
      '<span class="level-card__nick">' + h(name) + '</span></div>' +
      '<div class="level-card__bio">' + h(p.bio || '把专注，种成一片番茄园') + '</div></div>' +
      (guest ? '<button class="level-card__btn" id="goLogin">登录</button>' : '<button class="level-card__btn" id="logout">退出</button>') +
      '</div>' +
      '<div class="level-card__body">' +
      '<div class="level-card__row"><span class="level-card__label">经验值</span>' +
      '<span class="level-card__exp">' + (guest ? 0 : li.exp) + '<i> / ' + li.need + '</i></span></div>' +
      '<div class="level-card__track"><div class="level-card__fill" style="width:' + li.pct + '%"></div></div>' +
      '<div class="level-card__hint">再获得 ' + li.remain + ' 经验升级到 Lv.' + (li.level + 1) + '</div>' +
      '</div></div>' +

      '<div class="section-title between">我的番茄园<span class="badge-level">' + ts.level + '</span></div>' +
      '<div class="card">' +
      '<div class="row" style="justify-content:space-between;font-size:11.5px;color:var(--ink3)">' +
      '<span>今日 +' + D.todayPlanted() + ' · 进度 ' + D.todayProgress() + '/' + D.POMODOROS_PER_TOMATO + '</span>' +
      '<span>已种植 ' + ts.harvested + ' · 枯萎 ' + ts.dead + '</span></div>' +
      '<div class="progress" style="margin-top:6px"><div class="progress__bar" style="width:' + ts.pct + '%"></div></div>' +
      '<div class="garden" id="gardenGrid">' + D.tomatoCells().map(function (c) {
        if (c.state === 'tomato') return '<span class="garden__cell tomato">🍅</span>';
        if (c.state === 'dead') return '<span class="garden__cell dead" data-dead="1">🥀</span>';
        if (c.state === 'more') return '<span class="garden__cell more">+' + c.more + '</span>';
        return '<span class="garden__cell empty">+</span>';
      }).join('') + '</div>' +
      '<div class="muted3" style="font-size:11.5px;margin-top:8px">' + D.tomatoHint() + '</div>' +
      (ts.dead > 0 ? '<div class="muted3" style="font-size:11px;margin-top:4px;color:var(--tomato)">可用专注番茄 ' + ts.focusAvailable + ' · 点击枯萎番茄消耗 2 个清除</div>' : '') +
      '</div>' +

      badgeSection() +

      '<div class="section-title">外观主题</div><div class="row" id="themeRow" style="flex-wrap:wrap">' +
      D.THEME_KEYS.map(function (k) { return '<button class="pill ' + (D.getTheme() === k ? 'is-on' : '') + '" data-th="' + k + '">' + D.THEMES[k].name + '</button>'; }).join('') + '</div>' +

      '<div class="section-title">更多</div><div class="card">' +
      row('🔄', '重看新手引导', 'replay') +
      row('🔔', '通知提醒', 'notify') +
      row('🌿', '关于青番', 'about') +
      row('📄', '用户协议', 'agreement-user') +
      row('🔒', '隐私政策', 'agreement-privacy') +
      row('✉️', '意见反馈', 'feedback') +
      '</div>';

    // 卡内按钮不要把点击冒泡给「编辑资料」
    var gl = document.getElementById('goLogin'); if (gl) gl.addEventListener('click', function (e) {
      e.stopPropagation(); location.href = 'login.html';
    });
    var lo = document.getElementById('logout'); if (lo) lo.addEventListener('click', function (e) {
      e.stopPropagation();
      if (!confirm('退出登录？')) return;
      auth.clearSession(); toast('已退出');
      renderRoute(); // 不能再用 go('me')：hash 已是 #/me 不会重渲染
    });
    var lvCard = document.getElementById('lvCard');
    if (lvCard) lvCard.addEventListener('click', function () { editProfileModal(); });
    document.getElementById('themeRow').addEventListener('click', function (e) {
      var b = e.target.closest('[data-th]'); if (!b) return;
      // 只切主题、不重渲染：setTheme 直接改 <html data-theme>，背景/卡片即时变色。
      // 选中态必须手动同步——若在这里调 go('me')，当前 hash 已是 #/me 时不会触发
      // hashchange、页面不重渲染，按钮高亮就会「卡」在原主题上。
      D.setTheme(b.dataset.th); paintThemeUI();
    });
    var garden = document.getElementById('gardenGrid');
    if (garden) garden.addEventListener('click', function (e) {
      if (!e.target.closest('[data-dead]')) return;
      if (!confirm('消耗 2 个专注番茄，清除 1 棵枯萎番茄？')) return;
      if (D.clearDead()) { toast('已清除 1 棵枯萎番茄 🥀'); go('me'); }
      else toast('专注番茄不足，需要 2 个');
    });
    document.querySelectorAll('.badges [data-badge]').forEach(function (n) {
      n.addEventListener('click', function () { openBadgeCoin(Number(n.dataset.badge)); });
    });
    document.querySelectorAll('.card [data-more]').forEach(function (n) {
      n.addEventListener('click', function () {
        var m = n.dataset.more;
        if (m === 'replay') { obIndex = 0; go('onboarding'); }
        else if (m === 'notify') {
          var on = !p.notifyEnabled; p.notifyEnabled = on; D.saveProfile(p); toast(on ? '已开启提醒' : '已关闭提醒'); go('me');
        }
        else if (m === 'about') { go('about'); }
        else if (m === 'agreement-user') { location.hash = '#/agreement?type=user'; }
        else if (m === 'agreement-privacy') { location.hash = '#/agreement?type=privacy'; }
        else if (m === 'feedback') { go('feedback'); }
      });
    });
  }
  function row(icon, label, more) {
    return '<div class="between" data-more="' + more + '" style="padding:10px 0;cursor:pointer"><span>' + icon + ' ' + label + '</span><span class="muted3">›</span></div>';
  }

  // ---------- 编辑资料（昵称 / 个性签名）----------
  // 入口与另两端一致：点「我的」页的等级卡片。
  // 规格：昵称必填、去首尾空格、≤ 12 字；签名可空、≤ 30 字；实时字数计数。
  function editProfileModal() {
    var p = D.getProfile();
    var guest = !isLogged();
    var oldName = guest ? (p.nickname || '游客') : (auth.getNickname() || p.nickname);

    var panel = openModal(
      '<div class="modal__title">编辑资料</div>' +
      '<div class="editp__ava" id="epAva"></div>' +
      '<div class="field">' +
      '<div class="field__top"><span class="field__label">昵称</span>' +
      '<span class="field__count" id="epNickCount"></span></div>' +
      '<input class="input" id="epNick" type="text" autocomplete="off" placeholder="你的昵称">' +
      '</div>' +
      '<div class="field">' +
      '<div class="field__top"><span class="field__label">个性签名</span>' +
      '<span class="field__count" id="epBioCount"></span></div>' +
      '<input class="input" id="epBio" type="text" autocomplete="off" placeholder="写一句鼓励自己的话">' +
      '</div>' +
      '<div class="modal__actions">' +
      '<button class="btn" data-close>取消</button>' +
      '<button class="btn btn--primary" id="epSave">保存</button>' +
      '</div>'
    );

    var nickEl = panel.querySelector('#epNick');
    var bioEl = panel.querySelector('#epBio');
    var nickCnt = panel.querySelector('#epNickCount');
    var bioCnt = panel.querySelector('#epBioCount');
    var avaEl = panel.querySelector('#epAva');
    nickEl.value = oldName;
    bioEl.value = p.bio || '';

    // 实时反馈：超限即时按码点截断、更新计数与头像预览
    function refresh() {
      if (cpLen(nickEl.value) > MAX_NICK) nickEl.value = cpCut(nickEl.value, MAX_NICK);
      if (cpLen(bioEl.value) > MAX_BIO) bioEl.value = cpCut(bioEl.value, MAX_BIO);
      var n = cpLen(nickEl.value), b = cpLen(bioEl.value);
      nickCnt.textContent = n + ' / ' + MAX_NICK;
      bioCnt.textContent = b + ' / ' + MAX_BIO;
      nickCnt.classList.toggle('is-full', n >= MAX_NICK);
      bioCnt.classList.toggle('is-full', b >= MAX_BIO);
      avaEl.textContent = firstCp(nickEl.value.trim() || '友');
    }
    nickEl.addEventListener('input', refresh);
    bioEl.addEventListener('input', refresh);
    refresh();
    setTimeout(function () { nickEl.focus(); nickEl.select(); }, 30);

    function save() {
      var nick = cpCut(nickEl.value.trim(), MAX_NICK);
      var bio = cpCut(bioEl.value.trim(), MAX_BIO);
      if (!nick) { toast('昵称不能为空'); nickEl.focus(); return; }

      var np = D.getProfile();
      // 头像：当前头像就等于旧昵称首字 → 说明没自定义过，跟着新昵称走；
      // 否则（自定义过头像）保持不动。
      if ((np.avatarSeed || '') === firstCp(np.nickname || '')) np.avatarSeed = firstCp(nick);
      np.nickname = nick;
      np.bio = bio;
      D.saveProfile(np);                    // 本地 + 云端同步（未登录只落本地）
      if (!guest) auth.setNickname(nick);   // 登录态里同步，否则会被登录昵称盖住

      closeModal();
      toast('资料已保存');
      renderRoute();  // hash 已是 #/me，不会触发 hashchange，必须显式重渲染
    }

    panel.querySelector('#epSave').addEventListener('click', save);
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    [nickEl, bioEl].forEach(function (el) {
      el.addEventListener('keydown', function (e) {
        if (e.key === 'Enter') { e.preventDefault(); save(); }
      });
    });
  }

  // ===== 徽章 3D 奖章 =====
  // 仿照鸿蒙端 CoinBadge / 小程序端徽章墙：
  // 硬币按稀有度材质配色（未解锁灰 / 青铜 / 白银 / 黄金 / 钻石），自动左右摆动 ±30°，
  // 也可拖动检视；下方给阶段名、进度条与「再积累多少升阶」文案。
  function openBadgeCoin(idx) {
    var list = D.badgeList();
    var b = list[idx]; if (!b) return;
    var canPreview = b.unlocked && b.level < 4;
    var previewNext = false;

    var panel = openModal(
      '<div class="modal__title" style="text-align:center">' + h(b.name) + '</div>' +
      '<div id="coinStage" class="coin-stage"></div>' +
      '<canvas id="coinCanvas" width="320" height="320" style="width:232px;height:232px;display:block;margin:2px auto 0;touch-action:none;cursor:grab"></canvas>' +
      '<div class="muted3" style="font-size:11.5px;text-align:center;margin-top:2px">徽章自动旋转 · 可左右拖动检视</div>' +
      '<div class="coin-prog">' +
      '<div class="coin-prog__row"><span>' + (b.unlocked ? b.rarityName : '未解锁') + '</span><span>' + h(b.progressText) + '</span></div>' +
      '<div class="progress"><div class="progress__bar" style="width:' + b.pct + '%"></div></div>' +
      '<div class="muted3" style="font-size:11.5px;margin-top:6px;line-height:1.6">' + h(b.desc) + '</div>' +
      '</div>' +
      (canPreview ? '<button class="btn" id="coinNext" style="width:100%;margin-top:12px">预览下一等级 · ' + b.nextName + '</button>' : '') +
      '<div class="action" style="margin-top:12px"><button class="btn btn--primary" style="width:100%" id="coinKnow">知道了</button></div>'
    );

    var stage = panel.querySelector('#coinStage');
    var nextBtn = panel.querySelector('#coinNext');
    panel.querySelector('#coinKnow').addEventListener('click', closeModal);

    var cv = panel.querySelector('#coinCanvas');
    var ctx = cv.getContext('2d');
    var R = 140, cx = 160, cy = 160;
    var angle = 0, tick = 0, dragging = false, lastX = 0, shownTier = b.level;

    // 阶段名胶囊
    function paintStage() {
      var tier = D.BADGE_TIER_COLORS[shownTier] || D.BADGE_TIER_COLORS[0];
      stage.innerHTML = '<span class="coin-stage__pill m-' + tier.key + '">' +
        (b.unlocked ? (previewNext ? '下一等级 · ' + b.nextName : '已获得 · ' + tier.name) : '未解锁') + '</span>';
    }

    function ell(c, ecx, ecy, rx, ry) {
      c.beginPath();
      if (c.ellipse) { c.ellipse(ecx, ecy, rx, ry, 0, 0, Math.PI * 2); }
      else { c.save(); c.translate(ecx, ecy); c.scale(rx, ry); c.arc(0, 0, 1, 0, Math.PI * 2); c.restore(); }
      c.closePath();
    }

    function draw() {
      var rad = angle * Math.PI / 180, c = Math.cos(rad);
      var faceRx = Math.max(1, R * Math.abs(c));
      var thickness = R * 0.3;
      var off = thickness * (0.25 + 0.75 * Math.abs(Math.sin(rad)));
      var nearX = cx - off / 2, i, k, x, shade;
      var pal = D.BADGE_TIER_COLORS[shownTier] || D.BADGE_TIER_COLORS[0];
      var side = pal.side;
      ctx.clearRect(0, 0, 320, 320);
      // 侧面厚度带：用材质暗色做明暗渐变，越靠后越暗
      for (i = 14; i >= 1; i--) {
        k = i / 14; x = nearX + off * k; shade = 0.72 + 0.28 * (1 - k);
        ell(ctx, x, cy, faceRx, R);
        ctx.fillStyle = 'rgb(' + Math.round(side[0] * shade) + ',' + Math.round(side[1] * shade) + ',' + Math.round(side[2] * shade) + ')';
        ctx.fill();
      }
      // 正面
      ell(ctx, nearX, cy, faceRx, R);
      var hx = nearX - faceRx * 0.4, hy = cy - R * 0.45;
      var fg = ctx.createRadialGradient(hx, hy, faceRx * 0.05, nearX, cy, Math.max(faceRx, R));
      fg.addColorStop(0, '#ffffff');
      fg.addColorStop(0.38, pal.face);
      fg.addColorStop(0.82, pal.face2);
      fg.addColorStop(1, pal.side ? 'rgb(' + Math.round(side[0] * 0.75) + ',' + Math.round(side[1] * 0.75) + ',' + Math.round(side[2] * 0.75) + ')' : pal.face2);
      ctx.fillStyle = fg; ctx.fill();
      ctx.lineWidth = Math.max(1.5, R * 0.05); ctx.strokeStyle = pal.face2; ctx.stroke();
      // 币面刻纹 + 内圈（正对时能看到，侧转时随透视压缩）
      ell(ctx, nearX, cy, faceRx * 0.9, R * 0.9);
      ctx.lineWidth = 1.2; ctx.globalAlpha = 0.5; ctx.strokeStyle = pal.glyph; ctx.stroke(); ctx.globalAlpha = 1;
      // 图标：只被币面椭圆裁剪，不做横向压缩，转近侧面也不会缩没
      ctx.save();
      ell(ctx, nearX, cy, faceRx * 0.86, R * 0.86); ctx.clip();
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.font = 'bold ' + Math.round(R * 0.72) + 'px sans-serif';
      ctx.fillText(b.icon || '★', nearX, cy);
      ctx.restore();
      // 左上高光
      ctx.save();
      ell(ctx, nearX - faceRx * 0.38, cy - R * 0.42, faceRx * 0.3, R * 0.12);
      ctx.fillStyle = 'rgba(255,255,255,0.42)'; ctx.fill();
      ctx.restore();
    }

    paintStage();
    // 自动摆动：angle = 30°·sin(t)，周期约 3.5s；拖动时暂停。
    // 用定时器而不是 rAF：后台标签页/无头环境下 rAF 会被挂起，定时器更稳。
    // 弹窗一关（canvas 脱离文档）就自动清掉，不留循环。
    var timer = setInterval(function () {
      if (!cv.isConnected) { clearInterval(timer); return; }
      if (dragging) return;
      tick += 0.06; angle = 30 * Math.sin(tick); draw();
    }, 33);

    cv.addEventListener('pointerdown', function (e) { dragging = true; lastX = e.clientX; cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', function (e) {
      if (!dragging) return;
      angle = Math.max(-30, Math.min(30, angle + (e.clientX - lastX) * 0.8));
      lastX = e.clientX; draw();
    });
    function up() {
      window.removeEventListener('pointerup', up);
      if (!dragging) return;
      dragging = false; cv.style.cursor = 'grab';
    }
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    window.addEventListener('pointerup', up);

    if (nextBtn) nextBtn.addEventListener('click', function () {
      previewNext = !previewNext;
      shownTier = previewNext ? b.level + 1 : b.level;
      nextBtn.textContent = previewNext ? '返回当前等级' : '预览下一等级 · ' + b.nextName;
      paintStage();
      draw();
    });
  }

  // ===== 关于 / 协议 / 隐私 / 反馈 =====
  function screenAbout() {
    $view.innerHTML =
      '<div class="center" style="padding:28px 0 8px"><div style="font-size:54px">🍅</div>' +
      '<h2 class="display" style="margin:10px 0 4px">青番</h2>' +
      '<div class="muted3" style="font-size:12px">v1.0.0 · AI 番茄钟智能助手</div></div>' +
      '<div class="card"><div class="about-text">把专注，种成一片番茄园。\n一款会陪你成长的专注工具。</div></div>' +
      '<div class="section-title">功能</div><div class="card">' +
      row('✅', '今日待办 + 专注计时', 'noop') +
      row('🤖', 'AI 智能助手', 'noop') +
      row('🏫', '自习室共学', 'noop') +
      row('🍅', '番茄园与徽章', 'noop') +
      '</div>' +
      '<div class="section-title">条款</div><div class="card">' +
      row('📄', '用户协议', 'agreement-user') +
      row('🔒', '隐私政策', 'agreement-privacy') +
      '</div>' +
      '<div class="muted3 center" style="font-size:11px;margin-top:16px">© 2026 青番团队</div>';
    document.querySelectorAll('#view [data-more]').forEach(function (n) {
      n.addEventListener('click', function () {
        var m = n.dataset.more;
        if (m === 'agreement-user') location.hash = '#/agreement?type=user';
        else if (m === 'agreement-privacy') location.hash = '#/agreement?type=privacy';
      });
    });
  }

  function screenAgreement() {
    var type = /type=privacy/.test(location.hash) ? 'privacy' : 'user';
    var title = type === 'privacy' ? '隐私政策' : '用户协议';
    var body = type === 'privacy'
      ? '我们非常重视你的隐私。\n1. 账号数据（待办、专注记录、统计、资料）在你登录后按手机号加密存储在云端，用于三端同步。\n2. 未登录时数据仅保存在本机，不会上传。\n3. 我们不会将你的个人数据出售或提供给第三方，除法律法规要求外不对外披露。\n4. 你可以随时退出登录或联系客服删除账号数据。'
      : '欢迎使用青番（AI 番茄钟）。\n1. 本应用帮助你规划待办、进行番茄专注、记录成长数据。\n2. 请勿利用本应用从事任何违法违规活动。\n3. AI 生成内容仅供参考，请自行判断并承担使用后果。\n4. 我们会持续优化服务，保留对功能与条款进行调整的权利。';
    $view.innerHTML = '<h2 class="display" style="margin:0 0 12px">' + title + '</h2>' +
      '<div class="card"><div class="agree-text">' + h(body).replace(/\n/g, '<br>') + '</div></div>' +
      '<button class="btn" style="width:100%;margin-top:6px" id="agBack">返回</button>';
    document.getElementById('agBack').addEventListener('click', function () { go('me'); });
  }

  function screenFeedback() {
    $view.innerHTML = '<h2 class="display" style="margin:0 0 12px">意见反馈</h2>' +
      '<div class="card"><textarea class="input" id="fbText" placeholder="说说你的建议或遇到的问题…" style="height:120px;resize:vertical"></textarea>' +
      '<input class="input" id="fbContact" placeholder="联系方式（选填）" style="margin-top:10px">' +
      '<button class="btn btn--primary" id="fbSend" style="width:100%;margin-top:12px">提交反馈</button></div>' +
      '<div class="muted3" style="font-size:11px;margin-top:10px">感谢你的反馈，我们会认真对待每一条建议。</div>';
    document.getElementById('fbSend').addEventListener('click', function () {
      var v = document.getElementById('fbText').value.trim();
      if (!v) { toast('请先填写反馈内容'); return; }
      QFStore.setAcct('feedback', (QFStore.acct('feedback', []) || []).concat([{ text: v, contact: document.getElementById('fbContact').value.trim(), at: Date.now() }]));
      document.getElementById('fbText').value = '';
      document.getElementById('fbContact').value = '';
      toast('已提交，感谢反馈！');
    });
  }

  // ===== 待办全完成 → 换一批（登录专属，AI）=====
  function replaceTasks(todos) {
    var cur = {};
    D.getTasks().forEach(function (t) { cur[t.title] = true; });
    var fresh = todos.filter(function (t) { return t && t.title && !cur[t.title]; });
    var use = fresh.length ? fresh : todos;
    var list = use.map(function (t, i) {
      return { id: D.uid(), title: String(t.title).slice(0, 60), durationMin: t.durationMin || 25, status: 'todo', difficulty: t.difficulty || 'medium', order: i, createdAt: Date.now() };
    });
    D.saveTasks(list);
    toast('已更新 ' + list.length + ' 个待办');
    go('today');
  }
  function localSuggest() {
    var GENERIC = [
      { title: '整理今日笔记', durationMin: 25, difficulty: 'easy' },
      { title: '复习昨天学的内容', durationMin: 25, difficulty: 'medium' },
      { title: '阅读 30 页书', durationMin: 45, difficulty: 'medium' },
      { title: '背 50 个单词', durationMin: 25, difficulty: 'easy' },
      { title: '完成一套练习题', durationMin: 60, difficulty: 'hard' },
      { title: '写一份学习小结', durationMin: 25, difficulty: 'medium' },
    ];
    var cur = {}, seen = {};
    D.getTasks().forEach(function (t) { cur[t.title] = true; });
    var cand = (D.taskHistory() || []).concat(GENERIC).filter(function (t) {
      if (!t || !t.title || cur[t.title] || seen[t.title]) return false; seen[t.title] = true; return true;
    });
    for (var i = cand.length - 1; i > 0; i--) { var j = Math.floor(Math.random() * (i + 1)); var tmp = cand[i]; cand[i] = cand[j]; cand[j] = tmp; }
    return cand.slice(0, 3);
  }
  function regenerateTodos() {
    if (!isLogged()) { toast('登录后可自动创建待办'); return; }
    var memory = QFStore.acct('aiChat', []) || [];
    var msgs = memory.filter(function (m) { return m && m.content; }).slice(-10).map(function (m) { return { role: m.role === 'user' ? 'user' : 'assistant', content: m.content }; });
    msgs.push({ role: 'user', content: '我的待办都完成了，帮我制定一批新的今日待办（尽量和之前不重复），2-6 条即可。' });
    var ctx = { nickname: auth.getNickname(), todayFocusMinutes: D.todayFocusMinutes(), streak: D.computeStreak(), pomodoro: D.totalPomodoro() };
    toast('正在生成…');
    api.call('ai.chat', { messages: msgs, wantPlan: true, context: ctx, platform: 'web' })
      .then(function (data) { var t = (data && data.todos) || []; replaceTasks(t.length ? t : localSuggest()); })
      .catch(function () { replaceTasks(localSuggest()); });
  }
  function maybeTodoRefresh() {
    if (!isLogged()) return;
    var tasks = D.getTasks();
    if (!tasks.length || !tasks.every(function (t) { return t.status === 'done'; })) return;
    var today = D.today();
    if (QFStore.acct('todoRefreshAsked', '') === today) return;
    QFStore.setAcct('todoRefreshAsked', today);
    var panel = openModal('<div class="modal__title" style="text-align:center">今日待办已完成 🎉</div>' +
      '<div class="muted3" style="font-size:12.5px;text-align:center;margin-top:8px">待办都完成啦，根据你的习惯换一批新的待办？</div>' +
      '<div class="modal__actions"><button class="btn" id="trNo">先不用</button><button class="btn btn--primary" id="trYes">换一批</button></div>');
    panel.querySelector('#trNo').addEventListener('click', closeModal);
    panel.querySelector('#trYes').addEventListener('click', function () { closeModal(); regenerateTodos(); });
  }

  // ================= 自习室（单房间详情，对齐鸿蒙端）=================
  var sr = { room: null, members: [], comments: [], replyTo: null, dissolveTimer: null };

  function screenStudyroom() {
    if (!requireLogin()) return;
    $view.innerHTML = '<div class="between" style="margin-bottom:12px">' +
        '<div><h2 class="display" style="margin:0">自习室</h2>' +
        '<div class="muted3" style="font-size:12px;margin-top:2px">和好友一起，专注不孤单</div></div>' +
        '<div class="row" id="srActions"></div></div>' +
      '<div id="srBody"><div class="empty-hint">加载中…</div></div>';
    loadStudyroom();
  }

  function loadStudyroom() {
    api.call('room.listMine').then(function (data) {
      var list = (data && data.list) || [];
      if (!list.length) { sr.room = null; sr.members = []; renderEntry(); return; }
      api.call('room.get', { roomId: list[0].id }).then(function (room) {
        sr.room = room;
        sr.members = room.members || [];
        renderRoomHome();
      }).catch(function (err) {
        document.getElementById('srBody').innerHTML = '<div class="empty-hint">' + h(err.message) + '</div>';
      });
    }).catch(function (err) {
      document.getElementById('srBody').innerHTML = '<div class="empty-hint">' + h(err.message) + '</div>';
    });
  }

  function renderEntry() {
    var actions = document.getElementById('srActions');
    actions.innerHTML = '<button class="btn btn--ghost btn--sm" id="srJoin">🔑 加入</button>' +
      '<button class="btn btn--primary btn--sm" id="srCreate">＋ 创建</button>';
    actions.querySelector('#srJoin').addEventListener('click', srJoinModal);
    actions.querySelector('#srCreate').addEventListener('click', srCreateModal);
    document.getElementById('srBody').innerHTML =
      '<div class="card" id="eJoin" style="text-align:center;padding:30px 0;cursor:pointer">' +
        '<div style="font-size:30px">🔑</div>' +
        '<div class="display" style="font-size:17px;margin-top:14px">加入自习室</div>' +
        '<div class="muted3" style="font-size:12px;margin-top:6px">输入好友分享的房间号 / 加入码</div></div>' +
      '<div class="card" id="eCreate" style="text-align:center;padding:30px 0;cursor:pointer;margin-top:14px">' +
        '<div style="font-size:30px">🏠</div>' +
        '<div class="display" style="font-size:17px;margin-top:14px">创建自习室</div>' +
        '<div class="muted3" style="font-size:12px;margin-top:6px">新建一个自习室，邀请好友加入</div></div>';
    document.getElementById('eJoin').addEventListener('click', srJoinModal);
    document.getElementById('eCreate').addEventListener('click', srCreateModal);
  }

  function memberName(m) {
    var uid = auth.getUserId();
    if (m.user_id === uid) return auth.getNickname() || '我';
    return m.nickname || ('用户 …' + String(m.user_id || '').slice(-6));
  }

  function renderRoomHome() {
    var r = sr.room;
    var uid = auth.getUserId();
    var actions = document.getElementById('srActions');
    actions.innerHTML = '';
    var order = sr.members.slice().sort(function (a, b) { return (b.focus_minutes || 0) - (a.focus_minutes || 0); });
    sr.members = order;
    var focusing = order.filter(function (m) { return m.focusing === 1; }).length;
    var myRank = 0;
    order.forEach(function (m, i) { if (m.user_id === uid) myRank = i + 1; });
    if (myRank === 1) D.recordChampion();
    var joinCode = r.join_code || r.id;

    document.getElementById('srBody').innerHTML =
      '<div class="card">' +
        '<div class="between" style="align-items:flex-start">' +
          '<div style="flex:1;min-width:0">' +
            '<div class="display" style="font-size:20px;font-weight:700">' + h(r.name) + '</div>' +
            '<div class="row" id="jcRow" style="align-items:center;gap:6px;margin-top:4px;cursor:pointer">' +
              '<span class="muted3" style="font-size:11px">加入码</span>' +
              '<b style="font-size:13.5px">' + h(joinCode) + '</b>' +
              '<span style="color:var(--leaf);font-size:12px">📋</span></div>' +
            '<span class="tag" style="margin-top:8px;display:inline-block">' + (r.member_count || order.length || 1) + ' 人</span>' +
          '</div>' +
          '<div style="text-align:right;flex-shrink:0">' +
            '<div style="font-size:24px;font-weight:800;color:var(--tomato)">' + focusing + '</div>' +
            '<div class="muted3" style="font-size:10.5px">正在专注中</div>' +
            '<div style="font-size:20px;font-weight:800;color:var(--tomato);margin-top:8px">' + (myRank || 1) + '</div>' +
            '<div class="muted3" style="font-size:10.5px">当前排名</div>' +
          '</div>' +
        '</div>' +
        '<div class="row" style="margin-top:14px">' +
          '<button class="btn btn--primary btn--sm" id="srBoard">📖 留言</button>' +
          '<button class="btn btn--ghost btn--sm" id="srShare">↗ 分享</button>' +
        '</div>' +
        (r.daily_min > 0 ? '<div class="muted3" style="font-size:11px;margin-top:10px">每日最低专注 ' + r.daily_min + ' 分钟 · 未达标当日会被移出</div>' : '') +
      '</div>' +
      '<div class="section-title display">成员排行</div>' +
      '<div id="srMembers"></div>' +
      '<button class="btn btn--ghost" id="srDanger" style="width:100%;margin-top:18px;color:var(--tomato)">' + (r.role === 'owner' ? '解散自习室' : '退出自习室') + '</button>';

    var membersBox = document.getElementById('srMembers');
    if (!order.length) {
      membersBox.innerHTML = '<div class="empty-hint">暂无成员</div>';
    } else {
      membersBox.innerHTML = order.map(function (m, i) {
        var rankColor = i === 0 ? '#D9A441' : i === 1 ? '#84917D' : i === 2 ? '#E07A5F' : 'var(--line)';
        var canKick = r.role === 'owner' && m.user_id !== uid && m.role !== 'owner';
        return '<div class="card" data-member="' + h(m.user_id) + '" ' + (canKick ? 'data-kick="1" ' : '') + 'style="margin-bottom:10px;display:flex;align-items:center' + (canKick ? ';cursor:pointer' : '') + '">' +
          '<div style="width:24px;height:24px;border-radius:12px;background:' + rankColor + ';color:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;flex-shrink:0">' + (i + 1) + '</div>' +
          '<div style="flex:1;min-width:0;margin-left:10px">' +
            '<div class="row" style="align-items:center;gap:6px"><b style="font-size:14px">' + h(memberName(m)) + '</b>' +
              (m.role === 'owner' ? ' <span class="tag" style="color:#D9A441;background:#F4E8CE">房主</span>' : '') + '</div>' +
            '<div class="muted3" style="font-size:11.5px;margin-top:3px">今日已专注 ' + (m.today_minutes || 0) + ' 分钟</div>' +
            '<div class="row" style="gap:6px;margin-top:6px">' +
              '<span class="tag" style="color:#E07A5F;background:#F6E1D6">连续专注 ' + (m.streak_days || 0) + ' 天</span>' +
              '<span class="tag" style="color:#D9A441;background:#F4E8CE">共专注 ' + (m.total_days || 0) + ' 天</span></div>' +
          '</div>' +
          '<div style="text-align:right;flex-shrink:0"><div style="font-size:20px;font-weight:800;color:var(--ink)">' + (m.focus_minutes || 0) + '</div>' +
          '<div class="muted3" style="font-size:10px">分钟</div></div>' +
        '</div>';
      }).join('');
      membersBox.querySelectorAll('[data-kick]').forEach(function (n) {
        n.addEventListener('click', function () { askKick(n.dataset.member); });
      });
    }

    document.getElementById('jcRow').addEventListener('click', function () { copy(joinCode, '加入码已复制'); });
    document.getElementById('srBoard').addEventListener('click', openBoard);
    document.getElementById('srShare').addEventListener('click', function () {
      var text = '青番自习室邀请：' + (auth.getNickname() || '好友') + ' 邀请你进入「' + r.name + '」自习室，房间号 ' + r.id + '，一起专注吧！';
      copy(text, '分享文案已复制');
    });
    document.getElementById('srDanger').addEventListener('click', function () {
      if (r.role === 'owner') askDelete(); else askLeave();
    });
  }

  function srCreateModal() {
    var panel = openModal('<div class="modal__title">创建自习室</div>' +
      '<div class="muted3" style="font-size:11.5px;margin-bottom:10px">起个名字，喊上好友一起学</div>' +
      '<input class="input" id="rName" placeholder="房间名称">' +
      '<div class="row" style="align-items:center;justify-content:space-between;margin-top:12px"><span>设置密码</span><input type="checkbox" id="rUsePwd"></div>' +
      '<input class="input" id="rPwd" placeholder="房间密码" style="margin-top:10px;display:none">' +
      '<div class="row" style="align-items:center;justify-content:space-between;margin-top:12px"><span>每日最低专注</span><span><input class="input" id="rDaily" value="30" style="width:70px;text-align:right"> 分钟</span></div>' +
      '<div class="muted3" style="font-size:10.5px;margin-top:6px">未达标当日会被移出；填 0 表示不设限</div>' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--primary" id="rDo">创建</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    panel.querySelector('#rUsePwd').addEventListener('change', function (e) {
      panel.querySelector('#rPwd').style.display = e.target.checked ? '' : 'none';
    });
    panel.querySelector('#rDo').addEventListener('click', function () {
      var name = panel.querySelector('#rName').value.trim();
      if (!name) { toast('请输入名称'); return; }
      var daily = parseInt(panel.querySelector('#rDaily').value, 10);
      if (!isFinite(daily) || daily < 0) daily = 30;
      var usePwd = panel.querySelector('#rUsePwd').checked;
      api.call('room.create', { name: name, password: usePwd ? panel.querySelector('#rPwd').value : '', dailyMin: daily, nickname: auth.getNickname() || '', platform: 'web' })
        .then(function (room) { closeModal(); copy(room.id, '已创建，房间号 ' + room.id); loadStudyroom(); })
        .catch(function (err) { toast(err.message || '创建失败'); });
    });
  }

  function srJoinModal() {
    var panel = openModal('<div class="modal__title">加入自习室</div>' +
      '<div class="muted3" style="font-size:11.5px;margin-bottom:10px">输入好友分享的房间号 / 加入码</div>' +
      '<input class="input" id="rId" placeholder="房间号 / 加入码">' +
      '<input class="input" id="rPwd2" placeholder="房间密码（无则留空）" style="margin-top:10px">' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--primary" id="rJoin2">加入</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    panel.querySelector('#rJoin2').addEventListener('click', function () {
      var id = panel.querySelector('#rId').value.trim();
      if (!id) { toast('请输入房间号'); return; }
      api.call('room.join', { roomId: id, password: panel.querySelector('#rPwd2').value, nickname: auth.getNickname() || '', platform: 'web' })
        .then(function () { closeModal(); toast('已加入'); loadStudyroom(); })
        .catch(function (err) { toast(err.message || '加入失败'); });
    });
  }

  function openBoard() {
    sr.replyTo = null;
    loadBoardComments();
  }
  function loadBoardComments() {
    api.call('comment.list', { roomId: sr.room.id, page: 1, pageSize: 50 }).then(function (data) {
      sr.comments = (data.list || []).slice().sort(function (a, b) { return Number(a.created_at) - Number(b.created_at); });
      renderBoard();
    }).catch(function (err) { toast(err.message || '加载失败'); });
  }
  function renderBoard() {
    var panel = document.getElementById('boardModalPanel');
    if (!panel) {
      panel = openModal('<div class="modal__title">留言</div>' +
        '<div class="muted3" style="font-size:11px;margin-bottom:10px">' + h(sr.room.name) + '</div>' +
        '<div id="boardReply"></div>' +
        '<div class="row" style="gap:8px"><input class="input" id="bInput" placeholder="写一句留言…" style="flex:1"><button class="btn btn--primary" id="bSend">发送</button></div>' +
        '<div id="boardList" style="margin-top:14px;max-height:300px;overflow:auto"></div>');
      panel.id = 'boardModalPanel';
      panel.querySelector('#bSend').addEventListener('click', sendBoardComment);
      panel.querySelector('#bInput').addEventListener('keydown', function (e) { if (e.key === 'Enter') sendBoardComment(); });
    }
    var replyBox = panel.querySelector('#boardReply');
    if (sr.replyTo) {
      replyBox.innerHTML = '<div class="row" style="align-items:center;justify-content:space-between;padding:6px 10px;background:#DCE8CF;border-radius:8px;margin-bottom:8px">' +
        '<span style="font-size:11.5px;color:#4C7A3E">回复 @' + h(sr.replyTo.nickname) + '</span>' +
        '<span style="font-size:11.5px;cursor:pointer" id="bCancelReply">取消</span></div>';
      replyBox.querySelector('#bCancelReply').addEventListener('click', function () { sr.replyTo = null; renderBoard(); });
    } else {
      replyBox.innerHTML = '';
    }
    panel.querySelector('#boardList').innerHTML = sr.comments.length ? sr.comments.map(function (m, i) {
      return '<div style="display:flex;gap:8px;padding:8px 0;padding-left:' + ((m.depth || 0) * 16) + 'px">' +
        '<div class="msg__avatar">' + h((m.nickname || '匿').slice(0, 1)) + '</div>' +
        '<div style="flex:1;min-width:0"><div class="between"><b style="font-size:12.5px">' + h(m.nickname || '匿名') + '</b><span class="msg__meta">' + fmtTime(m.created_at) + '</span></div>' +
        '<div style="font-size:13px;line-height:1.5;margin-top:3px">' + (m.reply_to_name ? '<span style="color:#4C7A3E">回复 @' + h(m.reply_to_name) + '：</span>' : '') + h(m.content) + '</div>' +
        '<div style="font-size:10.5px;color:#4C7A3E;margin-top:4px;cursor:pointer" data-reply="' + i + '">回复</div></div></div>';
    }).join('') : '<div class="empty-hint">还没有留言，来说点什么吧</div>';
    panel.querySelectorAll('[data-reply]').forEach(function (n) {
      n.addEventListener('click', function () {
        var m = sr.comments[Number(n.dataset.reply)];
        if (m) { sr.replyTo = { id: m.id, nickname: m.nickname || '匿名' }; renderBoard(); }
      });
    });
  }
  function sendBoardComment() {
    var panel = document.getElementById('boardModalPanel');
    var input = panel.querySelector('#bInput');
    var v = input.value.trim();
    if (!v) { toast('请输入内容'); return; }
    var payload = { roomId: sr.room.id, content: v, nickname: auth.getNickname() || '匿名', platform: 'web' };
    if (sr.replyTo) payload.parentId = sr.replyTo.id;
    api.call('comment.add', payload).then(function () {
      input.value = '';
      sr.replyTo = null;
      toast('已发送');
      loadBoardComments();
    }).catch(function (err) { toast(err.message || '发送失败'); });
  }

  function askKick(userId) {
    var m = sr.members.find(function (x) { return x.user_id === userId; });
    if (!m) return;
    var panel = openModal('<div class="modal__title" style="text-align:center">移出成员</div>' +
      '<div class="muted3" style="text-align:center;margin-top:8px">确定将「' + h(memberName(m)) + '」移出自习室吗？</div>' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--danger" id="kickOk">移出</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    panel.querySelector('#kickOk').addEventListener('click', function () {
      api.call('room.kick', { roomId: sr.room.id, targetUserId: userId }).then(function () {
        closeModal(); toast('已移出该成员'); loadStudyroom();
      }).catch(function (err) { toast(err.message || '移出失败'); });
    });
  }

  function askDelete() {
    var panel = openModal('<div class="modal__title" style="text-align:center">解散自习室？</div>' +
      '<div class="muted3" style="text-align:center;margin-top:8px">「' + h(sr.room.name) + '」及其留言将不可见，成员会被移出。</div>' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--danger" id="delOk" disabled>解散（10s）</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    var ok = panel.querySelector('#delOk');
    var left = 10;
    ok.addEventListener('click', function () { if (left <= 0) doDelete(); });
    if (sr.dissolveTimer) clearInterval(sr.dissolveTimer);
    sr.dissolveTimer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(sr.dissolveTimer);
        sr.dissolveTimer = null;
        ok.disabled = false;
        ok.textContent = '解散';
      } else {
        ok.textContent = '解散（' + left + 's）';
      }
    }, 1000);
  }
  function doDelete() {
    if (sr.dissolveTimer) { clearInterval(sr.dissolveTimer); sr.dissolveTimer = null; }
    api.call('room.delete', { roomId: sr.room.id }).then(function () { closeModal(); toast('已解散自习室'); loadStudyroom(); }).catch(function (e) { toast(e.message); });
  }
  function askLeave() {
    var panel = openModal('<div class="modal__title" style="text-align:center">退出自习室？</div>' +
      '<div class="muted3" style="text-align:center;margin-top:8px">「' + h(sr.room.name) + '」退出后可在「加入」中重新进入。</div>' +
      '<div class="modal__actions"><button class="btn" data-close>取消</button><button class="btn btn--danger" id="leaveOk">退出</button></div>');
    panel.querySelector('[data-close]').addEventListener('click', closeModal);
    panel.querySelector('#leaveOk').addEventListener('click', function () {
      api.call('room.leave', { roomId: sr.room.id }).then(function () { closeModal(); toast('已退出'); loadStudyroom(); }).catch(function (e) { toast(e.message); });
    });
  }
  function copy(text, msg) {
    var done = function () { toast(msg); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done).catch(done);
    else done();
  }

  // ================= 路由 =================
  var ROUTES = {
    onboarding: screenOnboarding,
    today: function () { screenToday(); bindTaskList(); },
    focus: screenFocus,
    complete: screenComplete,
    timeline: screenTimeline,
    data: screenData,
    ai: screenAi,
    me: screenMe,
    studyroom: screenStudyroom,
    about: screenAbout,
    agreement: screenAgreement,
    feedback: screenFeedback,
  };
  var NAV = ['today', 'studyroom', 'timeline', 'data', 'me'];
  var NAV_LABEL = { today: '今日', studyroom: '自习室', timeline: '时间轴', data: '数据', me: '我的' };

  function current() {
    var hash = (location.hash || '').replace(/^#\/?/, '');
    return hash.split('?')[0] || 'today';
  }
  function go(route, param) { location.hash = '#/' + route; }

  function renderShellNav() {
    var cur = current();
    document.querySelectorAll('.sidenav__item, .tabbar__item').forEach(function (n) {
      n.classList.toggle('is-on', n.dataset.route === cur);
    });
  }
  function refreshUserChip() {
    var b = document.getElementById('userChip');
    if (!b) return;
    if (isLogged()) { b.textContent = '已登录 · 账号管理'; b.classList.add('is-in'); }
    else { b.textContent = '登录 / 注册'; b.classList.remove('is-in'); }
  }
  // 主题选中态：同时覆盖侧栏圆点(#themeDots)与「我的」页主题按钮(#themeRow)，
  // 这样任一处切换，两处高亮都保持一致。
  function paintThemeUI() {
    var cur = D.getTheme();
    document.querySelectorAll('[data-th]').forEach(function (n) {
      n.classList.toggle('is-on', n.dataset.th === cur);
    });
  }

  function renderRoute() {
    var name = current();
    var fn = ROUTES[name] || ROUTES.today;
    renderShellNav();
    refreshUserChip();
    paintThemeUI();
    fn();
  }

  function route() {
    D.applyTheme();
    // 首次进入且未看过引导
    if (!QFStore.get('onboarded', false) && current() !== 'onboarding') {
      location.hash = '#/onboarding'; return;
    }
    renderRoute();
    // 拉取云端数据（跨端同步）后重渲染
    if (D.cloudPull) {
      D.cloudPull().then(function (pulled) { if (pulled) renderRoute(); });
    }
  }

  // shell 导航绑定
  document.querySelectorAll('[data-route]').forEach(function (n) {
    n.addEventListener('click', function () { go(n.dataset.route === 'studyroom' && !isLogged() ? 'studyroom' : n.dataset.route); });
  });
  var themeDots = document.getElementById('themeDots');
  if (themeDots) themeDots.addEventListener('click', function (e) {
    var n = e.target.closest('[data-th]'); if (!n) return;
    D.setTheme(n.dataset.th); paintThemeUI();
  });
  var userChip = document.getElementById('userChip');
  if (userChip) userChip.addEventListener('click', function () { location.href = 'login.html'; });

  // 切走再回来时强制拉一次云端：期间别的端（小程序 / 鸿蒙）可能刚改过资料或待办，
  // 光靠「切换路由时拉取」是不够的（停在「我的」页不动就永远看不到）。
  // 正在输入或开着弹窗时跳过，免得把用户填到一半的内容刷掉。
  var lastReturnPull = 0;
  function pullOnReturn() {
    if (!D.cloudPull) return;
    if ($modal && $modal.innerHTML.trim() !== '') return;
    var ae = document.activeElement;
    if (ae && (ae.tagName === 'INPUT' || ae.tagName === 'TEXTAREA')) return;
    var now = Date.now();
    if (now - lastReturnPull < 3000) return;
    lastReturnPull = now;
    D.cloudPull(true).then(function (pulled) { if (pulled) renderRoute(); });
  }
  window.addEventListener('focus', pullOnReturn);
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') pullOnReturn();
  });

  window.addEventListener('hashchange', route);
  route();
})();
