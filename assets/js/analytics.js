/**
 * analytics.js —— 轻量埋点（页面访问 + 点击）
 *
 * 规则：
 *  · 管理员登录状态下的所有操作「完全不计入统计」（自己看站不算日活）
 *  · 为了尽量少消耗 Cloudflare KV 操作数：
 *      - 访客的访问 / 点击只在本地按「北京日期」聚合（localStorage: ss_stats_q），不立即发请求
 *      - 同一浏览器最多每 12 小时向 /api/track 上报一次聚合数据（≈ 每人每天最多 2 次）
 *        一次请求 = 1 次 KV 读 + 1 次 KV 写（旧版是每 8 秒 / 每次离开页面都可能各写一次）
 *      - 上报带事件所属日期，所以延迟上报也会记到正确的日期上
 *  · 后端未配置也不会报错（返回 noop）
 *  · 本机另存一份到 localStorage（ss_stats_local），管理员在「统计」页可看自己的浏览记录
 */
(function () {
  'use strict';
  var PAGE = (document.body && document.body.dataset && document.body.dataset.page) || 'unknown';
  var LOCAL_KEY = 'ss_stats_local';
  var ADMIN_KEY = 'ss_admin_session';
  var QUEUE_KEY = 'ss_stats_q';       // 待上报的按日聚合
  var SENT_KEY = 'ss_stats_sent';     // 上次上报的时间戳
  var MIN_GAP = 12 * 3600 * 1000;     // 同一浏览器两次上报的最小间隔：12 小时

  // 管理员登录 → 整个会话都不统计
  function isAdminSession() {
    try { return sessionStorage.getItem(ADMIN_KEY) === '1'; } catch (e) { return false; }
  }

  function pad2(n) { return n < 10 ? '0' + n : '' + n; }

  // 北京时间的日期（按北京时区切日）
  function bjDay() {
    var d = new Date(Date.now() + 8 * 3600 * 1000);
    return d.getUTCFullYear() + '-' + pad2(d.getUTCMonth() + 1) + '-' + pad2(d.getUTCDate());
  }

  function localBump(cat, id, isPv) {
    try {
      var raw = localStorage.getItem(LOCAL_KEY);
      var s = raw ? JSON.parse(raw) : { days: {}, items: {}, page: {} };
      if (!s.days) s.days = {};
      if (!s.items) s.items = {};
      if (!s.page) s.page = {};
      var d = bjDay();
      if (!s.days[d]) s.days[d] = { pv: 0, clk: 0 };
      if (isPv) s.days[d].pv++; else s.days[d].clk++;
      if (cat === 'page') s.page[id] = (s.page[id] || 0) + 1;
      else s.items[cat + ':' + id] = (s.items[cat + ':' + id] || 0) + 1;
      localStorage.setItem(LOCAL_KEY, JSON.stringify(s));
    } catch (e) {}
  }

  function readQueue() {
    try {
      var raw = localStorage.getItem(QUEUE_KEY);
      var q = raw ? JSON.parse(raw) : {};
      return (q && typeof q === 'object') ? q : {};
    } catch (e) { return {}; }
  }
  function writeQueue(q) {
    try {
      if (Object.keys(q).length) localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
      else localStorage.removeItem(QUEUE_KEY);
    } catch (e) {}
  }

  function push(ev) {
    if (isAdminSession()) return;          // 管理员操作不计入
    try {
      var q = readQueue();
      var day = bjDay();
      var d = q[day] || (q[day] = { pv: 0, clk: 0, page: {}, items: {} });
      if (!d.page) d.page = {};
      if (!d.items) d.items = {};
      if (ev.t === 'pv') {
        d.pv = (d.pv || 0) + 1;
        d.page[ev.id] = (d.page[ev.id] || 0) + 1;
      } else {
        d.clk = (d.clk || 0) + 1;
        var k2 = ev.k + ':' + ev.id;
        d.items[k2] = (d.items[k2] || 0) + 1;
      }
      // 本地只留最近 14 天，避免数据无限堆积
      var keys = Object.keys(q).sort();
      while (keys.length > 14) { delete q[keys.shift()]; }
      writeQueue(q);
    } catch (e) {}
    localBump(ev.k, ev.id, ev.t === 'pv');
  }

  function lastSent() {
    try { return parseInt(localStorage.getItem(SENT_KEY) || '0', 10) || 0; } catch (e) { return 0; }
  }

  // 把本地聚合发到后端：一次请求 = 1 读 + 1 写；没有到期就不发
  function flush(useBeacon) {
    if (isAdminSession()) { try { localStorage.removeItem(QUEUE_KEY); } catch (e) {} return; }
    var now = Date.now();
    var last = lastSent();
    if (last && now - last < MIN_GAP) return;   // 第一次访问（没有记录）视为到期
    var q = readQueue();
    var days = Object.keys(q);
    if (!days.length) return;
    var body = JSON.stringify({ v: 2, days: q });
    try {
      if (useBeacon && navigator.sendBeacon) {
        var ok = navigator.sendBeacon('/api/track', new Blob([body], { type: 'application/json' }));
        if (!ok) return;   // 发送失败就留着下次
      } else {
        fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: body, keepalive: true }).catch(function () {});
      }
    } catch (e) { return; }
    try { localStorage.setItem(SENT_KEY, String(now)); } catch (e) {}
    writeQueue({});
  }

  // ===== 页面访问 =====
  push({ t: 'pv', k: 'page', id: PAGE });

  // ===== 点击采集 =====
  function classify(el) {
    var a = el && el.closest ? el.closest('a[href]') : null;
    if (a) {
      var href = a.getAttribute('href') || '';
      var m;
      if ((m = href.match(/character\.html\?id=([^&#]+)/))) return { k: 'character', id: decodeURIComponent(m[1]) };
      if ((m = href.match(/pattern\.html\?id=([^&#]+)/))) return { k: 'pattern', id: decodeURIComponent(m[1]) };
      if ((m = href.match(/team\.html\?id=([^&#]+)/))) return { k: 'team', id: decodeURIComponent(m[1]) };
      if ((m = href.match(/teams\.html(\?(.*))?/))) return { k: 'nav', id: 'teams' };
      if (/characters\.html/.test(href)) return { k: 'nav', id: 'characters' };
      if (/patterns\.html/.test(href)) return { k: 'nav', id: 'patterns' };
      if (/(^|\/)index\.html|^\.\/$/.test(href)) return { k: 'nav', id: 'home' };
      if (/updates\.html/.test(href)) return { k: 'nav', id: 'updates' };
      return null;
    }
    var sec = el && el.closest ? el.closest('[data-analytics]') : null;
    if (sec) return { k: 'section', id: sec.getAttribute('data-analytics') };
    return null;
  }

  document.addEventListener('click', function (ev) {
    var hit = classify(ev.target);
    if (hit) push({ t: 'clk', k: hit.k, id: hit.id, p: PAGE });
  }, true);

  // ===== 上报时机：加载后检查一次（到期才发）+ 离开页面时检查（到期才发）=====
  try { setTimeout(function () { flush(false); }, 0); } catch (e) {}
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flush(true);
  });
  window.addEventListener('pagehide', function () { flush(true); });
})();
