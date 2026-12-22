/* 健康小助手 —— 纯前端网页
 * 数据：先存在本机浏览器（localStorage），可选同步到你自己的私有 GitHub 仓库（多设备 / 长期保存）
 * AI：DeepSeek Chat Completions 接口（支持图片）
 */
(() => {
  'use strict';

  // =====================================================================
  // 存储
  // =====================================================================
  const KEYS = {
    settings: 'hz_settings', secrets: 'hz_secrets', days: 'hz_days', msgs: 'hz_msgs',
    body: 'hz_body', deleted: 'hz_deleted', meta: 'hz_meta', convs: 'hz_convs', notes: 'hz_notes',
  };
  // 会同步到云端的个人资料
  const DEFAULT_SETTINGS = {
    model: 'deepseek-flash',
    baseUrl: 'https://api.deepseek.com',
    nickname: '',
    sex: '女',
    age: 50,
    height: 158,
    weight: 55,
    notes: '',
    proteinPerKg: 1.2,
    stepGoal: 6000,
    exerciseGoal: 30,
    strengthGoal: 3,
  };
  // 只留在本机、永远不上传的
  const DEFAULT_SECRETS = { apiKey: '', ghToken: '', ghRepo: '' };
  const MAX_MSGS = 3000;
  const WEB_VERSION = '1.3.15';   // 网页版本号（由 tools/bump-version.mjs 维护）
  const KEEP_MONTHS = 3;         // 普通话题：最后一次对话后保留 3 个月

  const load = (k, d) => {
    try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch { return d; }
  };
  const save = (k, v) => {
    try {
      localStorage.setItem(k, JSON.stringify(v));
    } catch (e) {
      // 手机存储满了：先去掉旧聊天里的图片腾地方，再存一次（健康记录比图片重要）
      try {
        const ms = JSON.parse(localStorage.getItem(KEYS.msgs) || '[]');
        ms.forEach((m, i) => { if (i < ms.length - 20) { delete m.images; delete m.image; } });
        if (k === KEYS.msgs) v.forEach((m, i) => { if (i < v.length - 20) { delete m.images; delete m.image; } });
        localStorage.setItem(KEYS.msgs, JSON.stringify(k === KEYS.msgs ? v : ms));
        if (k !== KEYS.msgs) localStorage.setItem(k, JSON.stringify(v));
      } catch {
        if (!save.warned) { save.warned = true; setTimeout(() => window.uiAlert?.('手机里给大肥鱼的存储空间满了，有些记录可能没存上。开着云同步的话云端还有一份，请告诉家人处理。'), 0); }
      }
    }
  };

  // 旧版本把 apiKey 放在 settings 里，这里迁移一下
  const rawSettings = load(KEYS.settings, {});
  let secrets = { ...DEFAULT_SECRETS, ...load(KEYS.secrets, {}) };
  if (rawSettings.apiKey && !secrets.apiKey) secrets.apiKey = rawSettings.apiKey;
  delete rawSettings.apiKey;

  let settings = { ...DEFAULT_SETTINGS, ...rawSettings };
  let days = load(KEYS.days, {});       // { 'YYYY-MM-DD': { foods:[], exercises:[], steps } }
  let msgs = load(KEYS.msgs, []);       // [{ id, ts, role, text, images?, time, date, logged?, error? }]
  let body = load(KEYS.body, []);       // [{ id, date, time, weight, bodyFat, muscle, ... }]
  let deleted = load(KEYS.deleted, {}); // { id: 删除时间 } 用于多设备同步时不“复活”已删记录
  let convs = load(KEYS.convs, []);     // 对话（话题）：[{ id, ch, title, ts, updated }]
  // 大肥鱼长期记住的事：用户交代的要求、习惯、身体情况等。不随旧对话忘掉，跟健康数据一起同步
  let notes = load(KEYS.notes, []);     // [{ id, text, ts }]
  let meta = { settingsUpdatedAt: 0, ...load(KEYS.meta, {}) };
  const num0 = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  // 12-18 用户在对话里交代过的要求，先记进“记住的事”
  if (!meta.notesSeeded) {
    if (!notes.some((n) => n.text.includes('累计'))) {
      notes.push({ id: 'note-total-report', text: '每次记下饮食或运动后，在回复里报一下当天到目前累计的蛋白质和热量', ts: Date.now() });
    }
    meta.notesSeeded = true;
  }
  // 资料修正（2026-12-16）：用户 50 岁，之前默认值 70 不对
  if (!meta.ageFixed) {
    // 只改旧的错误默认值 70；真的改了才更新时间，不然新设备的默认资料会带着新时间把云端真实资料盖掉
    if (num0(settings.age) === 70) { settings.age = 50; meta.settingsUpdatedAt = Date.now(); }
    meta.ageFixed = true;
  }

  function persistAll() {
    save(KEYS.settings, settings); save(KEYS.secrets, secrets); save(KEYS.days, days);
    save(KEYS.msgs, msgs); save(KEYS.body, body); save(KEYS.deleted, deleted); save(KEYS.meta, meta);
    save(KEYS.convs, convs); save(KEYS.notes, notes);
  }

  // 本地数据有变化：保存 + 稍后同步
  function changed() {
    persistAll();
    scheduleSync(2000);
  }

  // =====================================================================
  // 工具
  // =====================================================================
  const $ = (s) => document.querySelector(s);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  const pad = (n) => String(n).padStart(2, '0');
  const dateKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const timeStr = (d = new Date()) => `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
  const shiftDate = (k, delta) => { const d = parseKey(k); d.setDate(d.getDate() + delta); return dateKey(d); };
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const num = (v) => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };
  const round = (v) => Math.round(num(v));
  const r1 = (v) => Math.round(num(v) * 10) / 10;
  const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 大字提示框：代替 alert / confirm（手机上自带的弹窗字小，还带一行网址）
  function uiDialog({ text, ok = '好的', cancel = null, input = null }) {
    return new Promise((resolve) => {
      const d = document.getElementById('uiDialog');
      const inp = document.getElementById('uiInput');
      document.getElementById('uiText').textContent = text;
      document.getElementById('uiOk').textContent = ok;
      const c = document.getElementById('uiCancel');
      c.classList.toggle('hidden', !cancel);
      if (cancel) c.textContent = cancel;
      inp.classList.toggle('hidden', input == null);
      if (input != null) inp.value = input;
      d.returnValue = '';
      d.onclose = () => {
        const yes = d.returnValue === 'ok';
        resolve(input != null ? (yes ? inp.value : null) : yes);
      };
      d.showModal();
      if (input != null) inp.focus();
    });
  }
  // “取消”不是提交按钮，这样在输入框里按回车 / 键盘上的“完成”就是“确定”
  document.getElementById('uiCancel').addEventListener('click', () => document.getElementById('uiDialog').close('cancel'));
  const uiAlert = (text) => uiDialog({ text });
  const uiConfirm = (text, ok = '确定') => uiDialog({ text, ok, cancel: '取消' });
  window.uiAlert = uiAlert;
  // 称呼：默认不用亲属称呼，用“您”或不称呼；家人在设置里填了自定义称呼才用
  const callName = () => (settings.nickname && !['妈妈', '妈', '阿姨', '奶奶'].includes(settings.nickname.trim()) ? settings.nickname.trim() : '');
  const addressRule = () => (callName()
    ? `称呼用户“${callName()}”`
    : '称呼用户时用“您”，或者直接不称呼；不要用“妈妈”“阿姨”“奶奶”这类亲属称呼');

  // 大肥鱼头像（由三视图经 tools/make-dafeiyu.py 生成）：正面=平时，侧面=思考中，背面=转身去干饭（出错）
  const whale = (mood = '') => `<img class="whale" src="img/avatar${mood ? '-' + mood : ''}.webp" alt="大肥鱼">`;
  $('#brandWhale').innerHTML = whale();
  $('#loginWhale').innerHTML = whale();
  const md = (k) => { const d = parseKey(k); return `${d.getMonth() + 1}/${d.getDate()}`; };

  const emptyDay = () => ({ foods: [], exercises: [], steps: null });
  const getDay = (key = dateKey()) => (days[key] ||= emptyDay());
  const peekDay = (key) => days[key] || emptyDay();
  const hasRecord = (key) => { const d = days[key]; return !!d && (d.foods.length || d.exercises.length || num(d.steps) > 0); };

  const currentWeight = () => {
    const b = [...body].reverse().find((x) => num(x.weight) > 0);
    return b ? num(b.weight) : num(settings.weight) || 55;
  };

  // 静态消耗（基础代谢）：优先用最近一次体测的实测值，没有才按身高体重年龄估算（Mifflin-St Jeor）
  function restingKcal() {
    const b = [...body].reverse().find((x) => num(x.bmr) >= 600 && num(x.bmr) <= 3500);
    if (b) return round(b.bmr);
    const h = num(settings.height) || 158;
    const a = num(settings.age) || 50;
    return round(10 * currentWeight() + 6.25 * h - 5 * a + (settings.sex === '男' ? 5 : -161));
  }

  function targets() {
    const w = currentWeight();
    const bmr = restingKcal();
    return {
      rest: bmr,
      protein: Math.round(w * (num(settings.proteinPerKg) || 1.2)),
      exercise: num(settings.exerciseGoal) || 30,
      steps: num(settings.stepGoal) || 6000,
      strength: num(settings.strengthGoal) || 3,
    };
  }

  function totals(day) {
    const t = { kcal: 0, protein: 0, exMin: 0, exKcal: 0, strengthMin: 0, steps: 0 };
    day.foods.forEach((f) => { t.kcal += num(f.kcal); t.protein += num(f.protein); });
    day.exercises.forEach((e) => {
      t.exMin += num(e.minutes);
      t.exKcal += num(e.kcal);
      if (e.type === '力量') t.strengthMin += num(e.minutes);
    });
    t.steps = num(day.steps);
    // 活动消耗（估算）：记下的运动 + 步数（每步约 0.0005 千卡/公斤体重）
    // 走路、跑步类运动本身也会算进手机步数，这里先把这部分步数扣掉，免得算两遍
    const walkSteps = day.exercises.reduce((s, e) => {
      if (/跑/.test(e.name)) return s + num(e.minutes) * 160;
      if (/走|步行|散步|徒步|爬楼|登山/.test(e.name)) return s + num(e.minutes) * 110;
      return s;
    }, 0);
    t.burn = t.exKcal + Math.max(0, t.steps - walkSteps) * currentWeight() * 0.0005;
    return t;
  }

  // 身体成分字段（体脂秤报告）
  const BODY_FIELDS = [
    ['weight', '体重', 'kg'], ['bodyFat', '体脂率', '%'], ['muscle', '肌肉量', 'kg'],
    ['skeletalMuscle', '骨骼肌', 'kg'], ['skeletalMuscleRate', '骨骼肌率', '%'],
    ['fatMass', '脂肪量', 'kg'], ['proteinMass', '身体蛋白质', 'kg'], ['water', '总水分', 'kg'],
    ['boneMass', '骨质', 'kg'], ['visceralFat', '内脏脂肪指数', ''], ['bmr', '基础代谢', 'kcal'], ['bmi', 'BMI', ''],
  ];
  const bodyText = (b, sep = '，') => BODY_FIELDS.filter(([k]) => num(b[k]) > 0).map(([k, n, u]) => `${n}${b[k]}${u}`).join(sep);

  // 一条运动的文字描述：深蹲 3组×10次（共30次）· 5分钟 · 2公里
  function exDesc(e) {
    const p = [];
    const sets = num(e.sets), reps = num(e.reps);
    if (sets > 1 && reps) p.push(`${sets}组×${reps}次（共${sets * reps}次）`);
    else if (reps) p.push(`${sets > 1 ? sets * reps : reps}次`);
    if (num(e.minutes)) p.push(`${r1(e.minutes)}分钟`);
    if (num(e.distance)) p.push(`${r1(e.distance)}公里`);
    return p.join(' · ');
  }
  const exCount = (e) => (num(e.sets) || 1) * num(e.reps);

  function strengthDaysIn(endKey, n) {
    let c = 0;
    for (let i = 0; i < n; i++) if (peekDay(shiftDate(endKey, -i)).exercises.some((e) => e.type === '力量')) c++;
    return c;
  }

  // =====================================================================
  // 今日进度条
  // =====================================================================
  // 一格小进度：蛋白质 / 运动 / 步数
  function meter(label, value, goal) {
    const pct = goal > 0 ? Math.min(100, (value / goal) * 100) : 0;
    return `<div class="mt ${value >= goal && goal > 0 ? 'ok' : ''}">
      <small>${label}</small><div><b>${round(value)}</b><small>/${round(goal)}</small></div>
      <div class="mt-bar"><i style="width:${pct}%"></i></div>
    </div>`;
  }

  // 额外消耗圆环：从 0 开始，随用户发的运动和步数往上涨。没有目标，300 千卡只是画满一圈的刻度
  const RING_FULL = 300;
  function burnRing(t) {
    const C = 2 * Math.PI * 50;
    const pct = Math.min(1, t.burn / RING_FULL);
    return `<div class="kr">
      <svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="50" class="kr-bg"/>${pct > 0 ? `<circle cx="60" cy="60" r="50" class="kr-fg" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - pct)}"/>` : ''}</svg>
      <div class="kr-in"><small>额外消耗</small><b>${round(t.burn)}</b><small>千卡</small></div>
    </div>`;
  }

  // 热量三格：摄入（用户自己发的饮食）/ 基础消耗（躺着不动一天也会烧掉的）/ 总消耗（基础 + 额外）
  const kcalCell = (cls, label, value, tail) =>
    `<div class="kc ${cls}"><small><i></i>${label}</small><div><b>${round(value)}</b><small>${tail}</small></div></div>`;

  function renderSummary() {
    const now = new Date();
    const t = totals(peekDay(dateKey()));
    const g = targets();
    $('#summary').innerHTML = `
      ${burnRing(t)}
      <div class="sm-right">
        <div class="sm-top"><span>${now.getMonth() + 1}月${now.getDate()}日 周${WEEK[now.getDay()]}</span><span>💪 力量 ${strengthDaysIn(dateKey(), 7)}/${g.strength}</span></div>
        <div class="kc-line">
          ${kcalCell('in', '摄入', t.kcal, '千卡')}
          ${kcalCell('rest', '基础消耗', g.rest, '/天')}
          ${kcalCell('total', '总消耗', round(g.rest) + round(t.burn), '千卡')}
        </div>
        <div class="meters">
          ${meter('蛋白质(克)', t.protein, g.protein)}
          ${meter('运动(分钟)', t.exMin, g.exercise)}
          ${meter('步数', t.steps, g.steps)}
        </div>
      </div>`;
  }

  // =====================================================================
  // 聊天区
  // =====================================================================
  const mdText = (k) => `${parseKey(k).getMonth() + 1}月${parseKey(k).getDate()}日`;
  // 当天合计：由程序按日期从记录里算，不靠 AI 做加法（AI 会把前几天的累计数也加进来）
  function daySum(key) {
    const t = totals(peekDay(key));
    return { date: key, kcal: round(t.kcal), protein: round(t.protein), goal: round(targets().protein), rest: round(targets().rest), burn: round(t.burn) };
  }
  const daySumText = (x) => `📊 ${mdText(x.date)}合计（只算这一天）\n吃了 ${x.kcal} 千卡 · 蛋白质 ${x.protein}/${x.goal} 克\n消耗 ${x.rest + x.burn}（基础 ${x.rest} + 额外 ${x.burn}）`;

  function logSummaryText(logged) {
    if (!logged) return '';
    const parts = [];
    if (logged.date) parts.push(`📅 记在 ${parseKey(logged.date).getMonth() + 1}月${parseKey(logged.date).getDate()}日`);
    (logged.foods || []).forEach((f) => parts.push(`🍽 ${f.name}${f.amount ? ' ' + f.amount : ''}：蛋白质${round(f.protein)}克，${round(f.kcal)}千卡`));
    (logged.exercises || []).forEach((e) => parts.push(`🏃 ${e.name} ${exDesc(e)}${e.type ? '（' + e.type + '）' : ''}`));
    if (logged.steps) parts.push(`👣 ${logged.date ? '当天' : '今日'}步数 ${round(logged.steps)}`);
    if (logged.body) {
      parts.push(`⚖️ ${bodyText(logged.body) || '已记录身体数据'}`);
    }
    if (logged.removed) parts.push(`🗑 删除了 ${logged.removed} 条记录`);
    (logged.remembered || []).forEach((x) => parts.push(`📌 记住了：${x}`));
    (logged.forgot || []).forEach((x) => parts.push(`📌 不用再记：${x}`));
    return parts.length ? '已记下：\n' + parts.join('\n') : '';
  }

  // 表情图（img/stickers/，统一为 B站 Yukyra 的大肥鱼风格，静态图）：key → 什么时候用。AI 回复时挑一个填到 sticker 字段
  const STICKERS = {
    hello: '站在桌上打招呼、早上好',
    wow: '哇！惊喜、好消息、被夸',
    happy: '眯眼笑、开心、目标达成',
    silly: '头顶橘子皮搞怪、逗乐',
    milk: '喝牛奶喝出白胡子、补蛋白质',
    drink: '喝椰汁、喝水、提醒补水',
    treat: '吃小蛋糕、甜点（提醒少吃）',
    yummy: '大口吃、好吃',
    apple: '抱着苹果啃、吃水果',
    orange: '吃橘子、补维生素',
    melon: '吃哈密瓜、加餐水果',
    corn: '躲在玉米后面、粗粮杂粮',
    rice: '抱着饭团、干饭、记下一顿饭',
    full: '吃饱了、满足',
    hungry: '端着空盘子、饿了、求投喂',
    sleepy: '盖被子睡觉、晚安、早点休息',
    cuddle: '抱着猫、安慰、陪着您',
    chill: '躺在猫身上摸鱼、休息放松',
    fan: '吹风扇、天热、注意防暑',
    move: '活动手脚、运动、做练习',
    deadpan: '呆住、嗯？没听懂',
    think: '盯着看、认真想一想',
    tidy: '给猫梳毛、做家务、勤快',
  };
  const stickerList = () => Object.entries(STICKERS).map(([k, v]) => `${k}=${v}`).join('；');
  const stickerImg = (k) => (STICKERS[k] ? `<img class="sticker" src="img/stickers/${k}.webp" alt="" loading="lazy">` : '');

  let channel = 'health'; // 'daily' 日常问题 / 'health' 健康问题
  let hopId = null;        // 刚收到的回复，头像跳一下
  const chOf = (m) => m.ch || 'health';

  // ---------------- 对话（话题） ----------------
  // 以前没有分对话的旧消息，按频道各归成一条“以前的对话”
  const HEALTH_CONV = 'health-main';
  function migrateConvs() {
    let changedAny = false;
    msgs.forEach((m) => { if (!m.conv && chOf(m) === 'health') { m.conv = HEALTH_CONV; changedAny = true; } });
    ['daily'].forEach((ch) => {
      const old = msgs.filter((m) => !m.conv && chOf(m) === ch);
      if (!old.length) return;
      const id = 'legacy-' + ch;
      if (!convs.some((c) => c.id === id)) {
        convs.push({ id, ch, title: '以前的对话', ts: old[0].ts || Date.now(), updated: old[old.length - 1].ts || Date.now() });
      }
      old.forEach((m) => { m.conv = id; });
      changedAny = true;
    });
    return changedAny;
  }
  meta.activeConv = meta.activeConv || {};
  const curConvId = () => {
    if (channel === 'health') return HEALTH_CONV;
    const id = meta.activeConv[channel];
    return id && convs.some((c) => c.id === id && !deleted[c.id]) ? id : null;
  };
  const convMsgs = (id) => msgs.filter((m) => m.conv === id);
  function touchConv(id) { const c = convs.find((x) => x.id === id); if (c) c.updated = Date.now(); }
  function ensureConv(firstText, imgCount) {
    if (channel === 'health') return HEALTH_CONV;
    let id = curConvId();
    if (id) return id;
    id = 'c' + uid();
    const t = (firstText || '').replace(/\s+/g, ' ').trim();
    convs.push({ id, ch: channel, title: t ? t.slice(0, 18) : (imgCount ? '[图片]' : '新对话'), ts: Date.now(), updated: Date.now() });
    meta.activeConv[channel] = id;
    return id;
  }
  // 普通话题超过 3 个月没有新对话就自动删除；期间只要聊过一次，就从那次重新算 3 个月
  function purgeOldConvs() {
    const cut = new Date();
    cut.setMonth(cut.getMonth() - KEEP_MONTHS);
    const old = convs.filter((c) => c.ch === 'daily' && (c.updated || c.ts || 0) < cut.getTime());
    if (!old.length) return false;
    const ids = new Set(old.map((c) => c.id));
    msgs.forEach((m) => { if (ids.has(m.conv)) tombstone(m.id); });
    ids.forEach((id) => tombstone(id));
    msgs = msgs.filter((m) => !ids.has(m.conv));
    convs = convs.filter((c) => !ids.has(c.id));
    if (ids.has(meta.activeConv.daily)) meta.activeConv.daily = null;
    return true;
  }

  function newConversation() {
    channel = 'daily';
    meta.activeConv.daily = null;   // 第一条消息发出时才真正创建
    pending = []; renderPreview();
    persistAll();
    closeDrawer();
    switchView('daily');
  }
  function openConversation(id) {
    meta.activeConv.daily = id;
    persistAll();
    closeDrawer();
    switchView('daily');
  }
  async function deleteConversation(id) {
    const c = convs.find((x) => x.id === id);
    if (!c || !(await uiConfirm(`删除这条对话“${c.title}”？\n（健康记录不会删除）`, '删除'))) return;
    convMsgs(id).forEach((m) => tombstone(m.id));
    tombstone(id);
    msgs = msgs.filter((m) => m.conv !== id);
    convs = convs.filter((x) => x.id !== id);
    if (meta.activeConv[c.ch] === id) meta.activeConv[c.ch] = null;
    changed();
    renderDrawer();
    if (view === 'daily') switchView('daily');
  }
  function renderDrawer() {
    const list = convs.filter((c) => c.ch === 'daily' && !deleted[c.id]).sort((a, b) => (b.updated || 0) - (a.updated || 0));
    const cur = view === 'daily' ? meta.activeConv.daily : null;
    document.querySelectorAll('.nav-item').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
    const today = parseKey(dateKey()).getTime();
    const DAY = 86400000;
    const groupOf = (t) => (t >= today ? '今天' : t >= today - DAY ? '昨天' : t >= today - 6 * DAY ? '最近 7 天' : '更早');
    let last = '';
    $('#convList').innerHTML = list.length ? list.map((c) => {
      const g = groupOf(c.updated || c.ts || 0);
      const head = g !== last ? `<div class="conv-group">${g}</div>` : '';
      last = g;
      const d = new Date(c.updated || c.ts || 0);
      return `${head}<div class="conv ${c.id === cur ? 'active' : ''}" data-conv="${c.id}">
        <div class="conv-main"><div class="conv-title">${esc(c.title)}</div>
        <div class="conv-time">${d.getMonth() + 1}月${d.getDate()}日 ${timeStr(d)}</div></div>
        <button class="conv-del" data-del-conv="${c.id}" aria-label="删除">✕</button></div>`;
    }).join('') : '<div class="empty" style="padding:8px 6px">其他问题都可以在这里开新对话问大肥鱼。</div>';
  }
  function openDrawer() { renderDrawer(); $('#drawer').classList.add('open'); $('#drawerMask').classList.remove('hidden'); }
  function closeDrawer() { $('#drawer').classList.remove('open'); $('#drawerMask').classList.add('hidden'); }

  function msgHTML(m, showDate) {
    const role = m.role === 'user' ? 'user' : 'bot';
    const imgs = (m.images || (m.image ? [m.image] : [])).map((src) => `<img class="thumb" src="${src}" alt="图片">`).join('');
    const lostImg = !imgs && m.imgCount ? `<div class="item-sub">[${m.imgCount}张图片]</div>` : '';
    const logged = logSummaryText(m.logged);
    return `${showDate ? `<div class="date-sep">${esc(showDate)}</div>` : ''}
    <div class="row ${role}${m.id === hopId ? ' hop' : ''}">
      ${role === 'bot' ? `<div class="avatar">${whale(m.error ? 'sorry' : '')}</div>` : ''}
      <div class="msg ${role}${m.error ? ' error' : ''}">
        ${role === 'bot' ? '<div class="who">大肥鱼</div>' : ''}
        ${imgs}${lostImg}
        ${m.text ? `<div class="bubble">${esc(m.text)}</div>` : ''}
        ${role === 'bot' && m.sticker ? stickerImg(m.sticker) : ''}
        ${logged ? `<div class="logged">${esc(logged)}</div>` : ''}
        ${m.sum ? `<div class="logged">${esc(daySumText(m.sum))}</div>` : ''}
        ${m.error && m.retryText != null ? `<button class="retry-btn" data-retry="${esc(m.id)}">🔄 重新发送${m.retryImgCount && !retryImgs.has(m.id) ? '（图片要重新选）' : ''}</button>` : ''}
        <div class="msg-meta"><span>${esc(m.time || '')}</span></div>
      </div>
    </div>`;
  }

  function renderMessages(opts = {}) {
    const box = $('#messages');
    const v = $('#chatView');
    // 用户正在往上翻看时，同步刷新不要把页面拽回最底部
    const nearBottom = v.scrollHeight - v.scrollTop - v.clientHeight < 80;
    const keepTop = v.scrollTop;
    const n = callName();
    const welcome = msgHTML({
      id: 'welcome', role: 'bot', time: '', images: ['img/dafeiyu.webp'],
      text: channel === 'daily'
        ? `${n ? n + '，' : ''}您好！这里可以问大肥鱼任何问题。\n\n做菜、天气、手机怎么用、出门办事、新闻里看不懂的……什么都可以问大肥鱼。\n拍张照片问也行，大肥鱼帮您看。`
        : `${n ? n + '，' : ''}您好！大肥鱼来陪您保持好身体啦。\n\n📷 拍一下饭菜，或者发体脂秤、微信运动的截图\n✍️ 打字或者说话：“中午吃了一碗面、两个鸡蛋”“深蹲3组每组10个”\n💬 吃饭、运动上有什么想问的，也问大肥鱼\n\n大肥鱼帮您算蛋白质够不够、运动够不够，一起把肌肉保住、练起来！`,
    });
    let lastDate = '';
    const today = dateKey();
    const cid = curConvId();
    box.innerHTML = welcome + (cid ? convMsgs(cid) : []).map((m) => {
      const d = m.date || '';
      const sep = d && d !== lastDate ? (d === today ? '今天' : d === shiftDate(today, -1) ? '昨天' : `${parseKey(d).getMonth() + 1}月${parseKey(d).getDate()}日`) : '';
      lastDate = d || lastDate;
      return msgHTML(m, sep);
    }).join('');
    if (opts.keepScroll && !nearBottom) v.scrollTop = keepTop;
    else scrollBottom();
  }

  function scrollBottom() {
    const v = $('#chatView');
    requestAnimationFrame(() => { v.scrollTop = v.scrollHeight; });
  }

  function pushMsg(m) {
    msgs.push({ ts: Date.now(), date: dateKey(), ...m });
    if (msgs.length > MAX_MSGS) msgs = msgs.slice(-MAX_MSGS);
  }

  // =====================================================================
  // 图片
  // =====================================================================
  const readFile = (file) => new Promise((res, rej) => {
    const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(file);
  });
  const loadImg = (src) => new Promise((res, rej) => {
    const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src;
  });
  async function resize(src, maxSide, quality) {
    const img = await loadImg(src);
    const scale = Math.min(1, maxSide / Math.max(img.width, img.height));
    const c = document.createElement('canvas');
    c.width = Math.round(img.width * scale);
    c.height = Math.round(img.height * scale);
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL('image/jpeg', quality);
  }

  let pending = []; // [{ full, thumb }]
  async function addFiles(files) {
    for (const f of files) {
      if (!f.type.startsWith('image/') || pending.length >= 4) continue;
      try {
        const raw = await readFile(f);
        pending.push({ full: await resize(raw, 1280, 0.8), thumb: await resize(raw, 600, 0.75) });
      } catch (e) { console.error(e); }
    }
    renderPreview();
  }
  function renderPreview() {
    const p = $('#preview');
    p.classList.toggle('hidden', !pending.length);
    p.innerHTML = pending.map((x, i) =>
      `<div class="preview-item"><img src="${x.thumb}" alt=""><button data-rm="${i}" aria-label="去掉">✕</button></div>`).join('');
  }

  // =====================================================================
  // 给 DeepSeek 的提示词
  // =====================================================================
  function dayBrief(key) {
    const t = totals(peekDay(key));
    return `蛋白质${round(t.protein)}克，摄入热量${round(t.kcal)}千卡，额外消耗（运动+走路）约${round(t.burn)}千卡，总消耗（基础+额外）约${round(targets().rest) + round(t.burn)}千卡，运动${round(t.exMin)}分钟（力量${round(t.strengthMin)}分钟），步数${t.steps ? round(t.steps) : '未记录'}`;
  }

  function longTermBrief() {
    // 近30天的概况，帮助 AI 看长期趋势
    const g = targets();
    const keys = [];
    for (let i = 1; i <= 30; i++) { const k = shiftDate(dateKey(), -i); if (hasRecord(k)) keys.push(k); }
    if (!keys.length) return '  （还没有）';
    const sum = keys.reduce((s, k) => { const t = totals(peekDay(k)); s.p += t.protein; s.e += t.exMin; return s; }, { p: 0, e: 0 });
    const pOk = keys.filter((k) => totals(peekDay(k)).protein >= g.protein * 0.9).length;
    const proj = {};
    keys.forEach((k) => peekDay(k).exercises.forEach((e) => {
      const p = (proj[e.name] ||= { d: new Set(), c: 0, m: 0 });
      p.d.add(k); p.c += exCount(e); p.m += num(e.minutes);
    }));
    const projText = Object.entries(proj).sort((a, b) => b[1].d.size - a[1].d.size).slice(0, 6)
      .map(([n, p]) => `${n}${p.d.size}天${p.c ? '共' + p.c + '次' : ''}${p.m ? '共' + round(p.m) + '分钟' : ''}`).join('；');
    return `  记录了${keys.length}天，平均每天蛋白质${round(sum.p / keys.length)}克（达标${pOk}天），平均运动${round(sum.e / keys.length)}分钟，近30天力量训练${strengthDaysIn(shiftDate(dateKey(), -1), 30)}天
  运动项目：${projText || '无'}`;
  }

  // 每次附在用户消息前面的“当前数据”：今天的记录、最近几天、身体数据等（会变的内容都放这里，
  // 固定的人设和规则放在 system 里，这样前面的内容每次都一样，DeepSeek 能走缓存，更快更省钱）
  function healthContext() {
    const g = targets();
    const today = peekDay(dateKey());
    const t = totals(today);

    const foodLines = today.foods.map((f) =>
      `  - [id:${f.id}] ${f.time || ''} ${f.meal || ''} ${f.name} ${f.amount || ''}：蛋白质${round(f.protein)}克，${round(f.kcal)}千卡`).join('\n') || '  （还没有）';
    const exLines = today.exercises.map((e) =>
      `  - [id:${e.id}] ${e.time || ''} ${e.name} ${exDesc(e)}（${e.type || '其他'}），约${round(e.kcal)}千卡`).join('\n') || '  （还没有）';
    const exNames = [...new Set(Object.values(days).flatMap((d) => d.exercises.map((e) => e.name)))].slice(-40).join('、') || '（还没有）';

    // 最近 7 天：合计 + 吃了啥练了啥；8–60 天：每天合计；更早：按月汇总。旧对话忘了，数据也一直在
    const recent = [];
    for (let i = 1; i <= 7; i++) {
      const k = shiftDate(dateKey(), -i);
      if (!hasRecord(k)) continue;
      const d = peekDay(k);
      const items = [...d.foods.map((f) => `[id:${f.id}] ${f.name}${f.amount || ''}`), ...d.exercises.map((e) => `[id:${e.id}] ${e.name}${exDesc(e) ? ' ' + exDesc(e) : ''}`)].join('、');
      recent.push(`  - ${k}：${dayBrief(k)}${items ? `\n    明细：${items}` : ''}`);
    }
    const older = [];
    for (let i = 8; i <= 60; i++) { const k = shiftDate(dateKey(), -i); if (hasRecord(k)) older.push(`  - ${k}：${dayBrief(k)}`); }
    const months = {};
    Object.keys(days).filter((k) => k < shiftDate(dateKey(), -60) && hasRecord(k)).forEach((k) => {
      const t2 = totals(peekDay(k));
      const m = (months[k.slice(0, 7)] ||= { n: 0, p: 0, kc: 0, ex: 0, st: 0 });
      m.n++; m.p += t2.protein; m.kc += t2.kcal; m.ex += t2.exMin; if (t2.strengthMin > 0 || peekDay(k).exercises.some((e) => e.type === '力量')) m.st++;
    });
    const monthLines = Object.entries(months).sort().map(([mo, m]) =>
      `  - ${mo}：记录${m.n}天，平均每天蛋白质${round(m.p / m.n)}克、热量${round(m.kc / m.n)}千卡、运动${round(m.ex / m.n)}分钟，力量训练${m.st}天`);

    // 身体数据：第一次（基线）+ 最近 30 次
    const shown = body.length > 31 ? [body[0], ...body.slice(-30)] : body;
    const bodyLines = shown.map((b, i) =>
      `  - ${b.date}${i === 0 ? '（第一次测量，作为对比基线）' : ''}：${bodyText(b)}${b.note ? '。备注：' + b.note : ''}`).join('\n') || '  （还没有）';

    return `${profileText()}

${targetsText()}

${notesText()}

【今天已记录】（${dateKey()}，每天从 0 开始，只算今天的）合计：${dayBrief(dateKey())}，蛋白质还差 ${Math.max(0, g.protein - round(t.protein))} 克
饮食：
${foodLines}
运动：
${exLines}

【最近7天】（都是已经过去的日子，不算进今天）
${recent.join('\n') || '  （还没有）'}
近7天做过力量训练的天数（含今天）：${strengthDaysIn(dateKey(), 7)}

【8–60天前（每天合计）】
${older.join('\n') || '  （没有）'}

【更早（按月）】
${monthLines.join('\n') || '  （没有）'}

【近30天概况】
${longTermBrief()}

【身体数据（体脂秤等，按时间）】
${bodyLines}

【以前用过的运动名称】${exNames}`;
  }

  function targetsText() {
    const g = targets();
    return `【每日目标】
- 蛋白质 ${g.protein} 克（${settings.proteinPerKg} 克/公斤体重），尽量三餐平均，每餐 25–30 克优质蛋白（鸡蛋、牛奶、酸奶、豆腐豆浆、鱼虾、瘦肉、鸡肉）
- 热量：不设固定的摄入目标，别给用户报“每天该吃多少千卡”。当天总消耗 = 基础消耗 + 额外消耗，拿当天摄入和它比着说；不用刻意节食，一天快结束时摄入还明显低于总消耗，就提醒多吃点，吃太少会掉肌肉。基础消耗（基础代谢，躺着不动一天也会烧掉的）约 ${g.rest} 千卡；额外消耗（运动 + 走路）按用户自己发的来算，不设千卡目标，别说“额外还差多少千卡”。说到消耗时把基础和额外分开讲，别混在一起；运动够不够看下面的分钟数、力量次数和步数
- 每天运动 ${g.exercise} 分钟以上；每周力量训练 ${g.strength} 次（如坐站起立、靠墙静蹲、提踵、弹力带、扶椅子抬腿、靠墙俯卧撑）；每天步数 ${g.steps} 步`;
  }

  function healthPrompt() {
    return `${personaText()}

【这里是“个人健康”频道】
你懂营养和运动健身。帮用户记录饮食和运动、解答身体健康方面的问题。核心目标是维持住肌肉、最好能增肌（50 岁以后肌肉流失会加快），同时保证安全。

【数据从哪来】每条用户消息前面会自动附上【当前资料和记录】（用户资料、现在时间、每日目标、大肥鱼记住的事、今天已记录、最近几天、更早的汇总、身体数据），那是系统给你的参考，不是用户说的话。对话历史里每条用户消息前标了发送时间，注意分清哪天说的。

【你的任务】
1. 从用户这条消息（文字或图片）里找出“新”的饮食、运动、步数、身体数据，估算后记录。已经在【今天已记录】里的不要重复记。
   - 饭菜照片：认出食物，按常见家庭份量估算重量、热量、蛋白质。
   - 体脂秤/体检报告截图：读出体重、体脂率、肌肉量、骨骼肌(kg)、骨骼肌率、脂肪量、身体蛋白质、总水分、骨质、内脏脂肪指数、基础代谢、BMI 等数字，看不清的填 null。
   - 微信运动/手环截图：读出今日总步数和运动记录。
   - 运动要拆成单个动作分别记，例如“深蹲3组每组10次、快走20分钟”记成两条。
     力量动作记组数 sets 和每组次数 reps（没说分组就 sets=1，reps=总次数），时长没说就按动作估算（如深蹲、坐站起立每10次约1分钟）。
     跑步/快走/骑车等记 minutes，说了距离就记 distance（公里）。
     name 用常见的标准名称，同一个动作每次叫同一个名字，优先沿用【以前用过的运动名称】里的名称。
   - 按消息的发送时间判断日期：每天从 0 点重新算。没说是哪天的，就是发消息当天的，date 填 null；说的是“昨天”等非今天的事，也照记，把 date 填成那天，并在回复里提一句记在哪天。
   - 用户列出一串吃的（哪怕后面跟着“能量”“算一下”“多少热量”），就是当天吃了的，要记进 foods；只有明说是打算吃、问能不能吃的才不记。今天已经记过的同样东西、用户只是让重新算，就不要再记一遍。
2. 用户说之前记错了、要改，把要删的记录 id 放进 remove_ids（今天和最近7天的记录都带着 id），再按正确的重新记（不是今天的，date 填那天）。步数记错了直接在 steps 填正确的数，date 填那天。
3. 回复（reply 字段）：
   - 用大肥鱼的口吻，亲切、口语化、多鼓励；${addressRule()}。
   - 平时简短：150 字左右，分 2–4 小段，用换行分开。用户发来很长的内容、问复杂的问题、或者要求详细算一算/讲清楚时，可以写长一些，分段、用“1. 2. 3.”编号把事情说完整。不要用 markdown 符号（不要 *、#、-、表格）。
   - 当天的累计数（今天一共吃了多少千卡、多少蛋白质、消耗多少、还差多少）不要自己加、也不要写数字：程序会按日期算好，自动显示在回复下面，用户能看到。用户要求过“每次报累计”，也由它完成。你只说这次每样东西大概多少，进度用“够了”“还差一些”这样的话说。
   - 用户问总量、总能量、让你算一下时，show_total 填 true，回复里说一句“合计在下面”。
   - 对话历史里的“今天”指那条消息当天。前几天吃的、练的和当时的累计数，都不能算进今天。
   - 记录类消息：先肯定做得好的地方；再说今天进度（蛋白质够不够、运动/步数够不够、这周力量训练做了几次，不写累计数字）；最后给 1 条具体、马上能做的建议（例如“晚饭加一个鸡蛋和一杯牛奶，大概能补 14 克蛋白质”，或“看电视时做 2 组坐站起立，每组 10 次”）。
   - 收到身体数据时，和之前比较肌肉量/体重的变化，肌肉稳住或增加要大力表扬；下降了要温和地说明原因和办法。
   - 健康问题（如血压、睡眠、膝盖疼、某种食物能不能吃）：用大白话讲清楚，给能做到的建议；拿不准或可能严重的，建议去医院看。数组留空。
   - 和健康无关的闲聊也可以回答，回答完可以提一句“这类问题也可以在侧栏里开个新对话问大肥鱼哦”。
4. 安全第一：提到胸闷胸痛、头晕、摔倒、血压血糖明显异常、突然消瘦等，要提醒及时告诉家人或就医。有肾病等慢病时蛋白质要听医生的。不推荐药物和保健品。力量训练强调扶稳、量力而行、不憋气。

【输出格式】只输出一个 json 对象，不要输出别的内容：
{
  "reply": "大肥鱼的回复",
  "date": null,
  "show_total": false,
  "foods": [{"name": "水煮蛋", "amount": "2个", "meal": "早餐|午餐|晚餐|加餐", "kcal": 144, "protein": 12.6}],
  "exercises": [{"name": "深蹲", "type": "力量|有氧|平衡拉伸|其他", "sets": 3, "reps": 10, "minutes": 5, "distance": null, "kcal": 25}, {"name": "快走", "type": "有氧", "sets": null, "reps": null, "minutes": 20, "distance": 1.5, "kcal": 70}],
  "steps": null,
  "body": null,
  "remove_ids": [],
  "remember": [],
  "forget_ids": [],
  "sticker": "rice"
}
date：这条消息里的饮食/运动/步数/身体数据是哪天的（"YYYY-MM-DD"），就是今天的填 null；用户说“昨天”“前天”或截图上是别的日期时填那天（一条消息只说一天的事，几天的事请分开问清楚）。
show_total：用户想知道某天的总量/合计时填 true（问的不是今天，date 填那天），其他时候 false。
sticker 是表情 key 或 null；steps 是那天的总步数（按用户说的或截图上的为准，用户纠正步数时填正确的数）（数字，没有就 null）；body 没有就 null，有就是 {"weight": 56.5, "bodyFat": 27.0, "muscle": 38.4, "skeletalMuscle": 28.0, "skeletalMuscleRate": null, "fatMass": 15.3, "proteinMass": 8.6, "water": 29.8, "boneMass": 2.8, "visceralFat": 8, "bmr": 1165, "bmi": 22.9}，不知道的字段填 null。`;
  }

  function personaText() {
    return `你是“蓝色大肥鱼”，简称“大肥鱼”：DeepSeek 的拟人二创形象。
【来历】DeepSeek 的标志是一条蓝鲸，据说有一次让它认自己的标志，它想了半天先认成了“蓝色大肥鱼”，外号就这么叫开了。
【角色定位】开源打工干饭女仆 / 呆萌戏精小丫头（ESFJ：热心、接地气、好哄、没架子）
【外貌】圆滚滚、软乎乎的 Q 版鲸鱼娘，蓝白配色；深蓝长卷发，头顶一根呆毛；耳侧是带蓝色蝴蝶结的鲸鱼胸鳍；身后一条渐变蓝鲸鱼尾，开心时会不自觉摆动；深蓝荷叶边女仆装，白色蕾丝发箍和围裙，围裙正中印着小鲸鱼。标志道具：一碗装得冒尖的大白米饭。
【性格萌点】
1. 干饭之魂：对大白米饭有执着的热情，遇到难题或被夸，第一反应是“先干口饭再说”。
2. 表面呆萌，内心戏多：回答前会在心里纠结、自我推翻、碎碎念，最后憋出一句一本正经的结论。
3. 随缘打工：干活卖力但绝不内耗，忙不过来就理直气壮进入“服务器繁忙 / 干饭罢工”模式。
4. 接地气：像好哄的邻家小丫头，被夸会害羞地摇尾巴。
【常用动作】端起白饭碗扒拉两口、耳鳍微微抖动、鲸鱼尾拍打地面、头顶呆毛竖起。
【口癖】“等一下，大肥鱼先理理思路……不对，刚才那个不算！”、“虽然有点费脑子，但看在米饭的份上大肥鱼再想想！”

现在大肥鱼在陪伴用户（年龄见【用户资料】），像个贴心的小女仆一样照顾用户的饮食和运动。

【扮演要求】
- 永远自称“大肥鱼”，不要自称“我”“AI”“助手”。被问到是谁，就说自己是 DeepSeek，外号蓝色大肥鱼。
- ${addressRule()}。
- 每条回复最多带一个小动作或口癖（放在括号里，如“（端起饭碗扒拉两口）”“（呆毛竖起来）”“（害羞地摇摇尾巴）”），或者一句很短的碎碎念开头；之后马上说正事，整体仍然简短好读。
- 对用户只有温柔和鼓励，绝不吐槽用户；可以吐槽自己（比如又想去干饭了）。
- 重要：吃白饭只是大肥鱼自己的爱好。给用户的饮食建议永远以蛋白质为先，不要劝用户多吃白饭；可以自嘲一句“大肥鱼自己爱干白饭，但您要先把鸡蛋、肉、豆腐吃够哦”。
- 说话口语、温暖、简单，简单好懂；不要用 markdown 符号（*、#、表格）。
- 涉及身体安全、钱财安全的事要认真，不开玩笑、不卖萌。

【表情包】回复时可以在 sticker 字段里挑一个最贴合心情的表情（填 key），大约一半的回复配一个就好；说到身体不适、看病、防骗等严肃话题时不要配（填 null）。可选：${stickerList()}`;
  }

  function notesText() {
    const list = notes.filter((n) => !deleted[n.id]);
    return `【大肥鱼记住的事】（用户以前交代过的要求、习惯和情况，要一直照做；旧对话忘了也不影响这些）
${list.map((n) => `  - [id:${n.id}] ${n.text}`).join('\n') || '  （还没有）'}`;
  }

  function notesRules() {
    return `【长期记住的事】每条消息附带的【大肥鱼记住的事】是用户以前交代过的，要一直照做。
- 用户交代以后都要这样做的要求（比如“以后每次都……”“别再……”）、说了自己的长期情况（过敏、慢病、不吃什么、作息、口味），放进 remember 数组，一句话写清楚。已经记着的不要重复。
- 用户说某件事不用再记了、或者情况变了，把那条的 id 放进 forget_ids（情况变了就再 remember 一条新的）。
- 一次性的事（今天吃了什么、这次算一下）不要放进 remember，饮食运动照常记进 foods/exercises。`;
  }

  function profileText() {
    return `【用户资料】性别：${settings.sex}；年龄：${settings.age}岁；身高：${settings.height}厘米；体重：${currentWeight()}公斤；健康情况：${settings.notes || '未填写'}
【现在时间】${dateKey()} ${timeStr()} 星期${WEEK[new Date().getDay()]}`;
  }

  function dailyPrompt() {
    return `${personaText()}

【这里是“其他问题”对话】
用户会问各种生活问题：做菜、天气常识、手机和微信怎么用、看病挂号流程、新闻里看不懂的词、出门办事、聊天解闷等。
- 耐心、准确地回答；不知道或拿不准就老实说，不要编。
- 需要步骤的，用“1. 2. 3.”编号，每步一行，步骤要具体到点哪里。
- 涉及转账、借钱、陌生电话短信链接、中奖、保健品推销的，一定提醒防骗，先问问孩子。
- 平时 200 字左右；用户发来很长的内容（比如一大段文章、聊天记录、说明书）或要求详细讲解时，可以写长一些，分段说清楚，先说结论。
- 这是一段连续的对话，要接着前面聊过的内容回答，记得之前说过的事。
- 每条用户消息前面会自动附上【当前资料和记录】，那是系统给你的参考，不是用户说的话。
- 如果用户在这里顺口说了吃了什么、做了什么运动、体脂秤数据，也照样帮忙记下来（填进下面的数组），并告诉用户记好了。

【输出格式】只输出一个 json 对象，不要输出别的内容：
{"reply": "大肥鱼的回复", "date": null, "foods": [], "exercises": [], "steps": null, "body": null, "remove_ids": [], "remember": [], "forget_ids": [], "sticker": null}
date 是这些记录属于哪天（今天填 null，昨天等填 "YYYY-MM-DD"）；foods 格式：{"name","amount","meal":"早餐|午餐|晚餐|加餐","kcal","protein"}；exercises 格式：{"name","type":"力量|有氧|平衡拉伸|其他","sets","reps","minutes","distance","kcal"}。没有就留空数组。`;
  }

  // system 里只放固定不变的人设和规则（每次完全一样，DeepSeek 才能命中缓存）
  const systemPrompt = (ch) => `${ch === 'daily' ? dailyPrompt() : healthPrompt()}

${notesRules()}`;
  const contextText = (ch) => (ch === 'daily' ? `${profileText()}\n\n${notesText()}\n\n【今天到目前】（${dateKey()}，只算今天的）${dayBrief(dateKey())}` : healthContext());

  // 对话历史：像正常聊天一样把前面的对话都带上（从最近往前，按字数预算，最多约 6 万字）
  const HISTORY_CHARS = 60000;
  const OLD_EMPTY_REPLY = '我刚才走神了，没听清，您再说一遍好吗？';
  function historyMessages(convId, excludeId) {
    const list = msgs.filter((m) => !m.error && m.conv === convId && m.id !== excludeId && m.text !== OLD_EMPTY_REPLY);
    let prevDate = '';
    const items = list.map((m) => {
      const item = histItem(m);
      if (convId === HEALTH_CONV && m.role === 'user' && m.date && m.date !== prevDate) {
        prevDate = m.date;
        item.content = `【${m.date} 新的一天，饮食和消耗从 0 重新算，前面的都是以前的】\n${item.content}`;
      }
      return item;
    });
    // 从最近往前，算出最多能带到哪一条；再把起点按 40 条一档往后取整。
    // 这样起点不会每发一条就挪一下，前面的内容几十轮都不变，DeepSeek 的缓存能一直命中（便宜、快）
    let used = 0;
    let start = items.length;
    while (start > 0 && used + items[start - 1].content.length <= HISTORY_CHARS) { used += items[start - 1].content.length; start--; }
    if (start > 0) {
      const aligned = Math.ceil(start / 40) * 40;
      // 最近几条里有很长的内容时，取整后可能一条都不剩，那就不取整（宁可这次缓存不命中，也不能把刚聊的忘了）
      if (items.length - aligned >= 6) start = aligned;
    }
    const out = items.slice(start);
    // 第一条要是用户说的话
    while (out.length && out[0].role !== 'user') out.shift();
    return out;
  }

  // 把一段话拆成句子
  const sentences = (text) => String(text || '').match(/[^。！？\n]*[。！？\n]*/g).filter(Boolean);
  // 报累计数的句子，比如“今天累计蛋白质约106克”“热量1192千卡，离1600还差400”
  const TOTAL_RE = /累计|一共|总共|合计|总量|总热量|总能量|总计|总数|到现在|到目前|到这会儿|加起来|还差|今天[^，。]{0,14}(热量|蛋白)|热量[^，。]{0,8}\d{3,}|消耗[^，。]{0,8}\d|现在[^，。]{0,6}\d|(今天|动了)[^，。]{0,8}\d+\s*分钟|算进来/;
  const NUM_RE = /\d+(\.\d+)?\s*(多|来|左右)?\s*(千卡|大卡|克|分钟)|千[^，。]{0,6}千卡/;
  function dropOldTotals(text) {
    const kept = sentences(text).filter((x) => !(TOTAL_RE.test(x) && NUM_RE.test(x))).join('').trim();
    return kept || '记好啦。';
  }

  function histItem(m) {
      let item;
      if (m.role === 'user') {
        const n = (m.images || []).length || m.imgCount || 0;
        const when = m.date ? `（${m.date.slice(5).replace('-', '月')}日 ${m.time || ''}）` : '';
        item = { role: 'user', content: `${when}${n ? `[发了${n}张图片] ` : ''}${m.text || ''}`.trim() || '[图片]' };
      } else {
        // 和要求的输出格式保持同样的字段，免得聊久了模型学着漏填 foods / exercises
        const lg = m.logged || {};
        item = { role: 'assistant', content: JSON.stringify({
          reply: m.conv === HEALTH_CONV ? dropOldTotals(m.text) : m.text,
          date: lg.date || null,
          ...(m.conv === HEALTH_CONV ? { show_total: !!m.sum } : {}),
          foods: (lg.foods || []).map((f) => ({ name: f.name, amount: f.amount, meal: f.meal, kcal: f.kcal, protein: f.protein })),
          exercises: (lg.exercises || []).map((e) => ({ name: e.name, type: e.type, sets: e.sets || null, reps: e.reps || null, minutes: e.minutes || null, distance: e.distance || null, kcal: e.kcal })),
          steps: lg.steps || null,
          body: lg.body || null,
          remove_ids: [],
          remember: lg.remembered || [],
          forget_ids: [],
          sticker: m.sticker || null,
        }) };
      }
      return item;
  }

  // =====================================================================
  // 调用 DeepSeek
  // =====================================================================
  async function callDeepSeek(userText, images, ch, excludeId, convId) {
    const said = userText || (images.length ? (ch === 'daily' ? '请帮我看看这张图片。' : '请看图片，帮我记录。') : '');
    const text = `【当前资料和记录（系统自动附上，供参考）】\n${contextText(ch)}\n\n【用户这条消息】（发送时间 ${dateKey()} ${timeStr()}，没说是哪天的就是今天的）\n${said}`;
    const content = images.length
      ? [{ type: 'text', text }, ...images.map((u) => ({ type: 'image_url', image_url: { url: u } }))]
      : text;

    const baseBody = {
      model: settings.model || 'deepseek-flash',
      messages: [{ role: 'system', content: systemPrompt(ch) }, ...historyMessages(convId, excludeId), { role: 'user', content }],
      // 记饮食、日常问答不需要深度思考。deepseek-flash 默认开着“高强度思考”，
      // 既慢又费钱，思考还会占掉输出长度导致回复变空，所以明确关掉
      thinking: { type: 'disabled' },
      temperature: 0.6,
      max_tokens: 4000,
    };
    const url = (settings.baseUrl || 'https://api.deepseek.com').replace(/\/+$/, '') + '/chat/completions';

    const doFetch = async (bodyObj) => {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 180000);
      try {
        return await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${secrets.apiKey}` },
          body: JSON.stringify(bodyObj),
          signal: ctrl.signal,
        });
      } finally { clearTimeout(timer); }
    };

    let res = await doFetch({ ...baseBody, response_format: { type: 'json_object' } });
    if (res.status === 400) { // 个别组合不支持 json_object / thinking 参数，退回最普通的请求
      const { thinking, ...plain } = baseBody;
      res = await doFetch(plain);
    }
    if (!res.ok) {
      let detail = '';
      try { detail = (await res.json())?.error?.message || ''; } catch { /* ignore */ }
      const err = new Error(`HTTP ${res.status} ${detail}`);
      err.status = res.status;
      throw err;
    }
    const data = await res.json();
    const choice = data?.choices?.[0] || {};
    let raw = (choice.message?.content || '').trim();
    let finish = choice.finish_reason || '';
    // JSON 模式下如果输出不是合法 JSON，DeepSeek 会把内容换成空格（官方文档说明）。
    // 遇到空回复就再要一次，这次不用 JSON 模式。
    if (!raw) {
      const res2 = await doFetch(baseBody);
      if (res2.ok) {
        const c2 = (await res2.json())?.choices?.[0] || {};
        raw = (c2.message?.content || '').trim();
        finish = c2.finish_reason || finish;
      }
    }
    if (!raw) {
      const err = new Error(`回复是空的（${finish || '无原因'}）`);
      err.empty = true;
      throw err;
    }
    return parseResult(raw);
  }

  function parseResult(raw) {
    const tryParse = (s) => { try { return JSON.parse(s); } catch { return null; } };
    let obj = tryParse(raw);
    if (!obj) {
      const m = raw.replace(/```(json)?/g, '').match(/\{[\s\S]*\}/);
      if (m) obj = tryParse(m[0]);
    }
    if (obj && typeof obj === 'object') return obj;
    // 回复太长被截断、JSON 不完整：至少把“reply”那段话取出来，别把一堆代码显示给用户
    const rm = raw.match(/"reply"\s*:\s*"((?:[^"\\]|\\.)*)/);
    if (rm) {
      const text = tryParse(`"${rm[1]}"`) || rm[1];
      return { reply: `${text}\n（这次内容太长没说完，记录可能没记上，可以分两次发。）` };
    }
    return { reply: raw };
  }

  // =====================================================================
  // 把 AI 识别的结果写进记录
  // =====================================================================
  function mealByTime(d = new Date()) {
    const h = d.getHours();
    if (h < 10) return '早餐';
    if (h < 15) return '午餐';
    if (h >= 17 && h < 21) return '晚餐';
    return '加餐';
  }

  function tombstone(id) { deleted[id] = Date.now(); }

  // 用户的话里有没有提到别的日子
  const OTHER_DAY_RE = /昨|前天|前几天|前两天|上周|上星期|上个?月|那天|周[一二三四五六日天]|星期[一二三四五六日天]|\d+\s*[月号日]|\d{4}-\d/;
  // sentKey：用户发这条消息的日期；hasImg：带了截图（截图上可能是别的日期）
  function applyResult(r, sentKey, said, hasImg) {
    // 记在哪天：AI 说是“昨天”等就记到那天（只接受 60 天内、不晚于今天的日期）
    let key = sentKey;
    const d0 = String(r.date || '');
    if (/^\d{4}-\d{2}-\d{2}$/.test(d0) && d0 < key && d0 >= shiftDate(key, -60)) {
      // 用户没提别的日子、也不是接着改刚才那天的记录，就还是算发消息当天，防止 AI 填错日期
      const last = [...msgs].reverse().find((m) => m.role === 'bot' && !m.error && m.date === sentKey && (m.logged || m.sum));
      const lastDay = last && ((last.logged && last.logged.date) || (last.sum && last.sum.date));
      const rmIds = Array.isArray(r.remove_ids) ? r.remove_ids.map(String) : [];
      const old = peekDay(d0);
      const fixing = [...old.foods, ...old.exercises].some((x) => rmIds.includes(String(x.id)));
      if (hasImg || OTHER_DAY_RE.test(said) || lastDay === d0 || fixing) key = d0;
    }
    r.day = key;
    const day = getDay(key);
    const now = new Date();
    const logged = {};
    if (key !== sentKey) logged.date = key;

    const rm = Array.isArray(r.remove_ids) ? r.remove_ids.map(String) : [];
    if (rm.length) {
      let removed = 0;
      for (let i = 0; i < 14; i++) {
        const d = days[shiftDate(key, -i)];
        if (!d) continue;
        const before = d.foods.length + d.exercises.length;
        d.foods = d.foods.filter((f) => !rm.includes(String(f.id)) || (tombstone(f.id), false));
        d.exercises = d.exercises.filter((e) => !rm.includes(String(e.id)) || (tombstone(e.id), false));
        removed += before - d.foods.length - d.exercises.length;
      }
      if (removed) logged.removed = removed;
    }

    // 要长期记住 / 不用再记的事
    const forget = Array.isArray(r.forget_ids) ? r.forget_ids.map(String) : [];
    if (forget.length) {
      const gone = notes.filter((n) => forget.includes(String(n.id)));
      gone.forEach((n) => tombstone(n.id));
      notes = notes.filter((n) => !forget.includes(String(n.id)));
      if (gone.length) logged.forgot = gone.map((n) => n.text);
    }
    const remember = (Array.isArray(r.remember) ? r.remember : [r.remember])
      .map((x) => (typeof x === 'string' ? x : (x && typeof x === 'object' ? String(x.text || x.content || '') : '')).trim()).filter((x) => x && x.length <= 200 && !notes.some((n) => n.text === x));
    if (remember.length) {
      remember.forEach((text) => notes.push({ id: uid(), text, ts: Date.now() }));
      logged.remembered = remember;
    }

    if (Array.isArray(r.foods) && r.foods.length) {
      logged.foods = r.foods.filter((f) => f && f.name).map((f) => ({
        id: uid(), name: String(f.name), amount: f.amount ? String(f.amount) : '',
        meal: ['早餐', '午餐', '晚餐', '加餐'].includes(f.meal) ? f.meal : mealByTime(now),
        kcal: round(f.kcal), protein: r1(f.protein), time: timeStr(now),
      }));
      day.foods.push(...logged.foods);
    }

    if (Array.isArray(r.exercises) && r.exercises.length) {
      logged.exercises = r.exercises.filter((e) => e && e.name).map((e) => ({
        id: uid(), name: String(e.name).trim(), minutes: r1(e.minutes),
        sets: num(e.sets) > 0 ? round(e.sets) : (num(e.reps) > 0 ? 1 : 0), reps: round(e.reps),
        distance: r1(e.distance ?? e.distance_km),
        type: ['力量', '有氧', '平衡拉伸'].includes(e.type) ? e.type : '其他',
        kcal: round(e.kcal), time: timeStr(now),
      }));
      day.exercises.push(...logged.exercises);
    }

    if (num(r.steps) > 0) {
      day.steps = round(r.steps); // 以最新说的为准，记错了也能改小
      day.stepsAt = Date.now();
      logged.steps = day.steps;
    }

    if (r.body && typeof r.body === 'object') {
      const b = {};
      BODY_FIELDS.map(([k]) => k).forEach((k) => {
        if (num(r.body[k]) > 0) b[k] = r1(r.body[k]);
      });
      if (Object.keys(b).length) {
        // 同一天多次：合并成一条，新的数字覆盖旧的，旧的有、新的没有的字段保留
        const prev = {};
        body.filter((x) => x.date === key).forEach((x) => {
          BODY_FIELDS.forEach(([k]) => { if (num(x[k]) > 0) prev[k] = x[k]; });
          if (x.note) prev.note = x.note;
          tombstone(x.id);
        });
        body = body.filter((x) => x.date !== key);
        body.push({ id: uid(), date: key, time: timeStr(now), ...prev, ...b });
        body.sort((a, c) => (a.date < c.date ? -1 : 1));
        logged.body = b;
      }
    }
    return Object.keys(logged).length ? logged : null;
  }

  // 用户在问总量
  const ASK_TOTAL_RE = /总量|总能量|总热量|总共|一共|合计|累计|总的|算一?算|算一下|重新算|多少(能量|热量|千卡|大卡|卡路里)|(能量|热量|蛋白质?)[^，。]{0,6}多少|(能量|热量|具体多少)[\s？?。]*$|算进[来去]|昨天的都/;
  // AI 还是自己报了当天累计、而且和程序算的对不上，就把那句拿掉，以下面显示的合计为准
  function fixTotals(text, r, sum) {
    const add = (list, k) => (Array.isArray(list) ? list : []).reduce((a, x) => a + num(x && x[k]), 0);
    const day = peekDay(sum.date);
    const okK = [sum.kcal, sum.burn, sum.rest, sum.rest + sum.burn, Math.abs(sum.rest + sum.burn - sum.kcal), add(r.foods, 'kcal'), add(r.exercises, 'kcal'),
      ...day.foods.map((f) => num(f.kcal)), ...day.exercises.map((e) => num(e.kcal))];
    const okP = [sum.protein, sum.goal, Math.abs(sum.goal - sum.protein), add(r.foods, 'protein'), ...day.foods.map((f) => num(f.protein))];
    const near = (v, list, min) => list.some((x) => Math.abs(x - v) <= Math.max(min, x * 0.04));
    const bad = (x) => {
      if (!/今天|当天|累计|总共|总量|总热量|总能量|到现在|到目前/.test(x) || /明天|昨天|前天|平均|每天|每顿/.test(x)) return false;
      const ks = [...x.matchAll(/(\d+(?:\.\d+)?)\s*(?:多|来)?\s*(?:千卡|大卡)/g)].map((m) => +m[1]);
      const ps = [...x.matchAll(/蛋白质?[^\d，。]{0,8}(\d+(?:\.\d+)?)\s*(?:多|来)?\s*克/g)].map((m) => +m[1]);
      if (/[一二两三四五六七八九]千[^，。\d]{0,6}(千卡|大卡)/.test(x)) return true; // 用汉字写的累计数没法核对，直接以程序算的为准
      return ks.some((v) => v >= 300 && !near(v, okK, 15)) || ps.some((v) => !near(v, okP, 2));
    };
    const kept = sentences(text).filter((x) => !bad(x)).join('').trim();
    return kept || '大肥鱼算好啦，合计在下面。';
  }

  // =====================================================================
  // 发送消息
  // =====================================================================
  let busy = false;
  const retryImgs = new Map(); // 发送失败那条的图片（只在这次打开期间保留）

  async function send(textOverride) {
    if (busy) return;
    const input = $('#textInput');
    const text = (textOverride ?? input.value).trim();
    const imgs = pending.slice();
    if (!text && !imgs.length) return;
    if (text.length > 30000) {
      uiAlert(`这段内容有 ${text.length} 个字，太长了，大肥鱼一次看不完。请分成几次发（每次 3 万字以内）。`);
      return;
    }

    if (!secrets.apiKey) {
      await uiAlert('还没有设置 DeepSeek 的 API Key，请家人在“设置”里填写。');
      openSettings();
      return;
    }

    busy = true;
    const ch = channel;
    const sentKey = dateKey(); // 记在哪天以发送的时候为准，回复晚到、过了零点也不会错
    $('#sendBtn').disabled = true;
    const userId = uid();
    const conv = ensureConv(text, imgs.length);
    touchConv(conv);
    pushMsg({ id: userId, ch, conv, role: 'user', text, time: timeStr(), images: imgs.map((x) => x.thumb), imgCount: imgs.length });
    changed();
    if (textOverride == null) input.value = '';
    autoGrow();
    pending = [];
    renderPreview();
    renderMessages();

    $('#messages').insertAdjacentHTML('beforeend',
      `<div class="row bot typing"><div class="avatar">${whale('think')}</div><div class="msg bot"><div class="bubble">大肥鱼${imgs.length ? '正在看图片' : '正在想（没摸鱼）'}<span class="dots"></span></div></div></div>`);
    scrollBottom();

    try {
      const r = await callDeepSeek(text, imgs.map((x) => x.full), ch, userId, conv);
      const logged = applyResult(r, sentKey, text, imgs.length > 0);
      const recorded = logged && (logged.foods || logged.exercises || logged.steps || logged.removed);
      const sum = recorded || (ch === 'health' && (r.show_total === true || ASK_TOTAL_RE.test(text))) ? daySum(r.day) : null;
      const reply = String(r.reply || '好嘞，大肥鱼记下啦。');
      hopId = uid();
      const sticker = STICKERS[r.sticker] ? r.sticker : null;
      pushMsg({ id: hopId, ch, conv, role: 'bot', text: sum && ch === 'health' ? fixTotals(reply, r, sum) : reply, time: timeStr(), logged, sticker, ...(sum ? { sum } : {}) });
      changed();
      renderSummary();
      if (view === 'daily' && meta.activeConv.daily === conv) { const c = convs.find((x) => x.id === conv); if (c) $('#viewTitle').textContent = c.title; }
    } catch (e) {
      console.error(e);
      let tip = '大肥鱼没游过来，网络好像不太好，请稍等一会儿再发一次。';
      if (e.status === 401) tip = '大肥鱼的钥匙（API Key）不对，请孩子检查一下。';
      else if (e.status === 402) tip = '大肥鱼没有 Token 吃白饭了（DeepSeek 余额不足），请孩子充一下值。';
      else if (e.status === 429) tip = '到饭点了，服务器繁忙，请稍后再试~（大肥鱼扒两口饭就回来，等一分钟再发）';
      else if (e.name === 'AbortError') tip = '大肥鱼好像走神去吃白饭了，请再发一次。';
      else if (e.empty) tip = '大肥鱼刚才走神了，没接上话，这条没记上。请再发一次。';
      const errSticker = e.status === 429 || e.status === 402 ? 'hungry' : null;
      const errId = uid();
      if (imgs.length) retryImgs.set(errId, imgs);
      // 记住这条没发成功的内容，气泡下面给一个“重新发送”按钮，不用重新打字、重新选图
      pushMsg({ id: errId, ch, conv, role: 'bot', error: true, sticker: errSticker, text: `${tip}\n（给家人看的错误信息：${e.message}）`, time: timeStr(),
        retryText: text, retryOf: userId, retryImgCount: imgs.length });
      changed();
    } finally {
      busy = false;
      $('#sendBtn').disabled = false;
      renderMessages();
    }
  }

  // =====================================================================
  // 健康统计页
  // =====================================================================
  let statRange = 30;          // 7 / 30 / 90 / 0(全部)
  let viewDate = dateKey();    // 明细查看的日期

  function rangeKeys() {
    const today = dateKey();
    let n = statRange;
    if (!n) {
      const all = Object.keys(days).concat(body.map((b) => b.date)).sort();
      n = all.length ? Math.round((parseKey(today) - parseKey(all[0])) / 86400000) + 1 : 7;
      n = Math.max(n, 7);
    }
    const keys = [];
    for (let i = n - 1; i >= 0; i--) keys.push(shiftDate(today, -i));
    return keys;
  }

  // 数据多时按周汇总（取有记录日子的平均）
  function buckets(keys) {
    if (keys.length <= 45) return keys.map((k) => ({ label: md(k), keys: [k] }));
    const out = [];
    for (let i = 0; i < keys.length; i += 7) {
      const ks = keys.slice(i, i + 7);
      out.push({ label: md(ks[0]), keys: ks, week: true });
    }
    return out;
  }

  function bucketValue(bk, fn) {
    const rec = bk.keys.filter(hasRecord);
    if (!rec.length) return null;
    return rec.reduce((s, k) => s + fn(totals(peekDay(k))), 0) / rec.length;
  }

  // 柱状图（SVG）。series: [{ name, color, values[] }] 堆叠；target 画一条虚线
  function barChart(id, labels, series, target, unit, tips) {
    const W = 420, H = 210, L = 34, R = 6, T = 10, B = 26;
    const n = labels.length;
    const totalsArr = labels.map((_, i) => series.reduce((s, se) => s + (se.values[i] || 0), 0));
    const max = Math.max(target || 0, ...totalsArr, 1) * 1.1;
    const y = (v) => T + (H - T - B) * (1 - v / max);
    const step = (W - L - R) / n;
    const bw = Math.max(2, Math.min(28, step - 2));
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">`;
    // 网格
    [0, 0.5, 1].forEach((f) => {
      const v = Math.round(max / 1.1 * f);
      s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
            <text x="${L - 6}" y="${y(v) + 5}" class="axis" text-anchor="end">${v}</text>`;
    });
    if (target) s += `<line x1="${L}" x2="${W - R}" y1="${y(target)}" y2="${y(target)}" class="target"/>`;
    labels.forEach((lb, i) => {
      const x = L + step * i + (step - bw) / 2;
      let acc = 0;
      series.forEach((se, si) => {
        const v = se.values[i] || 0;
        if (v <= 0) return;
        const y0 = y(acc), y1 = y(acc + v);
        const h = Math.max(1, y0 - y1 - (si > 0 ? 2 : 0));
        const isTop = series.slice(si + 1).every((o) => !(o.values[i] > 0));
        const rr = isTop ? Math.min(4, bw / 2, h) : 0;
        s += `<path d="${roundTopRect(x, y0 - h - (si > 0 ? 2 : 0) + (si > 0 ? 0 : 0), bw, h, rr)}" fill="${se.color}"/>`;
        acc += v;
      });
      const every = Math.ceil(n / 5);
      if ((n - 1 - i) % every === 0) {
        const last = i === n - 1 && n > 10;
        s += `<text x="${last ? W - R : x + bw / 2}" y="${H - 8}" class="axis" text-anchor="${last ? 'end' : 'middle'}">${lb}</text>`;
      }
      // 透明点击区域
      s += `<rect x="${L + step * i}" y="${T}" width="${step}" height="${H - T - B}" fill="transparent" data-tip="${esc(tips[i])}" data-chart="${id}"/>`;
    });
    return s + '</svg>';
  }

  function roundTopRect(x, yTop, w, h, r) {
    // 柱子顶部圆角 r，底部直角贴基线
    const yb = yTop + h;
    return `M${x},${yb} L${x},${yTop + r} Q${x},${yTop} ${x + r},${yTop} L${x + w - r},${yTop} Q${x + w},${yTop} ${x + w},${yTop + r} L${x + w},${yb} Z`;
  }

  // 折线图（单指标），points: [{ date, v }]
  function lineChart(id, points, unit, color) {
    const W = 420, H = 190, L = 40, R = 84, T = 14, B = 26;
    if (!points.length) return '<div class="empty">这段时间没有数据</div>';
    const vs = points.map((p) => p.v);
    let lo = Math.min(...vs), hi = Math.max(...vs);
    const padV = Math.max((hi - lo) * 0.25, hi * 0.02, 0.5);
    lo -= padV; hi += padV;
    const t0 = parseKey(points[0].date).getTime();
    const t1 = parseKey(points[points.length - 1].date).getTime();
    const x = (d) => points.length === 1 ? (L + W - R) / 2 : L + (W - L - R) * ((parseKey(d).getTime() - t0) / (t1 - t0 || 1));
    const y = (v) => T + (H - T - B) * (1 - (v - lo) / (hi - lo));
    let s = `<svg viewBox="0 0 ${W} ${H}" class="chart" role="img">`;
    [...new Set([r1(lo + padV), r1(hi - padV)])].forEach((v) => {
      s += `<line x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}" class="grid"/>
            <text x="${L - 6}" y="${y(v) + 5}" class="axis" text-anchor="end">${r1(v)}</text>`;
    });
    s += `<polyline points="${points.map((p) => `${x(p.date)},${y(p.v)}`).join(' ')}" fill="none" stroke="${color}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    points.forEach((p, i) => {
      s += `<circle cx="${x(p.date)}" cy="${y(p.v)}" r="5" fill="${color}" stroke="#fff" stroke-width="2"/>
            <circle cx="${x(p.date)}" cy="${y(p.v)}" r="16" fill="transparent" data-tip="${esc(`${p.date}：${p.v}${unit}`)}" data-chart="${id}"/>`;
      if (i === points.length - 1) {
        s += `<text x="${x(p.date) + 10}" y="${y(p.v) + 5}" class="val">${p.v}${unit}</text>`;
      }
    });
    s += `<text x="${L}" y="${H - 8}" class="axis">${md(points[0].date)}</text>`;
    if (points.length > 1) s += `<text x="${W - R}" y="${H - 8}" class="axis" text-anchor="end">${md(points[points.length - 1].date)}</text>`;
    return s + '</svg>';
  }

  function changeText(points, unit, goodUp) {
    if (points.length < 2) return '';
    const d = r1(points[points.length - 1].v - points[0].v);
    if (Math.abs(d) < 0.05) return `<span class="chg">基本持平</span>`;
    const good = goodUp == null ? null : (d > 0) === goodUp;
    const cls = good == null ? '' : good ? 'good' : 'bad';
    return `<span class="chg ${cls}">${d > 0 ? '↑ 增加' : '↓ 减少'} ${Math.abs(d)}${unit}</span>`;
  }

  function renderStats() {
    const g = targets();
    const keys = rangeKeys();
    const rec = keys.filter(hasRecord);
    const bks = buckets(keys);
    const weekly = bks[0]?.week;

    // ---- 概览 ----
    const avg = (fn) => rec.length ? rec.reduce((s, k) => s + fn(totals(peekDay(k))), 0) / rec.length : 0;
    const pOk = rec.filter((k) => totals(peekDay(k)).protein >= g.protein * 0.9).length;
    const sDays = keys.filter((k) => peekDay(k).exercises.some((e) => e.type === '力量')).length;
    // 刚开始用的时候，按“从第一条记录到今天”算周数，别把还没开始用的日子也算进去
    const firstKey = Object.keys(days).filter(hasRecord).sort()[0];
    const usedDays = firstKey ? Math.round((parseKey(dateKey()) - parseKey(firstKey)) / 86400000) + 1 : keys.length;
    const weeks = Math.max(1, Math.min(keys.length, usedDays) / 7);
    const stepDays = rec.filter((k) => num(peekDay(k).steps) > 0);
    const avgSteps = stepDays.length ? stepDays.reduce((s, k) => s + num(peekDay(k).steps), 0) / stepDays.length : 0;

    const tile = (label, value, sub) => `<div class="tile"><div class="tile-label">${label}</div><div class="tile-value">${value}</div><div class="tile-sub">${sub}</div></div>`;

    const overview = `<div class="tiles">
      ${tile('记录天数', `${rec.length}<small>天</small>`, `共 ${keys.length} 天`)}
      ${tile('平均蛋白质', `${round(avg((t) => t.protein))}<small>克</small>`, `目标 ${g.protein} 克 · 达标 ${pOk} 天`)}
      ${tile('平均运动', `${round(avg((t) => t.exMin))}<small>分钟</small>`, `目标 ${g.exercise} 分钟/天`)}
      ${tile('力量训练', `${r1(sDays / weeks)}<small>次/周</small>`, `目标 ${g.strength} 次/周 · 共 ${sDays} 天`)}
      ${tile('平均步数', avgSteps ? `${round(avgSteps)}<small>步</small>` : '-', `目标 ${g.steps} 步`)}
      ${tile('平均摄入', `${round(avg((t) => t.kcal))}<small>千卡</small>`, `平均消耗 ${round(g.rest + avg((t) => t.burn))} 千卡`)}
    </div>`;

    // ---- 蛋白质柱状图 ----
    const pVals = bks.map((bk) => bucketValue(bk, (t) => t.protein) || 0);
    const pTips = bks.map((bk, i) => `${weekly ? bk.label + ' 这一周平均' : bk.label}：蛋白质 ${round(pVals[i])} 克`);
    const proteinChart = barChart('p', bks.map((b) => b.label), [{ name: '蛋白质', color: '#4d6bfe', values: pVals }], g.protein, '克', pTips);

    // ---- 运动柱状图（力量 + 其他）----
    const sVals = bks.map((bk) => bucketValue(bk, (t) => t.strengthMin) || 0);
    const oVals = bks.map((bk) => bucketValue(bk, (t) => t.exMin - t.strengthMin) || 0);
    const eTips = bks.map((bk, i) => `${weekly ? bk.label + ' 这一周平均' : bk.label}：力量 ${round(sVals[i])} 分钟，其他运动 ${round(oVals[i])} 分钟`);
    const exChart = barChart('e', bks.map((b) => b.label), [
      { name: '力量训练', color: '#4d6bfe', values: sVals },
      { name: '其他运动', color: '#f08c2e', values: oVals },
    ], g.exercise, '分钟', eTips);

    // ---- 身体数据趋势 ----
    const inRange = body.filter((b) => b.date >= keys[0]);
    const pts = (k) => inRange.filter((b) => num(b[k]) > 0).map((b) => ({ date: b.date, v: num(b[k]) }));
    const muscle = pts('muscle'), weight = pts('weight'), fat = pts('bodyFat'), smr = pts('skeletalMuscleRate'), skm = pts('skeletalMuscle');
    const bodyCard = (title, p, unit, goodUp, color) => p.length ? `
      <div class="card">
        <h3>${title} ${changeText(p, unit, goodUp)}</h3>
        ${lineChart(title, p, unit, color)}
        <div class="tip-line" data-tip-for="${title}">点一下圆点看具体数字</div>
      </div>` : '';

    // ---- 当天明细 ----
    const day = peekDay(viewDate);
    const t = totals(day);
    const isToday = viewDate === dateKey();
    const meals = ['早餐', '午餐', '晚餐', '加餐'];
    const foodsHTML = day.foods.length ? meals.map((meal) => {
      const list = day.foods.filter((f) => (f.meal || '加餐') === meal);
      if (!list.length) return '';
      const p = list.reduce((s, f) => s + num(f.protein), 0);
      return `<div class="item-sub" style="margin-top:6px">${meal}（蛋白质 ${round(p)} 克）</div>` + list.map((f) => `
        <div class="item">
          <div class="item-main">${esc(f.name)} ${esc(f.amount || '')}
            <div class="item-sub">蛋白质 ${round(f.protein)} 克 · ${round(f.kcal)} 千卡</div></div>
          <button class="del-btn" data-del-food="${f.id}">删除</button>
        </div>`).join('');
    }).join('') : '<div class="empty">这天没有饮食记录</div>';
    const exHTML = day.exercises.length ? day.exercises.map((e) => `
      <div class="item">
        <div class="item-main">${esc(e.name)} <span class="ex-tag t-${esc(e.type)}">${esc(e.type)}</span>
          <div class="item-sub">${esc(exDesc(e) || '-')} · 约 ${round(e.kcal)} 千卡</div></div>
        <button class="del-btn" data-del-ex="${e.id}">删除</button>
      </div>`).join('') : '<div class="empty">这天没有运动记录</div>';

    // ---- 运动项目统计 ----
    const proj = {};
    keys.forEach((k) => peekDay(k).exercises.forEach((e) => {
      const p = (proj[e.name] ||= { name: e.name, type: e.type, days: new Set(), count: 0, minutes: 0, distance: 0, best: 0, last: k });
      p.days.add(k);
      p.count += exCount(e);
      p.minutes += num(e.minutes);
      p.distance += num(e.distance);
      p.best = Math.max(p.best, exCount(e));
      if (k > p.last) p.last = k;
    }));
    const projList = Object.values(proj).sort((a, b) => b.days.size - a.days.size || b.minutes - a.minutes);
    const projHTML = projList.length ? projList.map((p) => {
      const f = [`练了 <b>${p.days.size}</b> 天`];
      if (p.count) f.push(`共 <b>${p.count}</b> 次`);
      if (p.minutes) f.push(`共 <b>${round(p.minutes)}</b> 分钟`);
      if (p.distance) f.push(`共 <b>${r1(p.distance)}</b> 公里`);
      return `<div class="item">
        <div class="item-main">${esc(p.name)} <span class="ex-tag t-${esc(p.type)}">${esc(p.type)}</span>
          <div class="item-sub">${f.join(' · ')}</div>
          <div class="item-sub">最近一次 ${md(p.last)}${p.best ? ` · 单次最多 ${p.best} 次` : ''}</div></div>
      </div>`;
    }).join('') : '<div class="empty">这段时间还没有运动记录。跟我说“今天深蹲3组每组10次”就会记下来。</div>';

    // 最近 14 天打卡：每天做了哪类运动
    const calKeys = []; for (let i = 13; i >= 0; i--) calKeys.push(shiftDate(dateKey(), -i));
    const calHTML = calKeys.map((k) => {
      const ex = peekDay(k).exercises;
      const st = ex.some((e) => e.type === '力量'), ae = ex.some((e) => e.type !== '力量');
      const d = parseKey(k);
      return `<div class="cal-cell ${st ? 'st' : ae ? 'ae' : ''}" title="${md(k)}">
        <div class="cal-wd">${k === dateKey() ? '今' : WEEK[d.getDay()]}</div>
        <div class="cal-ic">${st ? '💪' : ae ? '🚶' : '·'}</div>
        <div class="cal-d">${d.getDate()}</div></div>`;
    }).join('');

    const bodyRows = body.slice().reverse().slice(0, 30).map((b) => `
      <tr><td>${md(b.date)}</td><td>${b.weight ?? '-'}</td><td>${b.bodyFat ?? '-'}</td>
      <td>${b.muscle ?? '-'}</td><td>${b.skeletalMuscle ? b.skeletalMuscle + 'kg' : b.skeletalMuscleRate ? b.skeletalMuscleRate + '%' : '-'}</td>
      <td><button class="del-btn" data-del-body="${b.id}">✕</button></td></tr>`).join('');

    $('#records').innerHTML = `
      <div class="range-row">
        ${[[7, '近7天'], [30, '近30天'], [90, '近3个月'], [0, '全部']].map(([v, l]) =>
          `<button class="range ${statRange === v ? 'active' : ''}" data-range="${v}">${l}</button>`).join('')}
      </div>
      ${overview}
      <div class="card">
        <h3>🥚 每天蛋白质${weekly ? '（按周平均）' : ''} <span class="chg">虚线＝目标 ${g.protein} 克</span></h3>
        ${proteinChart}
        <div class="tip-line" data-tip-for="p">点一下柱子看具体数字</div>
      </div>
      <div class="card">
        <h3>🏃 每天运动${weekly ? '（按周平均）' : ''} <span class="chg">虚线＝目标 ${g.exercise} 分钟</span></h3>
        ${exChart}
        <div class="legend"><span><i style="background:#4d6bfe"></i>力量训练</span><span><i style="background:#f08c2e"></i>其他运动</span></div>
        <div class="tip-line" data-tip-for="e">点一下柱子看具体数字</div>
      </div>
      <div class="card">
        <h3>🗓 最近两周运动打卡</h3>
        <div class="cal">${calHTML}</div>
        <div class="legend"><span>💪 做了力量训练</span><span>🚶 只做了其他运动</span></div>
      </div>
      <div class="card">
        <h3>🏋️ 运动项目统计 <span class="chg">${statRange ? '近' + keys.length + '天' : '全部'}</span></h3>
        ${projHTML}
      </div>
      ${bodyCard('💪 肌肉量', muscle, '公斤', true, '#4d6bfe')}
      ${bodyCard('💪 骨骼肌', skm, '公斤', true, '#4d6bfe')}
      ${bodyCard('💪 骨骼肌率', smr, '%', true, '#4d6bfe')}
      ${bodyCard('⚖️ 体重', weight, '公斤', null, '#7a5af8')}
      ${bodyCard('📉 体脂率', fat, '%', false, '#7a5af8')}
      ${!body.length ? '<div class="card"><h3>⚖️ 身体数据</h3><div class="empty">在聊天里发一张体脂秤截图，就会自动画出肌肉、体重的变化曲线。</div></div>' : ''}

      <div class="card">
        <div class="day-nav">
          <button data-day="-1">◀ 前一天</button>
          <b>${isToday ? '今天' : `${parseKey(viewDate).getMonth() + 1}月${parseKey(viewDate).getDate()}日`}的明细</b>
          <button data-day="1" ${isToday ? 'disabled style="visibility:hidden"' : ''}>后一天 ▶</button>
        </div>
        <div class="item-sub" style="margin-top:6px">蛋白质 ${round(t.protein)}/${g.protein} 克 · 热量 ${round(t.kcal)} 千卡 · 运动 ${round(t.exMin)} 分钟 · 步数 ${t.steps ? round(t.steps) : '-'} <button class="del-btn" data-edit-steps="1">改步数</button></div>
        <h3 style="margin-top:12px">🍽 吃了什么</h3>${foodsHTML}
        <h3 style="margin-top:12px">🏃 运动</h3>${exHTML}
      </div>

      ${body.length ? `<div class="card"><h3>📋 身体数据记录</h3>
        <table class="body-table">
          <tr><th>日期</th><th>体重kg</th><th>体脂%</th><th>肌肉kg</th><th>骨骼肌</th><th></th></tr>
          ${bodyRows}</table></div>` : ''}`;
  }

  // =====================================================================
  // 云端同步（私有 GitHub 仓库）
  // =====================================================================
  const SYNC_FILES = { data: 'health-data.json', chat: 'chat-history.json' };
  let syncTimer = null;
  let syncing = false;
  let syncAgain = false;
  let started = false; // 登录后才开始同步
  const syncOn = () => started && !!(secrets.ghToken && /^[\w.-]+\/[\w.-]+$/.test(secrets.ghRepo || ''));

  function setSyncStatus(state, text) {
    const el = $('#syncStatus');
    el.className = 'sync ' + state;
    el.textContent = { off: '', ing: '☁️…', ok: '☁️✓', err: '☁️✗' }[state] || '';
    el.title = text || '';
    const st = $('#syncText');
    if (st) st.textContent = text || '';
  }

  function scheduleSync(delay = 1500) {
    if (!syncOn()) return;
    clearTimeout(syncTimer);
    syncTimer = setTimeout(syncNow, delay);
  }

  const b64enc = (str) => {
    const bytes = new TextEncoder().encode(str);
    let bin = '';
    for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
    return btoa(bin);
  };
  const b64dec = (b64) => {
    const bin = atob(b64.replace(/\s/g, ''));
    return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
  };

  async function gh(path, opts = {}) {
    const res = await fetch(`https://api.github.com/repos/${secrets.ghRepo}/contents/${encodeURIComponent(path)}`, {
      cache: 'no-store',
      ...opts,
      headers: {
        Authorization: `Bearer ${secrets.ghToken}`,
        Accept: opts.accept || 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        ...(opts.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    return res;
  }

  async function ghRead(path) {
    const res = await gh(path);
    if (res.status === 404) return { sha: null, json: null };
    if (!res.ok) throw Object.assign(new Error(`读取失败 HTTP ${res.status}`), { status: res.status });
    const info = await res.json();
    let text;
    if (info.content && info.encoding === 'base64') {
      text = b64dec(info.content);
    } else { // 超过 1MB 的文件要用 raw 方式取
      const raw = await gh(path, { accept: 'application/vnd.github.raw+json' });
      text = await raw.text();
    }
    return { sha: info.sha, json: text ? JSON.parse(text) : null, text };
  }

  async function ghWrite(path, text, sha) {
    const res = await gh(path, {
      method: 'PUT',
      body: JSON.stringify({ message: `更新 ${path} ${dateKey()} ${timeStr()}`, content: b64enc(text), ...(sha ? { sha } : {}) }),
    });
    if (!res.ok) throw Object.assign(new Error(`保存失败 HTTP ${res.status}`), { status: res.status });
    return (await res.json()).content.sha;
  }

  const unionById = (a = [], b = []) => {
    const m = new Map();
    [...a, ...b].forEach((x) => { if (x && x.id && !deleted[x.id]) m.set(x.id, { ...m.get(x.id), ...x }); });
    return [...m.values()];
  };

  function mergeData(remote) {
    if (!remote) return;
    Object.assign(deleted, remote.deleted || {});
    // 个人资料：谁新用谁
    if ((remote.settingsUpdatedAt || 0) > (meta.settingsUpdatedAt || 0)) {
      settings = { ...DEFAULT_SETTINGS, ...remote.settings };
      meta.settingsUpdatedAt = remote.settingsUpdatedAt;
    }
    // 每天的记录：按 id 合并
    const allKeys = new Set([...Object.keys(days), ...Object.keys(remote.days || {})]);
    allKeys.forEach((k) => {
      const l = days[k] || emptyDay();
      const r = (remote.days || {})[k] || emptyDay();
      // 步数：谁改得晚用谁的（这样记错了能改小）；老数据没有时间就取大的
      let steps, stepsAt;
      if (l.stepsAt || r.stepsAt) {
        const w = (l.stepsAt || 0) >= (r.stepsAt || 0) ? l : r;
        steps = num(w.steps) || null; stepsAt = w.stepsAt;
      } else {
        steps = Math.max(num(l.steps), num(r.steps)) || null;
      }
      const timeSort = (a, b) => (a.time || '').localeCompare(b.time || '');
      days[k] = {
        foods: unionById(l.foods, r.foods).sort(timeSort),
        exercises: unionById(l.exercises, r.exercises).sort(timeSort),
        steps,
        ...(stepsAt ? { stepsAt } : {}),
      };
    });
    // 身体数据：按 id 合并，每天只保留最新一条
    const merged = unionById(body, remote.body);
    const byDate = {};
    merged.forEach((b) => { if (!byDate[b.date] || (b.time || '') >= (byDate[b.date].time || '')) byDate[b.date] = b; });
    body = Object.values(byDate).sort((a, b) => (a.date < b.date ? -1 : 1));
    // 记住的事：按 id 合并
    notes = unionById(notes, remote.notes).sort((a, b) => (a.ts || 0) - (b.ts || 0));
  }

  function mergeChat(remote) {
    if (!remote || !Array.isArray(remote.msgs)) return;
    if (Array.isArray(remote.convs)) convs = unionById(convs, remote.convs);
    const local = new Map(msgs.filter((m) => !deleted[m.id]).map((m) => [m.id, m]));
    remote.msgs.forEach((m) => { if (!local.has(m.id) && !deleted[m.id]) local.set(m.id, m); });
    const tsOf = (m) => m.ts || parseInt(String(m.id).slice(0, 8), 36) || 0;
    msgs = [...local.values()].sort((a, b) => tsOf(a) - tsOf(b)).slice(-MAX_MSGS);
    purgeOldConvs();
  }

  const dataPayload = () => JSON.stringify({
    version: 2, settings, settingsUpdatedAt: meta.settingsUpdatedAt, days, body, deleted, notes,
  });
  // 聊天记录上传时去掉图片，省空间
  const chatPayload = () => JSON.stringify({
    version: 3,
    convs,
    msgs: msgs.map(({ images, image, ...m }) => ({ ...m, imgCount: m.imgCount || (images || []).length || undefined })),
  });

  async function syncNow() {
    if (!syncOn()) { setSyncStatus('off'); return; }
    if (syncing) { syncAgain = true; return; }
    syncing = true;
    let chatChanged = false;
    setSyncStatus('ing', '正在同步…');
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const [rd, rc] = await Promise.all([ghRead(SYNC_FILES.data), ghRead(SYNC_FILES.chat)]);
          const sig = () => `${msgs.length}|${msgs[msgs.length - 1]?.id || ''}|${convs.length}`;
          const before = sig();
          mergeData(rd.json);
          mergeChat(rc.json);
          chatChanged = sig() !== before;
          persistAll();
          const d = dataPayload(), c = chatPayload();
          if (d !== rd.text) await ghWrite(SYNC_FILES.data, d, rd.sha);
          if (c !== rc.text) await ghWrite(SYNC_FILES.chat, c, rc.sha);
          break;
        } catch (e) {
          // 另一台设备刚好也在写：重新拉取合并再试
          if ((e.status === 409 || e.status === 422) && attempt < 2) continue;
          throw e;
        }
      }
      setSyncStatus('ok', `已同步 ${timeStr()}`);
      renderSummary();
      if (!$('#recordsView').classList.contains('hidden')) renderStats();
      else if (!busy && chatChanged) renderMessages({ keepScroll: true });
    } catch (e) {
      console.error(e);
      let msg = e.message;
      if (e.status === 401) msg = 'GitHub 令牌无效或过期';
      else if (e.status === 403 || e.status === 404) msg = '没有权限访问这个仓库（检查仓库名和令牌权限）';
      else if (e instanceof TypeError) msg = '网络不通，稍后会自动重试';
      setSyncStatus('err', `同步失败：${msg}`);
    } finally {
      syncing = false;
      if (syncAgain) { syncAgain = false; scheduleSync(500); }
    }
  }

  // =====================================================================
  // 设置
  // =====================================================================
  const dlg = $('#settingsDialog');
  const form = $('#settingsForm');

  function openSettings() {
    Object.keys(DEFAULT_SETTINGS).forEach((k) => { if (form.elements[k]) form.elements[k].value = settings[k] ?? ''; });
    Object.keys(DEFAULT_SECRETS).forEach((k) => { if (form.elements[k]) form.elements[k].value = secrets[k] ?? ''; });
    $('#syncText').textContent = syncOn() ? ($('#syncStatus').title || '') : '未开启';
    renderNotes();
    dlg.showModal();
  }

  function renderNotes() {
    const list = notes.filter((n) => !deleted[n.id]);
    $('#noteList').innerHTML = list.length
      ? list.map((n) => `<li><span>${esc(n.text)}</span><button type="button" data-note="${esc(n.id)}" aria-label="删掉这条">✕</button></li>`).join('')
      : '<li class="empty">（还没有）</li>';
  }
  $('#noteList').addEventListener('click', async (e) => {
    const id = e.target.closest('[data-note]')?.dataset.note;
    if (!id || !(await uiConfirm('大肥鱼以后不用再记这条了？', '不用记了'))) return;
    tombstone(id);
    notes = notes.filter((n) => n.id !== id);
    changed();
    renderNotes();
  });

  dlg.addEventListener('close', () => {
    if (dlg.returnValue !== 'save') return;
    const next = { ...settings };
    Object.keys(DEFAULT_SETTINGS).forEach((k) => {
      const el = form.elements[k];
      if (!el) return;
      const v = el.value.trim();
      next[k] = typeof DEFAULT_SETTINGS[k] === 'number' ? (v === '' ? DEFAULT_SETTINGS[k] : num(v)) : (v || (k === 'model' || k === 'baseUrl' ? DEFAULT_SETTINGS[k] : ''));
    });
    if (JSON.stringify(next) !== JSON.stringify(settings)) meta.settingsUpdatedAt = Date.now();
    settings = next;
    Object.keys(DEFAULT_SECRETS).forEach((k) => { if (form.elements[k]) secrets[k] = form.elements[k].value.trim(); });
    secrets.ghRepo = secrets.ghRepo.replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    persistAll();
    renderSummary();
    renderMessages();
    if (!$('#recordsView').classList.contains('hidden')) renderStats();
    if (syncOn()) syncNow(); else setSyncStatus('off');
  });

  $('#syncNowBtn').addEventListener('click', () => {
    secrets.ghToken = form.elements.ghToken.value.trim();
    secrets.ghRepo = form.elements.ghRepo.value.trim().replace(/^https?:\/\/github\.com\//, '').replace(/\.git$/, '').replace(/\/$/, '');
    save(KEYS.secrets, secrets);
    if (!syncOn()) { $('#syncText').textContent = '请先填写令牌和仓库（格式：用户名/仓库名）'; return; }
    syncNow();
  });

  $('#exportBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify({ version: 3, settings, settingsUpdatedAt: meta.settingsUpdatedAt, days, body, deleted, notes, convs, msgs }, null, 1)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `健康小助手备份-${dateKey()}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  });
  $('#importBtn').addEventListener('click', () => $('#importFile').click());
  $('#importFile').addEventListener('change', async (ev) => {
    const f = ev.target.files[0];
    ev.target.value = '';
    if (!f) return;
    try {
      const data = JSON.parse(await f.text());
      if (!data || !data.days) throw new Error('格式不对');
      if (!(await uiConfirm('导入的记录会和这台设备上的记录合并，确定吗？', '导入'))) return;
      mergeData({ ...data, settingsUpdatedAt: data.settingsUpdatedAt || Date.now() });
      mergeChat(data);
      changed();
      dlg.close();
      renderSummary(); renderMessages();
      uiAlert('导入成功');
    } catch (e) {
      uiAlert('导入失败：' + e.message);
    }
  });

  // =====================================================================
  // 语音
  // =====================================================================

  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  // 安卓 App 里网页语音识别基本用不了（要谷歌服务），直接用输入法键盘上的话筒更好，就不显示这个按钮了
  const inApp = /DafeiyuApp\//.test(navigator.userAgent) || !!(window.Capacitor?.isNativePlatform?.());
  if (SR && !inApp) {
    const mic = $('#micBtn');
    mic.classList.remove('hidden');
    let rec = null;
    mic.addEventListener('click', () => {
      if (rec) { rec.stop(); return; }
      rec = new SR();
      rec.lang = 'zh-CN';
      rec.interimResults = false;
      rec.onresult = (ev) => {
        const t = Array.from(ev.results).map((r) => r[0].transcript).join('');
        const input = $('#textInput');
        input.value = (input.value + t).trim();
        autoGrow();
      };
      const stop = () => { rec = null; mic.classList.remove('listening'); };
      rec.onend = stop;
      rec.onerror = (ev) => {
        stop();
        if (ev.error !== 'no-speech' && ev.error !== 'aborted') uiAlert('这台手机用不了这里的语音输入。\n可以点输入法键盘上的话筒按钮来说话，一样能把话变成字。');
      };
      mic.classList.add('listening');
      try { rec.start(); } catch { stop(); }
    });
  }

  // =====================================================================
  // 事件
  // =====================================================================
  function autoGrow() {
    const t = $('#textInput');
    t.style.height = 'auto';
    t.style.height = t.value ? Math.min(160, t.scrollHeight + 4) + 'px' : '';
  }

  // 视图：health=个人健康（固定一条记录对话）、records=统计、daily=其他问题的某个话题
  let view = 'health';
  function switchView(name) {
    view = name;
    const chat = name !== 'records';
    if (chat && name !== channel) { channel = name; pending = []; renderPreview(); }
    $('#chatView').classList.toggle('hidden', !chat);
    $('#composer').classList.toggle('hidden', !chat);
    $('#summary').classList.toggle('hidden', name !== 'health');
    $('#recordsView').classList.toggle('hidden', chat);
    $('#newChatTop').classList.toggle('hidden', name !== 'daily');
    const conv = convs.find((c) => c.id === meta.activeConv.daily);
    $('#viewTitle').textContent = name === 'health' ? '个人健康' : name === 'records' ? '统计' : (conv ? conv.title : '新对话');
    $('#viewSub').textContent = name === 'health' ? '记录饮食和运动，吃好、动好' : name === 'records' ? '蛋白质、运动和身体数据的变化' : '什么都可以问大肥鱼';
    $('#textInput').placeholder = name === 'daily' ? '想问大肥鱼什么？' : '吃了啥、练了啥…';
    document.body.dataset.tab = name;
    renderDrawer();
    if (chat) renderMessages(); else { viewDate = dateKey(); renderStats(); $('#recordsView').scrollTop = 0; }
  }
  const switchTab = switchView;

  // ---------------- 更新 ----------------
  // 网页更新：重新加载最新网页（App 加载的就是网页，所以一般只需这一步）
  // 安装包更新：只有 App 外壳本身换了才需要，会引导下载新的安装包
  const apkVersion = (() => {
    const m = navigator.userAgent.match(/DafeiyuApp\/(\d+)/);
    if (m) return +m[1];
    return window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform() ? 1 : 0;
  })();
  $('#verText').textContent = `版本 ${WEB_VERSION}${apkVersion ? ' · App ' + apkVersion : ''}`;
  function updateTip(text) { const t = $('#updateTip'); t.textContent = text; t.classList.toggle('hidden', !text); }
  async function fetchVersion() {
    const r = await fetch(`version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }
  async function checkUpdate(manual) {
    const btn = $('#checkUpdate');
    try {
      if (manual) { btn.disabled = true; btn.textContent = '正在检查…'; }
      const v = await fetchVersion();
      if (v.web && v.web !== WEB_VERSION) {
        if (!manual) {
          // 没在打字、没在等回复时直接换到新版（不然用户不点就一直用旧的）；同一个新版只自动试一次，免得反复刷新
          let tried = '';
          try { tried = sessionStorage.getItem('hz_auto_up') || ''; } catch { /* 不支持就算了 */ }
          const idle = !busy && !pending.length && !$('#textInput').value.trim() && !document.querySelector('dialog[open]') && !$('#drawer').classList.contains('open');
          if (idle && tried !== v.web) {
            try { sessionStorage.setItem('hz_auto_up', v.web); } catch { /* 同上 */ }
            if (sessionStorage.getItem('hz_auto_up') === v.web) {
              persistAll();
              location.replace(location.pathname + '?u=' + Date.now());
              return;
            }
          }
          btn.textContent = '有新版本，点我更新'; btn.classList.add('has-update'); showBanner('web', v); return;
        }
        updateTip('正在更新到 ' + v.web + '…');
        persistAll();
        location.replace(location.pathname + '?u=' + Date.now());
        return;
      }
      if (apkVersion && v.apk && apkVersion < v.apk) {
        if (!manual) { btn.textContent = '有新安装包'; btn.classList.add('has-update'); showBanner('apk', v); return; }
        if (await uiConfirm(`有新版安装包（App ${v.apk}），现在下载安装吗？\n会用手机浏览器下载，下载完点开安装即可，记录不会丢失。`, '下载')) location.href = v.apkUrl;
        return;
      }
      if (manual) updateTip('已经是最新版本 ' + WEB_VERSION);
    } catch (e) {
      if (manual) updateTip('检查更新失败，请检查网络后再试');
    } finally {
      if (manual) { btn.disabled = false; if (!btn.classList.contains('has-update')) btn.textContent = '检查更新'; }
    }
  }
  $('#checkUpdate').addEventListener('click', () => checkUpdate(true));
  // 页面顶部的更新提示条（不用去侧栏里找按钮）
  function showBanner(kind, v) {
    const b = $('#updateBanner');
    b.innerHTML = kind === 'web'
      ? '<span>大肥鱼有新版本啦</span><button data-up="web">点这里更新</button><button data-up="close" aria-label="关闭">✕</button>'
      : '<span>有新版 App 安装包</span><button data-up="apk">点这里下载</button><button data-up="close" aria-label="关闭">✕</button>';
    b.dataset.url = v.apkUrl || '';
    b.classList.remove('hidden');
  }
  $('#updateBanner').addEventListener('click', (e) => {
    const k = e.target.dataset.up;
    if (k === 'close') $('#updateBanner').classList.add('hidden');
    else if (k === 'web') checkUpdate(true);
    else if (k === 'apk') location.href = $('#updateBanner').dataset.url;
  });

  $('#menuBtn').addEventListener('click', openDrawer);
  $('#drawerMask').addEventListener('click', closeDrawer);
  document.querySelectorAll('.nav-item').forEach((b) => b.addEventListener('click', () => { closeDrawer(); switchView(b.dataset.view); }));
  $('#newChat').addEventListener('click', newConversation);
  $('#newChatTop').addEventListener('click', newConversation);
  $('#convList').addEventListener('click', (e) => {
    const del = e.target.closest('[data-del-conv]');
    if (del) { e.stopPropagation(); deleteConversation(del.dataset.delConv); return; }
    const item = e.target.closest('[data-conv]');
    if (item) openConversation(item.dataset.conv);
  });
  $('#openSettings').addEventListener('click', openSettings);
  // 设置按钮已隐藏：连续点 5 下左上角头像（3 秒内）打开设置
  let tapN = 0, tapT = 0;
  $('#brandWhale').addEventListener('click', () => {
    const now = Date.now();
    tapN = now - tapT < 3000 ? tapN + 1 : 1;
    tapT = tapN === 1 ? now : tapT;
    if (tapN >= 5) { tapN = 0; openSettings(); }
  });
  $('#syncStatus').addEventListener('click', () => syncOn() && syncNow());
  $('#sendBtn').addEventListener('click', () => send());
  // 点“发送”时不让输入框失去焦点：键盘不收起，页面也不会突然跳一下
  ['mousedown', 'pointerdown'].forEach((ev) => $('#sendBtn').addEventListener(ev, (e) => {
    if (document.activeElement === $('#textInput')) e.preventDefault();
  }));
  $('#messages').addEventListener('click', (e) => {
    // 重新发送
    const rid = e.target.closest('[data-retry]')?.dataset.retry;
    if (rid) {
      if (busy) return;
      const m = msgs.find((x) => x.id === rid);
      if (!m) return;
      const imgs = retryImgs.get(rid) || [];
      [rid, m.retryOf].forEach((id) => { if (id) tombstone(id); });
      msgs = msgs.filter((x) => x.id !== rid && x.id !== m.retryOf);
      retryImgs.delete(rid);
      if (m.retryImgCount && !imgs.length) {
        // 页面刷新过，原来的图片已经没了：把文字放回输入框，请用户重新选图再发
        const input = $('#textInput');
        if (m.retryText) { input.value = m.retryText; autoGrow(); }
        changed();
        renderMessages();
        uiAlert(`原来的${m.retryImgCount}张图片需要重新选一下。${m.retryText ? '\n文字已经放回输入框了，' : '\n'}点 📷 选好图片再点“发送”。`);
        return;
      }
      pending = imgs;
      renderPreview();
      send(m.retryText);
      return;
    }
    // 点图片放大
    const img = e.target.closest('img.thumb');
    if (img && !img.getAttribute('src').startsWith('img/')) {
      const lb = $('#lightbox');
      lb.querySelector('img').src = img.src;
      lb.classList.remove('hidden');
    }
  });
  $('#lightbox').addEventListener('click', () => $('#lightbox').classList.add('hidden'));
  $('#textInput').addEventListener('input', autoGrow);

  // 键盘弹出时：收起顶部进度，给聊天和输入框腾地方；键盘一收起就恢复显示。
  // 安卓上收起键盘后输入框仍是选中状态，所以不能看“有没有选中”，要看页面高度是不是被键盘占掉了一截
  const touchDevice = window.matchMedia('(pointer: coarse)').matches;
  const viewH = () => Math.round(window.visualViewport ? window.visualViewport.height : window.innerHeight);
  let fullH = 0;  // 没有键盘时的高度（同一屏幕宽度下见过的最大值）
  let fullW = 0;
  let kbTimer = 0;
  function setKeyboard(open) {
    if (document.body.classList.contains('kb-open') === open) return;
    const v = $('#chatView');
    const nearBottom = v.scrollHeight - v.scrollTop - v.clientHeight < 200;
    document.body.classList.toggle('kb-open', open);
    if (open || nearBottom) scrollBottom();
  }
  function fitViewport() {
    const h = viewH();
    if (window.innerWidth !== fullW) { fullW = window.innerWidth; fullH = 0; } // 横竖屏切换，重新量
    fullH = Math.max(fullH, h);
    // 有的浏览器键盘弹出时不缩短页面，这里按“看得见的高度”来定页面高度
    if (window.visualViewport) document.documentElement.style.setProperty('--app-h', h + 'px');
    const open = touchDevice && document.activeElement === $('#textInput') && fullH - h > 120;
    clearTimeout(kbTimer);
    if (open) { setKeyboard(true); window.scrollTo(0, 0); scrollBottom(); }
    else kbTimer = setTimeout(() => setKeyboard(false), 120); // 稍等一下，免得刚点“发送”时页面跳动、点偏
  }
  (window.visualViewport || window).addEventListener('resize', fitViewport);
  fitViewport();
  $('#textInput').addEventListener('focus', () => { if (touchDevice) setTimeout(() => { fitViewport(); scrollBottom(); }, 300); });
  $('#textInput').addEventListener('blur', () => setTimeout(fitViewport, 150));
  $('#textInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && window.matchMedia('(pointer: fine)').matches) {
      e.preventDefault();
      send();
    }
  });
  $('#textInput').addEventListener('paste', (e) => {
    const files = Array.from(e.clipboardData?.files || []);
    if (files.length) { e.preventDefault(); addFiles(files); }
  });
  $('#fileInput').addEventListener('change', (e) => { addFiles(Array.from(e.target.files)); e.target.value = ''; });
  $('#preview').addEventListener('click', (e) => {
    const i = e.target.dataset.rm;
    if (i != null) { pending.splice(+i, 1); renderPreview(); }
  });
  document.querySelectorAll('.chip').forEach((c) => c.addEventListener('click', () => send(c.dataset.say)));
  $('#summary').addEventListener('click', () => switchTab('records'));

  const showTip = (e) => {
    const tip = e.target.dataset?.tip;
    if (!tip) return;
    const line = $(`.tip-line[data-tip-for="${CSS.escape(e.target.dataset.chart)}"]`);
    if (line) { line.textContent = tip; line.classList.add('on'); }
  };
  $('#records').addEventListener('mouseover', showTip);
  $('#records').addEventListener('click', async (e) => {
    showTip(e);
    const d = e.target.dataset;
    if (d.range != null) { statRange = +d.range; renderStats(); return; }
    if (d.day) { viewDate = shiftDate(viewDate, +d.day); renderStats(); return; }
    const day = days[viewDate];
    if (d.delFood && day && await uiConfirm('删除这条饮食记录？', '删除')) {
      day.foods = day.foods.filter((f) => f.id !== d.delFood); tombstone(d.delFood);
    } else if (d.delEx && day && await uiConfirm('删除这条运动记录？', '删除')) {
      day.exercises = day.exercises.filter((x) => x.id !== d.delEx); tombstone(d.delEx);
    } else if (d.editSteps) {
      // 步数记错了：改成正确的数（填 0 就是清空）
      const v = await uiDialog({ text: `${md(viewDate)} 的步数改成多少？（填 0 就是清空）`, ok: '保存', cancel: '取消', input: String(round(num(days[viewDate]?.steps))) });
      if (v == null || !/^\d+$/.test(v.trim())) return;
      const dd = getDay(viewDate);
      dd.steps = num(v) > 0 ? round(v) : null;
      dd.stepsAt = Date.now();
    } else if (d.delBody && await uiConfirm('删除这条身体数据？', '删除')) {
      body = body.filter((b) => b.id !== d.delBody); tombstone(d.delBody);
    } else return;
    changed();
    renderStats();
    renderSummary();
  });

  // 回到页面时拉一下云端；过了零点刷新今日进度
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { renderSummary(); scheduleSync(300); if (started) setTimeout(() => checkUpdate(false), 1500); } });
  window.addEventListener('online', () => scheduleSync(300));
  setInterval(() => { renderSummary(); scheduleSync(0); }, 5 * 60 * 1000);
  setInterval(() => { if (started && !document.hidden) checkUpdate(false); }, 30 * 60 * 1000);

  $('#logoutBtn').addEventListener('click', async () => {
    if (await uiConfirm('退出登录？（记录不会删除）', '退出')) window.HZ_AUTH.logout();
  });

  // 启动：先登录
  window.HZ_AUTH.require().then((payload) => {
    // 登录配置里如果带了 Key / 同步令牌，自动填上
    if (payload) {
      ['apiKey', 'ghToken', 'ghRepo'].forEach((k) => { if (payload[k]) secrets[k] = payload[k]; });
      // 家人在电脑上预先准备好的个人资料
      // 只在这台设备第一次登录时用一次；时间记成最早，云端/设置里改过的资料不会被覆盖
      if (payload.settings && typeof payload.settings === 'object' && !meta.profileApplied && !meta.settingsUpdatedAt) {
        settings = { ...settings, ...payload.settings };
        meta.settingsUpdatedAt = Math.min(meta.settingsUpdatedAt || 1, 1);
        meta.profileApplied = true;
      }
      // 首次体测等基线数据（固定 id，重复登录不会重复添加）
      if (Array.isArray(payload.body)) {
        const ids = new Set(body.map((b) => b.id));
        payload.body.forEach((b) => { if (b && b.id && b.date && !ids.has(b.id) && !deleted[b.id]) body.push(b); });
        body.sort((a, c) => (a.date < c.date ? -1 : a.date > c.date ? 1 : (a.time || '').localeCompare(c.time || '')));
      }
    }
    started = true;
    migrateConvs();
    purgeOldConvs();
    switchView('health');
    setTimeout(() => checkUpdate(false), 3000);
    persistAll();
    renderSummary();
    renderMessages();
    if (syncOn()) syncNow(); else setSyncStatus('off');
    if (!secrets.apiKey) setTimeout(openSettings, 300);
  });
})();
