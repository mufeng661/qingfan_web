// 登录（邮箱 + 密码，对齐鸿蒙端 Login.ets）
// - 登录：auth.email.login（云端校验密码）
// - 注册：跳转 register.html（验证码 + 密码 + 昵称）
// 成功后保存 token 与用户信息，跳回首页（app.html）。
(function () {
  'use strict';

  var api = window.QingfanApi;
  var auth = window.QingfanAuth;

  var el = {
    back: document.getElementById('back'),
    loggedPanel: document.getElementById('loggedPanel'),
    loggedName: document.getElementById('loggedName'),
    logoutBtn: document.getElementById('logoutBtn'),
    authPanel: document.getElementById('authPanel'),
    email: document.getElementById('email'),
    password: document.getElementById('password'),
    doLogin: document.getElementById('doLogin'),
    agree: document.getElementById('agree'),
    docMask: document.getElementById('docMask'),
    docTitle: document.getElementById('docTitle'),
    docBody: document.getElementById('docBody'),
    docClose: document.getElementById('docClose'),
  };

  var DOCS = {
    user: {
      title: '用户协议',
      text: '欢迎使用青番（AI 番茄钟）。\n1. 本应用帮助你规划待办、进行番茄专注、记录成长数据。\n2. 请勿利用本应用从事任何违法违规活动。\n3. AI 生成内容仅供参考，请自行判断并承担使用后果。\n4. 我们会持续优化服务，保留对功能与条款进行调整的权利。'
    },
    privacy: {
      title: '隐私政策',
      text: '我们非常重视你的隐私。\n1. 账号数据（待办、专注记录、统计、资料）在你登录后按账号加密存储在云端，用于三端同步。\n2. 未登录时数据仅保存在本机，不会上传。\n3. 我们不会将你的个人数据出售或提供给第三方，除法律法规要求外不对外披露。\n4. 你可以随时退出登录或联系客服删除账号数据。'
    }
  };

  function isEmail(v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(v || '').trim()); }

  function renderLogged() {
    var logged = auth.isLoggedIn();
    el.loggedPanel.hidden = !logged;
    el.authPanel.hidden = logged;
    if (logged) {
      var u = auth.getUser();
      el.loggedName.textContent = (u && (u.nickname || u.username)) || u.phone || '已登录';
    }
  }

  function openDoc(type) {
    var doc = DOCS[type];
    if (!doc) return;
    el.docTitle.textContent = doc.title;
    el.docBody.textContent = doc.text;
    el.docMask.hidden = false;
  }
  function closeDoc() { el.docMask.hidden = true; }

  function checkAgree() {
    if (el.agree.checked) return true;
    api.toast('请先阅读并勾选同意《用户协议》与《隐私政策》');
    return false;
  }

  function afterAuth(data) {
    auth.setSession(data.token, data.user);
    api.toast('登录成功');
    setTimeout(function () { location.href = 'app.html'; }, 400);
  }

  function doLogin() {
    if (!checkAgree()) return;
    if (!isEmail(el.email.value)) { api.toast('请输入正确的邮箱地址'); el.email.focus(); return; }
    var pwd = String(el.password.value || '');
    if (pwd.length < 6) { api.toast('请输入密码（至少 6 位）'); el.password.focus(); return; }
    el.doLogin.disabled = true;
    el.doLogin.textContent = '登录中…';
    api.call('auth.email.login', {
      email: el.email.value.trim(),
      password: pwd
    })
      .then(afterAuth)
      .catch(function (err) {
        el.doLogin.disabled = false;
        el.doLogin.textContent = '登录';
        api.toast(err.message || '登录失败');
      });
  }

  function doLogout() {
    if (!window.confirm('退出登录？')) return;
    auth.clearSession();
    renderLogged();
    api.toast('已退出登录');
  }

  el.back.addEventListener('click', function () { location.href = 'app.html'; });
  el.doLogin.addEventListener('click', doLogin);
  el.logoutBtn.addEventListener('click', doLogout);
  document.querySelectorAll('[data-doc]').forEach(function (n) {
    n.addEventListener('click', function (e) { e.preventDefault(); openDoc(n.dataset.doc); });
  });
  el.docClose.addEventListener('click', closeDoc);
  el.docMask.addEventListener('click', function (e) { if (e.target === el.docMask) closeDoc(); });
  [el.email, el.password].forEach(function (n) {
    n.addEventListener('keydown', function (e) { if (e.key === 'Enter') doLogin(); });
  });

  renderLogged();
})();
