// 注册（邮箱验证码 + 密码 + 昵称，对齐鸿蒙端 Register.ets）
// - 发送：auth.email.sendCode（云函数生成并存验证码，并通过 SMTP 发到邮箱）
// - 注册：auth.email.register（校验验证码后创建账号，成功即登录）
// 已登录时直接回首页。
(function () {
  'use strict';

  var api = window.QingfanApi;
  var auth = window.QingfanAuth;

  if (auth.isLoggedIn()) { location.href = 'app.html'; return; }

  var el = {
    back: document.getElementById('back'),
    email: document.getElementById('email'),
    code: document.getElementById('code'),
    nickname: document.getElementById('nickname'),
    password: document.getElementById('password'),
    confirm: document.getElementById('confirm'),
    sendCode: document.getElementById('sendCode'),
    doRegister: document.getElementById('doRegister'),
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
    api.toast('注册成功');
    setTimeout(function () { location.href = 'app.html'; }, 400);
  }

  var timer = null;
  function startCountdown() {
    var left = 60;
    el.sendCode.disabled = true;
    el.sendCode.textContent = left + 's';
    timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        timer = null;
        el.sendCode.disabled = false;
        el.sendCode.textContent = '获取验证码';
      } else {
        el.sendCode.textContent = left + 's';
      }
    }, 1000);
  }

  function sendCode() {
    if (el.sendCode.disabled) return;
    if (!isEmail(el.email.value)) { api.toast('请输入正确的邮箱地址'); el.email.focus(); return; }
    el.sendCode.disabled = true;
    el.sendCode.textContent = '发送中…';
    api.call('auth.email.sendCode', { email: el.email.value.trim() })
      .then(function (data) {
        startCountdown();
        if (data && data.dev && data.code) {
          el.code.value = data.code;
          api.toast('验证码已发送（开发模式已自动填入）');
        } else {
          api.toast('验证码已发送到邮箱，请查收');
        }
      })
      .catch(function (err) {
        el.sendCode.disabled = false;
        el.sendCode.textContent = '获取验证码';
        api.toast(err.message || '发送失败');
      });
  }

  function doRegister() {
    if (!checkAgree()) return;
    if (!isEmail(el.email.value)) { api.toast('请输入正确的邮箱地址'); el.email.focus(); return; }
    var code = (el.code.value || '').trim();
    if (!/^\d{6}$/.test(code)) { api.toast('请输入 6 位验证码'); el.code.focus(); return; }
    var nick = (el.nickname.value || '').trim();
    if (!nick) { api.toast('请输入昵称'); el.nickname.focus(); return; }
    var pwd = String(el.password.value || '');
    if (pwd.length < 6) { api.toast('密码至少 6 位'); el.password.focus(); return; }
    if (pwd !== String(el.confirm.value || '')) { api.toast('两次输入的密码不一致'); el.confirm.focus(); return; }

    el.doRegister.disabled = true;
    el.doRegister.textContent = '注册中…';
    api.call('auth.email.register', {
      email: el.email.value.trim(),
      code: code,
      nickname: nick,
      username: nick,
      password: pwd
    })
      .then(function (data) {
        afterAuth(data);
      })
      .catch(function (err) {
        el.doRegister.disabled = false;
        el.doRegister.textContent = '注册';
        api.toast(err.message || '注册失败');
      });
  }

  el.back.addEventListener('click', function () { location.href = 'login.html'; });
  el.sendCode.addEventListener('click', sendCode);
  el.doRegister.addEventListener('click', doRegister);
  document.querySelectorAll('[data-doc]').forEach(function (n) {
    n.addEventListener('click', function (e) { e.preventDefault(); openDoc(n.dataset.doc); });
  });
  el.docClose.addEventListener('click', closeDoc);
  el.docMask.addEventListener('click', function (e) { if (e.target === el.docMask) closeDoc(); });
  [el.email, el.code, el.nickname, el.password, el.confirm].forEach(function (n) {
    n.addEventListener('keydown', function (e) { if (e.key === 'Enter') doRegister(); });
  });
})();
