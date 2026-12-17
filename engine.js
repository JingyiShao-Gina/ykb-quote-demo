/* 游客邦询报价 MVP · 网上演示版引擎
   和本地版同一套规则：资源库查价、核价、预算检查、下单检查、补价、改价、版本。
   演示版不调用 AI：两个示例（埃及、纽约）按公司给的报价单整理；改需求用简单规则代替 AI。
   数据只存在打开它的浏览器里。 */
(function () {
  'use strict';
  var D = window.DEMO, KEY = 'ykbQuoteDemo.v2';
  var USAGE_CN = { quote_basis: '正式价', reference: '参考价', risk_note: '仅风险提示' };
  var PICK_CN = { low: '同等级里偏经济', mid: '同等级里位置好', high: '同等级里最好' };
  var UPGRADE_WORDS = ['阿布辛贝', '金字塔内部', '热气球', '游轮', '帆船', '努比亚'];
  var clone = function (o) { return JSON.parse(JSON.stringify(o)); };
  var ymd = function (d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
  var today = function () { return ymd(new Date()); };
  var addDays = function (n) { var d = new Date(); d.setDate(d.getDate() + n); return ymd(d); };
  var now = function () { return today() + ' ' + new Date().toTimeString().slice(0, 5); };
  var fmt = function (n) { return Number(n).toLocaleString('en-US'); };

  // ---------------- 存储（浏览器本地） ----------------
  var st;
  function fresh() { return { seq: 1, vseq: 1, inquiries: [], versions: [], extra: [], settings: clone(D.settings) }; }
  function load() { try { st = JSON.parse(localStorage.getItem(KEY)) || fresh(); } catch (e) { st = fresh(); } }
  function save() { localStorage.setItem(KEY, JSON.stringify(st)); }
  load();
  // 销售补的价会顶替原来那条待确认的价格
  function resources() { var gone = st.extra.map(function (r) { return r.replaces; }); return D.resources.filter(function (r) { return gone.indexOf(r.id) < 0; }).concat(st.extra); }
  // 满房：销售标记某家酒店在某个出发日期没房，查价时就跳过它
  function isFull(id, date) { return (st.full || []).some(function (f) { return f.id === id && f.date === date; }); }
  // 同等级里的高低按原来的档次排；补价只改价格，不会让它换档
  function rankOf(r) { var o = r.replaces ? D.resources.filter(function (x) { return x.id === r.replaces; })[0] : null; return o ? o.baseMax : r.baseMax; }
  function resById(id) { var all = resources(); return all.filter(function (x) { return x.id === id; })[0] || all.filter(function (x) { return x.replaces === id; })[0] || null; }
  function caseOf(dest) { return D.cases[dest] || D.cases['埃及']; }
  function findCase(text) { return Object.keys(D.cases).map(function (k) { return D.cases[k]; }).filter(function (c) { return new RegExp(c.match).test(text); })[0] || null; }

  // ---------------- 资源库 ----------------
  function search(dest, cat, city, level, kw, date, usableOnly) {
    if (usableOnly === undefined) usableOnly = true;
    return resources().filter(function (r) {
      if (dest && r.destination !== dest) return false;
      if (cat && r.category !== cat) return false;
      if (level && r.serviceLevel !== level) return false;
      if (city && !(r.city === city || r.city === '全程')) return false;
      if (kw && r.resourceName.indexOf(kw) < 0) return false;
      if (usableOnly) {
        if (!r.isActive || r.reviewStatus !== 'approved' || ['quote_basis', 'reference'].indexOf(r.usageLevel) < 0) return false;
        if (date && ((r.validFrom && r.validFrom > date) || (r.validTo && r.validTo < date))) return false;
        if (usableOnly === true && date && isFull(r.id, date)) return false;
      }
      return true;
    }).map(function (r) { var x = clone(r); x['价格类型'] = USAGE_CN[r.usageLevel] || r.usageLevel; return x; })
      .sort(function (a, b) { return (a.category + a.city).localeCompare(b.category + b.city) || a.baseMax - b.baseMax; });
  }
  function addPrice(r) {
    var id = Math.max.apply(null, [1000].concat(st.extra.map(function (x) { return x.id; }))) + 1;
    st.extra.push(Object.assign({ id: id, destination: '埃及', currency: 'CNY', source: 'sales_confirmed', usageLevel: 'quote_basis', confidence: 90,
      reviewStatus: 'approved', isActive: true, note: '销售核价回填', validFrom: today(), validTo: null, serviceLevel: null }, r, { baseMax: r.baseMax || r.baseMin }));
    return id;
  }
  // 改资源库里已有的一条：编号不变（满房标记、方案里的引用都还对得上），并记一笔改价记录
  function editRes(id, ch, why) {
    var r = resById(id), o = st.extra.filter(function (x) { return x.id === r.id; })[0], was = { price: priceText(r), from: r.validFrom || '', to: r.validTo || '', on: r.isActive, promo: r.promo || '' };
    if (!o) { o = Object.assign(clone(r), { replaces: r.id }); st.extra.push(o); }
    Object.assign(o, ch); if (o.usageLevel === 'quote_basis') o.buffered = false;
    var d = []; if (was.price !== priceText(o)) d.push(was.price + ' → ' + priceText(o));
    if (was.from !== (o.validFrom || '') || was.to !== (o.validTo || '')) d.push('有效期改成 ' + (o.validFrom || '不限') + ' ~ ' + (o.validTo || '长期'));
    if (was.on !== o.isActive) d.push(o.isActive ? '重新启用' : '停用');
    if ('promo' in ch && was.promo !== (o.promo || '')) d.push(o.promo ? '设为主推：' + o.promo : '取消主推');
    if (d.length) logRes(o.id, (why ? why + '：' : '') + d.join('；'));
    return o.id;
  }
  function priceText(r) { return (r.baseMin === r.baseMax ? '¥' + fmt(r.baseMax) : '¥' + fmt(r.baseMin) + '–' + fmt(r.baseMax)) + (r.usageLevel === 'reference' ? '（参考价）' : ''); }
  function logRes(id, text) { (st.log = st.log || []).push({ id: id, at: now(), text: text }); }
  // 还没成交的方案里，每档最新一版用到这条资源的
  function usedBy(id) {
    var out = []; st.inquiries.slice().reverse().forEach(function (q) { if (q.deal) return; var last = {};
      st.versions.forEach(function (v) { if (v.inquiry_id === q.id) last[v.tier] = v; });
      Object.keys(last).forEach(function (t) { var v = last[t]; if (v.quote.lines.some(function (l) { return l.resource && l.resource.id === id; })) out.push({ inquiry_id: q.id, version_id: v.id, label: v.sel.name + ' 第 ' + v.no + ' 版' }); }); });
    return out; }
  // 价格按类别算数量，所以单位是固定的
  var UNITS = { 酒店: '间/晚', 门票: '人', 体验: '人', 用车: '车/天', 导游: '天', 餐饮: '人/餐', 内陆交通: '车', 国际机票: '人', 签证: '人', 地接: '人', 杂项: '人' };
  // 销售录入 / 修改一条资源。有 id 是修改，没有是新增
  function saveRes(b) {
    var s = function (k) { return String(b[k] == null ? '' : b[k]).trim(); }, lo = Number(b.baseMin), hi = s('baseMax') ? Number(b.baseMax) : lo, isDate = function (x) { return /^\d{4}-\d{2}-\d{2}$/.test(x) && !isNaN(new Date(x)); };
    var cur = b.id ? resById(+b.id) : null, err = function (m) { throw new Error(m); };
    if (b.id && !cur) err('找不到这条资源，请刷新页面');
    if (!s('resourceName')) err('请填名称'); if (['quote_basis', 'reference'].indexOf(s('usageLevel')) < 0) err('请选正式价还是参考价');
    if (!(lo > 0) || lo % 1 || hi % 1) err('价格请填大于 0 的整数'); if (s('usageLevel') === 'quote_basis') hi = lo; if (!(hi >= lo)) err('最高价不能比最低价低'); if (hi > 1e6) err('价格太大了，请检查有没有多打 0');
    var from = s('validFrom') || null, to = s('validTo') || null; if ((from && !isDate(from)) || (to && !isDate(to))) err('有效期格式不对'); if (from && to && from > to) err('有效期的结束日期早于开始日期');
    var o = { resourceName: s('resourceName'), usageLevel: s('usageLevel'), baseMin: lo, baseMax: hi, validFrom: from, validTo: to, note: s('note'), promo: s('promo') || null }, key = cur || b;
    if (!cur) { o.destination = s('destination'); o.category = s('category'); o.city = s('city') || '全程'; o.serviceLevel = s('serviceLevel') || '标准'; o.unit = UNITS[o.category];
      if (!D.cases[o.destination]) err('请选目的地'); if (!o.unit) err('请选类别'); if (o.category === '酒店' && LEVELS.indexOf(o.serviceLevel) < 0) err('请选酒店等级'); if (o.category === '酒店' && o.city === '全程') err('请填酒店在哪个城市'); key = o; }
    else if (o.resourceName !== cur.resourceName && cur.category !== '酒店') { if (cur.source !== 'sales_confirmed') err('这一条系统按名称查找，名称不能改；可以改价格和有效期'); if (usedBy(cur.id).length) err('有方案正在用这一条，名称不能改；可以改价格和有效期'); }
    if (resources().some(function (r) { return (!cur || r.id !== cur.id) && r.isActive && r.destination === key.destination && r.category === key.category && r.city === key.city && (r.serviceLevel || '标准') === (key.serviceLevel || '标准') && clean(r.resourceName) === clean(o.resourceName) && !(r.validTo && from && r.validTo < from) && !(to && r.validFrom && to < r.validFrom); }))
      err('已经有一条同名的资源，有效期也重叠：请直接改那一条，或把两条的有效期错开');
    var id; if (cur) id = editRes(cur.id, o, s('reason')); else { id = addPrice(o); logRes(id, '销售录入：' + priceText(o)); }
    save(); return { id: id, affected: cur ? usedBy(id) : [] }; }
  // all：连满房的一起算，用来定「位置好」原本是哪一档；那家满房了就往上找，不往下降
  function pick(c, p, all) {
    if (p === 'mid' && all && all.length > c.length) { var by = function (a, b) { return rankOf(a) - rankOf(b); }, m = all.slice().sort(by)[Math.floor((all.length - 1) / 2)], up = c.slice().sort(by); return up.filter(function (x) { return rankOf(x) >= rankOf(m); })[0] || up[up.length - 1]; }
    c = c.slice().sort(function (a, b) { return rankOf(a) - rankOf(b); }); return p === 'low' ? c[0] : p === 'high' ? c[c.length - 1] : c[Math.floor((c.length - 1) / 2)]; }
  function priceItem(it, dest, date, s) {
    var cnt = it.count || 1, times = it.times || 1, qty = cnt * times;
    var c = search(dest, it.category, it.city, it.level, it.keyword, date);
    var basis = c.filter(function (x) { return x.usageLevel === 'quote_basis'; }), ref = c.filter(function (x) { return x.usageLevel === 'reference'; });
    var out = { label: it.label || it.keyword || ((it.city || '') + (it.level || '') + (it.category || '')), category: it.category || null, city: it.city || null, level: it.level || null, count: cnt, times: times, qty: qty };
    var all = it.category === '酒店' ? search(dest, it.category, it.city, it.level, it.keyword, date, 'withFull') : null;
    if (it.prefer_promo) { var pc = c.filter(function (x) { return x.promo; }); if (pc.length) { c = pc; basis = pc.filter(function (x) { return x.usageLevel === 'quote_basis'; }); ref = pc.filter(function (x) { return x.usageLevel === 'reference'; }); all = null; } } // 先看资源：同一档里主推的优先
    var hit, unit, status, how, pre = ref.filter(function (x) { return x.buffered; });
    if (pre.length) { // 同一档里既有正式价又有预算价：先按档次选，选中哪条就用哪条的状态
      hit = pick(c, it.pick || 'mid', all);
      if (hit.usageLevel === 'quote_basis') { basis = [hit]; } else if (!hit.buffered) { basis = []; ref = [hit]; } else {
        return Object.assign(out, { status: '参考价', unit_price: hit.baseMax, subtotal: hit.baseMax * qty, how: '预算价 ¥' + fmt(hit.baseMax) + '，已含缓冲，待供应商确认',
          resource: { id: hit.id, name: hit.resourceName, city: hit.city, unit: hit.unit, usage: hit['价格类型'], note: hit.note, baseMin: hit.baseMin, baseMax: hit.baseMax, promo: hit.promo || null } }); } }
    if (basis.length) { hit = pick(basis, it.pick || 'mid', basis.length > 1 ? all : null); unit = hit.baseMax; status = '已核价'; how = '资源库正式价'; }
    else if (ref.length) { hit = pick(ref, 'high'); unit = Math.ceil(hit.baseMax * (1 + s.reference_buffer_pct / 100)); status = '参考价'; how = '参考价区间 ¥' + hit.baseMin + '–' + hit.baseMax + '，取上限 + ' + s.reference_buffer_pct + '% 缓冲'; }
    else {
      var risks = search(dest, it.category, it.city, it.level, it.keyword, null, false), why = '资源库里没有这一项';
      if (risks.some(function (x) { return isFull(x.id, date); })) why = '这一档的酒店都满房了';
      else if (risks.length) { var r0 = risks[0], k = r0.reviewStatus !== 'approved' ? r0.reviewStatus : r0.usageLevel; why = { draft: '有记录但还没审核', risk_note: '只有风险提示，不能算价' }[k] || '有记录但已过期或停用'; }
      return Object.assign(out, { status: '待核价', unit_price: null, subtotal: null, resource: null, how: why + '，请销售向供应商询价' });
    }
    return Object.assign(out, { status: status, unit_price: unit, subtotal: unit * qty, how: how,
      resource: { id: hit.id, name: hit.resourceName, city: hit.city, unit: hit.unit, usage: hit['价格类型'], note: hit.note, baseMin: hit.baseMin, baseMax: hit.baseMax, promo: hit.promo || null } });
  }
  function profitOf(cost, pax, cfg) { return cfg.mode === 'ratio' ? Math.round(cost * cfg.value) : Math.round(cfg.value * pax); }
  function pricePlan(plan) {
    var s = Object.assign({}, st.settings, { profit: (st.settings.profit_by_dest || {})[plan.destination] || st.settings.profit }), pax = plan.pax, lines = plan.items.map(function (it) { return priceItem(it, plan.destination || '埃及', plan.date, s); });
    var missing = lines.filter(function (l) { return l.status === '待核价'; }), refs = lines.filter(function (l) { return l.status === '参考价'; });
    var known = lines.reduce(function (a, l) { return a + (l.subtotal || 0); }, 0);
    var res = { name: plan.name, tier: plan.tier, destination: plan.destination || '埃及', date: plan.date, pax: pax, departure: plan.departure || '', includes_flight: !!plan.includes_flight, includes_visa: plan.includes_visa !== false, days: plan.days, lines: lines,
      counts: { '已核价': lines.length - missing.length - refs.length, '参考价': refs.length, '待核价': missing.length },
      settings_used: { profit: s.profit, min_profit: s.min_profit, reference_buffer_pct: s.reference_buffer_pct, quote_valid_days: s.quote_valid_days },
      valid_until: addDays(s.quote_valid_days) };
    if (missing.length) res.missing = missing.map(function (l) { return l.label; });
    if (missing.length && known) { var fp = profitOf(known, pax, s.profit); if (s.min_profit.enabled !== false) fp = Math.max(fp, profitOf(known, pax, s.min_profit));
      res.from_per_head = Math.ceil((known + fp) / pax / s.round_per_head_to) * s.round_per_head_to; }
    if (missing.length) return Object.assign(res, { status: '待核价', cost_known: known, cost: null, price: null, per_head: null, message: '还有 ' + missing.length + ' 项待核价，不出正式总价；已核部分成本 ¥' + fmt(known) });
    var profit = profitOf(known, pax, s.profit);
    if (s.min_profit.enabled !== false) profit = Math.max(profit, profitOf(known, pax, s.min_profit));
    var per = Math.ceil((known + profit) / pax / s.round_per_head_to) * s.round_per_head_to, price = per * pax;
    return Object.assign(res, { status: refs.length ? '参考价' : '正式价', cost: known, profit: price - known, price: price, per_head: per, cost_per_head: Math.round(known / pax),
      message: refs.length ? '含参考价项目，整份标「参考价，以最终核价为准」' : '全部已核价' });
  }
  function checkBudget(q, budget, inclFlight) {
    var out = { budget_per_head: budget, budget_includes_flight: inclFlight, quote_includes_flight: q.includes_flight };
    if (q.per_head == null) return Object.assign(out, { result: '无法比较', reason: '报价还有待核价项，没有总价' });
    var per = q.per_head, note = '';
    if (inclFlight && !q.includes_flight) {
      var fl = search(q.destination, '国际机票', null, null, q.departure, q.date);
      if (!fl.length) return Object.assign(out, { result: '口径不一致', reason: '客户预算含机票、报价不含，资源库又没有这条航线的机票参考价，没法比较' });
      var add = Math.ceil(Math.max.apply(null, fl.map(function (x) { return x.baseMax; })) * (1 + st.settings.reference_buffer_pct / 100) / 10) * 10;
      per += add; note = '客户预算含机票、报价不含：按机票参考价上限加 ¥' + fmt(add) + '/人后再比较';
    } else if (q.includes_flight && !inclFlight) {
      var sub = q.lines.filter(function (l) { return l.category === '国际机票'; }).reduce(function (a, l) { return a + (l.subtotal || 0); }, 0), cut = Math.round(sub / q.pax);
      per -= cut; note = '报价含机票、客户预算不含：扣掉机票 ¥' + fmt(cut) + '/人后再比较';
    }
    var diff = per - budget;
    Object.assign(out, { compare_per_head: per, diff_per_head: diff, diff_total: diff * q.pax, align_note: note, result: diff > 0 ? '超预算' : '在预算内' });
    if (inclFlight == null) out.unknown = true;
    if (diff > 0) out.suggest = ['让 AI 出降成本改法，生成新版本后重新核价', '销售和客户沟通预算，或推荐 A 方案'];
    return out;
  }
  function checkOrder(q, b) {
    var m = st.settings.min_profit, rules = [];
    rules.push({ rule: '全部已核价', ok: q.status === '正式价', detail: '已核价 ' + q.counts['已核价'] + '，参考价 ' + q.counts['参考价'] + '，待核价 ' + q.counts['待核价'] });
    if (q.cost == null) rules.push({ rule: '不低于成本 + 最低利润', ok: false, detail: '还没有总价' });
    else {
      var floor = q.cost + (m.enabled !== false ? profitOf(q.cost, q.pax, m) : 0);
      rules.push({ rule: '不低于成本 + 最低利润', ok: q.price >= floor, detail: '对客价 ¥' + fmt(q.price) + '，底价 ¥' + fmt(floor) + '（最低利润：' + (m.mode === 'ratio' ? '按成本 ' + Math.round(m.value * 100) + '%' : '每人 ¥' + m.value) + '）' });
    }
    if (b) rules.push(b.result === '口径不一致' ? { rule: '预算口径一致', ok: false, detail: b.reason }
      : b.unknown ? { rule: '预算口径一致', ok: false, detail: '客户还没说预算含不含机票，先问清楚' } : { rule: '预算口径一致', ok: true, detail: b.align_note || '一致' });
    var ok = rules.every(function (r) { return r.ok; });
    return { can_order: ok, rules: rules, next: ok ? null : '不满足的项：补价（问供应商）或主管批准并记录原因' };
  }

  // ---------------- 方案 → 资源清单（数量由程序算） ----------------
  function nightHotels(route, nights, plan, ov) {
    var map = {}; (ov || []).forEach(function (o) { if (o.night) map[+o.night] = o; });
    var g = [];
    for (var n = 1; n <= nights; n++) {
      var city = route[n - 1].overnight, o = map[n] || {}, lvl = o.level || plan.hotel_level || '四星', p = o.pick || plan.hotel_pick || 'mid', last = g[g.length - 1];
      if (last && last[0] === city && last[1] === lvl && last[2] === p && last[4] === n - 1) last[4] = n; else g.push([city, lvl, p, n, n]);
    }
    return g;
  }
  function flightLabel(n) { return caseOf(n.destination).flight.replace('北京', n.departure_city || '北京'); }
  function buildItems(route, common, plan, n, ov) {
    var pax = +n.pax || 20, days = +n.days || route.length, nights = +n.nights || days - 1, rooms = Math.ceil(pax / 2), items = [], cs = caseOf(n.destination);
    nightHotels(route, nights, plan, ov).forEach(function (g) {
      var span = g[3] === g[4] ? '第' + g[3] + '晚' : '第' + g[3] + '–' + g[4] + '晚';
      if (g[0] === '游轮') items.push({ label: '尼罗河' + g[1] + '游轮 ' + span, category: '游轮', level: g[1], count: pax, times: g[4] - g[3] + 1, pick: g[2] });
      else items.push({ label: g[0] + g[1] + '酒店 ' + span, category: '酒店', city: g[0], level: g[1], count: rooms, times: g[4] - g[3] + 1, pick: g[2], prefer_promo: !!plan.prefer_promo });
    });
    var veh = plan.vehicle || '45 座旅游大巴', cars = Math.ceil(pax / (/中巴/.test(veh) ? 20 : 45)), kw = /豪华/.test(veh) ? '豪华大巴' : /中巴/.test(veh) ? '中巴' : '旅游大巴';
    items.push({ label: veh, category: '用车', keyword: kw, count: cars, times: days });
    items.push({ label: '中文导游', category: '导游', keyword: '中文导游', count: cars, times: days });
    if (plan.expert_guide) items.push({ label: cs.expert, category: '导游', keyword: '专业讲解', count: cars, times: 2 });
    (common.inland || []).forEach(function (k) { if (k.indexOf('阿布辛贝') < 0) items.push({ label: k, category: '内陆交通', keyword: k, count: /包车/.test(k) ? Math.ceil(pax / 45) : pax, times: 1 }); });
    (common.core_tickets || []).forEach(function (k) { if (!UPGRADE_WORDS.some(function (w) { return k.indexOf(w) >= 0; })) items.push({ label: k + '门票', category: '门票', keyword: k, count: pax, times: 1 }); });
    (plan.upgrades || []).filter(function (u, i, a) { return a.indexOf(u) === i; }).forEach(function (k) {
      if (k.indexOf('游轮') >= 0) return;
      items.push({ label: k, keyword: k, count: pax, times: 1 });
      if (k.indexOf('阿布辛贝') >= 0) items.push({ label: '阿斯旺—阿布辛贝 往返包车', category: '内陆交通', keyword: '阿布辛贝', count: Math.ceil(pax / 45), times: 1 });
    });
    var meals = plan.meals || {}, tot = Object.keys(meals).reduce(function (a, k) { return a + (+meals[k] || 0); }, 0);
    if (!tot) meals = { '标准团餐': (days - 1) * 2 };
    Object.keys(meals).forEach(function (k) { if (+meals[k] > 0) items.push({ label: k, category: '餐饮', keyword: k.replace('埃及', '').replace('餐厅', ''), count: pax, times: +meals[k] }); });
    if (n.visa_included !== false) items.push({ label: cs.visa.label, category: '签证', keyword: cs.visa.keyword, count: pax, times: 1 });
    if (n.flight_included) items.push({ label: flightLabel(n), category: '国际机票', keyword: n.departure_city || '北京', count: pax, times: 1 });
    cs.fixed.forEach(function (f) { items.push({ label: f.label, category: f.category, keyword: f.keyword, count: pax, times: f.per === 'pax_day' ? days : 1 }); });
    return items;
  }
  function planSummary(p) {
    var m = Object.keys(p.meals || {}).filter(function (k) { return +p.meals[k]; }).map(function (k) { return k + ' ' + p.meals[k] + ' 次'; }).join('、');
    return ['酒店：' + (p.hotel_note || p.hotel_level + '，' + (PICK_CN[p.hotel_pick] || '')), '用车：' + p.vehicle, '讲解：中文导游' + (p.expert_guide ? '、专业讲解' : ''),
      '升级体验：' + ((p.upgrades || []).join('、') || '不含（列为可选自费）'), '餐：' + (m || '标准团餐')];
  }
  function describeChanges(oldQ, newQ) {
    var a = {}, b = {}, out = [];
    oldQ.lines.forEach(function (l) { a[l.label] = l; }); newQ.lines.forEach(function (l) { b[l.label] = l; });
    Object.keys(b).forEach(function (k) { if (!a[k]) out.push('新增：' + k + '（' + b[k].status + '）'); });
    Object.keys(a).forEach(function (k) { if (!b[k]) out.push('去掉或拆分：' + k); });
    return out;
  }
  function applyRevision(plan, rev, oldOv) {
    var p = clone(plan);
    var ups = (p.upgrades || []).filter(function (u) { return !(rev.remove_upgrades || []).some(function (r) { return r && u.indexOf(r) >= 0; }); });
    var gone = (p.upgrades || []).filter(function (u) { return ups.indexOf(u) < 0; });
    p.upgrades = ups.concat((rev.add_upgrades || []).filter(function (u) { return u && ups.indexOf(u) < 0; }));
    var ex = (p.optional_extras || []).filter(function (x) { return !p.upgrades.some(function (u) { return same(x, u); }); });
    p.optional_extras = ex.concat(gone.filter(function (u) { return !ex.some(function (x) { return same(x, u); }); }));
    if (rev.meals) p.meals = rev.meals;
    ['hotel_level', 'hotel_pick', 'vehicle'].forEach(function (k) { if (rev[k]) p[k] = rev[k]; });
    var ov = {}; (oldOv || []).forEach(function (o) { ov[+o.night] = o; });
    if (rev.hotel_level || rev.hotel_pick) { ov = {}; delete p.hotel_note; }
    (rev.hotel_overrides || []).forEach(function (o) { ov[+o.night] = Object.assign({}, ov[+o.night] || {}, o); });
    return [p, Object.keys(ov).sort(function (a, b) { return a - b; }).map(function (k) { return ov[k]; })];
  }

  // 演示版：用规则代替 AI 理解修改要求
  var CN_NUM = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
  var LEVELS = ['三星', '四星', '五星'];
  // 修改要求里提到了这一项吗：去掉城市名和通用词后，有两个字对上就算
  function hit2(name, req) { var k = core(name).replace(/纽约|卢克索|尼罗河|阿斯旺|博物馆|街区|深度|讲解|神庙|体验/g, ' '); for (var i = 0; i < k.length - 1; i++) { var w = k.slice(i, i + 2); if (w.indexOf(' ') < 0 && req.indexOf(w) >= 0) return true; } return false; }
  function num(x) { if (/^\d+$/.test(x)) return +x; if (x === '十') return 10; if (x[0] === '十') return 10 + CN_NUM[x[1]]; return CN_NUM[x] || null; }
  function readFlight(t) { // 这句话说机票含不含：true / false / null
    if (!/机票|航班/.test(t)) return null;
    return /(不含|不用含|不包|不要|不用|去掉|取消|自己订|自己买|自订|自理|另计|另算)/.test(t) ? false : /(含|包|加上|加进|一起|帮.{0,3}(订|买)|算上|需要|要)/.test(t) ? true : null; }
  function readVisa(t) { if (!/签/.test(t)) return null; return /(不含|不用|不要|不包|去掉|取消|自理|自己办|另计|免签)/.test(t) ? false : /(含|包|要|需|代办|加)/.test(t) ? true : null; }
  // 把修改要求拆成一句一句认，认不出来的那句要说出来，不能假装改了
  function ruleRevise(sel, ov, req, n, route) {
    var rev = { patch: {} }, ch = [], dest = n.destination, nights = route.length - 1, cost = false;
    function one(t) {
      var hit = false, m, x, say = function (s) { ch.push(s); hit = true; };
      if (!/预算/.test(t) && (x = readFlight(t)) != null) {
        if (x === !!n.flight_included) say('提示：这一版本来就' + (x ? '含国际机票' : '不含国际机票，报价单上已写明机票另计'));
        else { rev.patch.flight_included = x; say(x ? '报价加上国际机票' : '去掉国际机票，机票另计'); } }
      if ((x = readVisa(t)) != null) { if (x === (n.visa_included !== false)) say('提示：这一版本来就' + (x ? '含' : '不含') + '签证'); else { rev.patch.visa_included = x; say(x ? '加上签证' : '去掉签证，客人自理'); } }
      var pax = null;
      if ((m = t.match(/(?:多|增加|加|多了)\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个|位|名)?\s*人/))) pax = n.pax + num(m[1]);
      else if ((m = t.match(/(?:少|减少|减|少了)\s*(\d+|[一二两三四五六七八九十]+)\s*(?:个|位|名)?\s*人/))) pax = n.pax - num(m[1]);
      else if ((m = t.match(/(\d+)\s*(?:个|位|名)?\s*人/)) && !/一间|单住|人均|每人/.test(t)) pax = +m[1];
      if (pax != null) { if (!(pax > 0)) say('提示：改完人数不对，请写清一共几个人'); else if (pax === n.pax) say('提示：这一版本来就是 ' + pax + ' 人'); else { rev.patch.pax = pax; say('人数：' + n.pax + ' → ' + pax + ' 人'); } }
      var D0 = route.length, to = null, drop = null;
      if ((m = t.match(/(?:去掉|不要|取消|删掉?)\s*第\s*([一二两三四五六七八九十\d]+)\s*天/))) { drop = num(m[1]); to = D0 - 1; }
      else if ((m = t.match(/(?:改成|改为|变成|缩短到|缩到|延长到|加到|减到|一共|总共)\s*([一二两三四五六七八九十\d]+)\s*天/))) to = num(m[1]);
      else if ((m = t.match(/(?:少|减少?|缩短|去掉|压缩)\s*(?:玩|了)?\s*([一二两三四五六七八九十\d]+)\s*天/))) to = D0 - num(m[1]);
      else if ((m = t.match(/(?:多|增加|加|延长)\s*(?:玩|了)?\s*([一二两三四五六七八九十\d]+)\s*天/))) to = D0 + num(m[1]);
      if (to != null) { if (to === D0) say('提示：这一版本来就是 ' + to + ' 天'); else { rev.days = to; if (drop) rev.drop_day = drop; hit = true; } }
      if (/餐|吃/.test(t) && !/忌口|清真|素/.test(t)) { var ml = clone(rev.meals || sel.meals || {}), std = +ml['标准团餐'] || 0, sp = (+ml['特色餐'] || 0) + (+ml['高档餐厅'] || 0);
        if (/降|便宜|省|去掉|不要|取消|全部?团餐/.test(t)) { if (sp) { rev.meals = { '标准团餐': std + sp, '特色餐': 0, '高档餐厅': 0 }; say('餐标：' + sp + ' 次特色餐改成标准团餐'); } else say('提示：这一版已经全是标准团餐，没法再降'); }
        else if (/好|高|升|提|加|换|多|特色|高档/.test(t)) { var k = /高档/.test(t) ? '高档餐厅' : '特色餐', cnt = Math.min(2, std);
          if (cnt) { ml['标准团餐'] = std - cnt; ml[k] = (+ml[k] || 0) + cnt; rev.meals = ml; say('餐标：' + cnt + ' 次标准团餐升级成' + k); } else say('提示：已经没有标准团餐可以升级'); } }
      var up = /好|升|高档|豪华|贵|五星/.test(t), down = /便宜|经济|降|省/.test(t);
      m = t.match(/第\s*([一二两三四五六七八九十\d]+)\s*晚/);
      if (m && (up || down)) {
        var night = num(m[1]);
        if (!night || night > nights) say('提示：这个方案只有 ' + nights + ' 晚，没有第 ' + night + ' 晚');
        else {
          var cur = (rev.hotel_overrides || []).concat(ov || []).filter(function (o) { return +o.night === night; })[0] || {}, lvl = cur.level || sel.hotel_level, pk = cur.pick || sel.hotel_pick;
          var o = /五星/.test(t) ? { night: night, level: '五星', pick: 'high' } : down ? { night: night, level: lvl, pick: 'low' }
            : pk !== 'high' && !/升.{0,2}档|升级/.test(t) ? { night: night, level: lvl, pick: 'high' } : { night: night, level: LEVELS[Math.min(2, LEVELS.indexOf(lvl) + 1)], pick: lvl === '五星' ? 'high' : 'mid' };
          rev.hotel_overrides = (rev.hotel_overrides || []).filter(function (z) { return z.night !== night; }).concat([o]); say('第' + night + '晚酒店：' + o.level + '，' + PICK_CN[o.pick]); }
      } else if (!m && /酒店|住/.test(t) && /[五四三]星/.test(t)) { rev.hotel_level = /五星/.test(t) ? '五星' : /四星/.test(t) ? '四星' : '三星'; say('整团酒店：' + sel.hotel_level + ' → ' + rev.hotel_level); }
      else if (!m && /酒店/.test(t) && (up || down)) {
        if (down) rev.hotel_pick = 'low'; else if (sel.hotel_pick === 'high' || /升.{0,2}档/.test(t)) { rev.hotel_level = LEVELS[Math.min(2, LEVELS.indexOf(sel.hotel_level) + 1)]; rev.hotel_pick = 'mid'; } else rev.hotel_pick = 'high';
        say('整团酒店：' + (rev.hotel_level || sel.hotel_level) + '，' + PICK_CN[rev.hotel_pick]); }
      if (/中巴/.test(t)) { rev.vehicle = '22 座中巴'; say('用车：' + sel.vehicle + ' → 22 座中巴'); }
      else if (/豪华/.test(t) && /车|巴/.test(t)) { rev.vehicle = '45 座豪华大巴'; say('用车：' + sel.vehicle + ' → 45 座豪华大巴'); }
      var del = /去掉|不要|取消|删/.test(t), add = /加|增|想去|安排/.test(t);
      if (del) (sel.upgrades || []).forEach(function (u) { if (hit2(u, t)) { (rev.remove_upgrades = rev.remove_upgrades || []).push(u); say('去掉升级体验：' + u); } });
      else if (add) search(dest, null, null, '升级').concat(search(dest, null, null, '自费')).forEach(function (r) {
        var nm = r.resourceName.replace(/（.*?）/g, ''); if ((r.category === '门票' || r.category === '体验') && hit2(nm, t) && (sel.upgrades || []).indexOf(nm) < 0 && (rev.add_upgrades || []).indexOf(nm) < 0) { (rev.add_upgrades = rev.add_upgrades || []).push(nm); say('加升级体验：' + nm); } });
      if (!hit && del && /体验|升级|景点|自费|项目|门票/.test(t)) { var pickU = /一项|一个|升级体验/.test(t) && (sel.upgrades || [])[0];
        if (pickU) { (rev.remove_upgrades = rev.remove_upgrades || []).push(pickU); say('去掉升级体验：' + pickU); } else say('提示：这一版里没有找到要去掉的项目（当前升级体验：' + ((sel.upgrades || []).join('、') || '无') + '）'); }
      if (!hit && !/不变|不动/.test(t) && /降|便宜|省钱|省点|控制|超预算|预算内|预算以内/.test(t)) { hit = true; if (!cost) { cost = true;
        rev.hotel_pick = 'low'; ch.push('整团酒店改成同等级里偏经济的');
        var best = null, bp = -1; (sel.upgrades || []).forEach(function (u) { var r = search(dest, null, null, null, u), p = r.length ? r[r.length - 1].baseMax : 0; if (p > bp) { bp = p; best = u; } });
        if (best) { rev.remove_upgrades = [best]; ch.push('去掉升级体验：' + best); } } }
      return hit;
    }
    var miss = [], parts = req.split(/[，,。；;！!\n]|然后|另外|并且|同时/).map(function (x) { return x.trim(); }).filter(function (x) { return x && !/^(其他|其它|别的|其余)?.{0,3}(不变|不动)$|^(谢谢|麻烦|辛苦|你好|您好)/.test(x); });
    parts.forEach(function (x) { if (!one(x)) miss.push(x); });
    if (miss.length && miss.length === parts.length && parts.length > 1 && one(req)) miss = [];
    if (!Object.keys(rev.patch).length) delete rev.patch;
    if (miss.length || !parts.length) ch.push('提示：没识别出「' + (miss.join('；') || req) + '」（演示版用规则代替 AI，正式版由 AI 理解）。可以试试：第三晚换好一点的酒店 / 少一天 / 机票也含上 / 提高餐标 / 人数改成 25 人 / 降低成本 / 用车换中巴');
    return [rev, ch];
  }

  // 加减天数：减的时候只去掉没有核心景点、也不换城市的那一天，后面的晚数往前挪
  function fitDays(route, core, sel, ov, target, dropDay) {
    route = clone(route); sel = clone(sel); ov = clone(ov || []); var ch = [];
    if (target > 14) throw new Error('演示版最多 14 天');
    function can(i) { return i > 0 && i < route.length - 1 && route[i].overnight === route[i - 1].overnight && !(route[i].spots || []).some(function (x) { return core.indexOf(x) >= 0; }); }
    function meals(d) { var m = sel.meals = Object.assign({}, sel.meals), left = d; if (left > 0) { m['标准团餐'] = (+m['标准团餐'] || 0) + left; return; }
      ['标准团餐', '特色餐', '高档餐厅'].forEach(function (k) { var t = Math.min(+m[k] || 0, -left); if (t > 0) { m[k] -= t; left += t; } }); }
    while (route.length > target) {
      var i = -1; if (dropDay) { i = dropDay - 1; dropDay = null; if (!can(i)) throw new Error('第 ' + (i + 1) + ' 天要赶路或有核心景点，不能直接去掉；可以写「少一天」，系统会挑能去掉的那天'); }
      else for (var k = route.length - 2; k > 0; k--) if (can(k)) { i = k; break; }
      if (i < 0) throw new Error('这条路线最少 ' + route.length + ' 天，再少就要去掉核心景点，请销售调整路线（可以用「手动出方案」）');
      ch.push('去掉第 ' + route[i].day + ' 天：' + route[i].title); route.splice(i, 1); meals(-2);
      ov = ov.filter(function (o) { return +o.night !== i + 1; }).map(function (o) { return +o.night > i + 1 ? Object.assign({}, o, { night: +o.night - 1 }) : o; });
      route.forEach(function (d, j) { d.day = j + 1; });
    }
    while (route.length < target) { var c = route[route.length - 2].overnight; route.splice(route.length - 1, 0, { day: 0, city: c, title: c + '自由活动', overnight: c, spots: [], free: ['自由活动'] });
      meals(2); route.forEach(function (d, j) { d.day = j + 1; }); ch.push('加一天：' + c + '自由活动'); }
    return { route: route, sel: sel, ov: ov, ch: ch };
  }
  // 路线里没有的城市，对应的升级和自费项目也去掉
  function onRoute(list, route, dest) { var cs = route.map(function (d) { return d.city; }).join(); return (list || []).filter(function (u) { var r = search(dest).filter(function (x) { return same(x.resourceName, u); })[0]; return !r || r.city === '全程' || cs.indexOf(r.city) >= 0; }); }

  // ---------------- 流程 ----------------
  function normDate(d) { if (!d) return null; var t = today(); while (d < t) d = (+d.slice(0, 4) + 1) + d.slice(4); return d; }
  var WX = [
    function (a) { return '您好，为了给您准确报价，想确认几点：' + a.map(function (x, i) { return (i + 1) + '. ' + x + '？'; }).join(''); },
    function (a) { return '您好～方案在做了，有几个信息麻烦您确认下，这几项会影响价格：\n' + a.map(function (x) { return '· ' + x; }).join('\n') + '\n您方便时回我就行，不着急，我先按常规情况出个草案给您看。'; },
    function (a) { return '打扰一下，报价前还差几个小细节：' + a.join('、') + '。您大概说一下就行，我这边好把价格算准。'; },
    function (a, d) { return '您好，' + d + '这个团我先帮您排了初步行程。要出准确报价，还需要您确认：\n' + a.map(function (x, i) { return (i + 1) + '）' + x; }).join('\n') + '\n确认后我马上把三个方案的报价发您。'; }
  ];
  var LV = { 三: '三星', 四: '四星', 五: '五星', 3: '三星', 4: '四星', 5: '五星' };
  var ASK = [['pax', '一共几个人'], ['date', '具体哪天出发'], ['flight_included', '报价是否含国际机票'], ['rooms', '房间如何分配'], ['budget_per_head', '每人预算是多少'], ['budget_includes_flight', '预算是否包含机票']];
  function readDate(t) {
    var m = t.match(/(\d{4})[-/.年]\s*(\d{1,2})[-/.月]\s*(\d{1,2})/), g; if (m) return m[1] + '-' + ('0' + m[2]).slice(-2) + '-' + ('0' + m[3]).slice(-2);
    g = t.match(/\d{1,2}\s*月\s*\d{1,2}(?!\d|\s*(?:[万天人晚个位名]|多人))\s*[日号]?|(?:^|[^\d.])\d{1,2}[./]\d{1,2}(?![\d.]|\s*万)/g); if (!g) return null;
    m = g[g.length - 1].match(/(\d{1,2})\s*[月/.]\s*(\d{1,2})/); if (+m[1] < 1 || +m[1] > 12 || +m[2] < 1 || +m[2] > 31) return null;
    return normDate(today().slice(0, 4) + '-' + ('0' + m[1]).slice(-2) + '-' + ('0' + m[2]).slice(-2)); }
  // 只说了大概时间：记下原话，查价时用一个代表日期，但不当成已确认的日期
  function readRough(t) {
    var m = t.match(/(\d{1,2}|十[一二]?|[一二三四五六七八九])\s*月\s*(初|上旬|中旬|中|下旬|底|末|份)?/), hol = { 春节: '02-10', 五一: '05-01', 端午: '06-10', 暑假: '07-20', 国庆: '10-01', 元旦: '01-01', 寒假: '01-25' }, k;
    for (k in hol) if (t.indexOf(k) >= 0) return { text: k, date: normDate(today().slice(0, 4) + '-' + hol[k]) };
    if (!m) return null; var mo = num(m[1]); if (!(mo >= 1 && mo <= 12)) return null;
    var d = /初|上旬/.test(m[2] || '') ? '05' : /下旬|底|末/.test(m[2] || '') ? '25' : '15';
    return { text: mo + '月' + (m[2] || ''), date: normDate(today().slice(0, 4) + '-' + ('0' + mo).slice(-2) + '-' + d) }; }
  function readCity(t) { var m = t.match(/([一-龥]{2,})\s*出发/); if (!m) return null; var w = m[1], big = ['哈尔滨', '石家庄', '呼和浩特', '乌鲁木齐', '连云港', '张家口', '秦皇岛'].filter(function (c) { return w.slice(-c.length) === c; })[0];
    w = big || w.slice(-2); return /旬|月|[号日]$|时候|准备|打算|什么|一起|统一|下午|早上|我们/.test(w) ? null : w; }
  function readText(t, n, isReply) { // 从一段话里读需求，没说到的不填
    var o = {}, m, ls = t.split(/[。，,；;\n]/), x;
    var bl = (t.match(/预算[^。；;\n]*/g) || []).pop() || '', bf = bl.match(/(不含|不包含|不包括|含|包含|包括)[^，,]{0,4}机票|机票[^，,]{0,4}(不含|不包|含|包)/);
    if ((m = t.match(isReply ? /(?:一共|总共|共|改成|变成)\s*(\d+)\s*(?:个|位|名)?\s*(?:人|客人|成人)/ : /(\d+)\s*(?:个|位|名)?\s*(?:多)?\s*(?:人|客人|成人)/))
      || (isReply && !n.pax && (m = t.match(/(\d+)\s*(?:个|位|名)?\s*(?:人|客人|成人)/)))) o.pax = +m[1];
    if ((m = t.match(/(?:^|[^第\d一二两三四五六七八九十])(\d{1,2}|[一二两三四五六七八九十]+)\s*天/))) o.days = num(m[1]);
    if ((x = readDate(t))) o.date = x; else if ((x = readRough(t))) { o.date_text = x.text; o.date_guess = x.date; }
    if ((m = t.match(/([三四五345])\s*星/))) o.hotel_level = LV[m[1]];
    ls.forEach(function (c) { if (/签/.test(c) && (x = readVisa(c)) != null) o.visa_included = x;
      if (/机票/.test(c) && !/预算/.test(c) && !(bf && bl.indexOf(c) >= 0) && (x = readFlight(c)) != null) o.flight_included = x; });
    if ((m = t.match(/[^。，,；;\n]*(两人一间|二人一间|单住|单间|大床|标间|双人间|几间|\d+\s*间)[^。，,；;\n]*/g))) o.rooms = m.pop().trim();
    if ((m = t.match(/预算[^0-9]{0,8}(\d[\d,.]*)\s*(万|千)?/) || t.match(/(?:每人|人均)[^0-9]{0,6}(\d[\d,.]*)\s*(万|千)?/))) {
      var bv = parseFloat(m[1].replace(/,/g, '')) * (m[2] === '万' ? 10000 : m[2] === '千' ? 1000 : 1), all = /总预算|预算(一共|总共|总计|合计)/.test(t) && !/每人|人均/.test(bl), px = o.pax || n.pax;
      if (all) bv = px ? bv / px : 0; if (bv >= 100) o.budget_per_head = Math.round(bv); }
    if (bf) o.budget_includes_flight = !/不/.test(bf[0]);
    if (!isReply && (x = readCity(t))) o.departure_city = x;
    return o; }
  function knownOf(n) {
    var o = [], p = function (k, v) { if (v != null && v !== '') o.push(k + '：' + v); };
    p('目的地', n.destination); p('出发地', n.departure_city); p('出发时间', n.date || n.date_text); p('人数', n.pax ? n.pax + ' 人' : null); if (n.days_said !== false) p('天数', n.days + ' 天 ' + n.nights + ' 晚'); p('酒店', n.hotel_level);
    if (n.visa_included != null) p('签证', n.visa_included ? '含' : '不含'); if (n.flight_included != null) p('国际机票', n.flight_included ? '含' : '不含'); p('房间', n.rooms);
    if (n.budget_per_head) p('预算', '每人 ¥' + fmt(n.budget_per_head) + (n.budget_includes_flight == null ? '' : n.budget_includes_flight ? '（含机票）' : '（不含机票）')); p('偏好', n.preference); return o; }
  function askOf(n) { return ASK.filter(function (a) { return n[a[0]] == null || n[a[0]] === ''; }).map(function (a) { return a[1]; }); }
  // 报价不含机票、预算又没特别说明时，预算按不含机票算
  function settle(n) { if (n.budget_per_head && n.budget_includes_flight == null && n.flight_included === false) n.budget_includes_flight = false; return n; }
  function assumptions(n) {
    n = clone(n); var notes = [];
    if (!n.pax) { n.pax = 20; notes.push('人数未定，先按 20 人算'); }
    if (!n.date) { n.date = n.date_guess || normDate('2026-09-15'); n.draft = true; notes.push('出发日期未定' + (n.date_text ? '（客户说' + n.date_text + '）' : '') + '：只出草案，先按 ' + n.date + ' 查价'); }
    if (n.days_said === false) notes.push('天数未说明：先按 ' + n.days + ' 天算');
    if (!n.hotel_level) { n.hotel_level = '四星'; notes.push('酒店等级未说明：先按四星算'); }
    if (n.flight_included == null) { n.flight_included = false; notes.push('机票未说明：先按不含国际机票报，写明「机票另计」'); }
    if (!n.rooms) notes.push('房间未说明：先按 ' + Math.ceil(n.pax / 2) + ' 间双人间算，单房差另计');
    if (n.visa_included == null) { n.visa_included = true; notes.push('签证未说明：先按含签证算'); }
    if (n.budget_per_head && n.budget_includes_flight == null) notes.push('预算没说含不含机票：先按不含比较');
    n.assumptions = notes; return n;
  }
  // 一个版本自己的需求、路线：改过人数、天数、机票、签证的，以这一版为准
  function ctx(v) {
    var q = inq(v.inquiry_id), route = v.route || q.route, n = Object.assign({}, q.needs, v.np || {}); n.days = route.length; n.nights = n.days - 1; if (v.route) n.days_said = true;
    return { q: q, n: assumptions(n), route: route, common: q.common, x: { np: v.np || null, route: v.route || null } }; }
  // 出完方案后需求又改了：'price' 重新核价就行；'plan' 要重新出方案
  function staleOf(v) {
    var c = ctx(v), q = v.quote, b = c.q.base; if (b && ['destination', 'days', 'hotel_level'].some(function (k) { return (b[k] || null) !== (c.q.needs[k] || null); })) return 'plan';
    return q.date !== c.n.date || q.pax !== c.n.pax || !!q.draft !== !!c.n.draft || q.includes_flight !== !!c.n.flight_included || (q.includes_visa != null && q.includes_visa !== (c.n.visa_included !== false)) ? 'price' : null; }
  function fullHotels(v) { var seen = {}; return v.quote.lines.filter(function (l) { return l.resource && isFull(l.resource.id, v.quote.date) && !seen[l.resource.id] && (seen[l.resource.id] = 1); }).map(function (l) { return clean(l.resource.name); }); }
  function inq(id) { return st.inquiries.filter(function (q) { return q.id === id; })[0]; }
  function ver(id) { return st.versions.filter(function (v) { return v.id === id; })[0]; }
  function core(x) { return String(x || '').replace(/（.*?）|\(.*?\)/g, '').trim(); }
  function same(a, b) { a = core(a); b = core(b); return a === b || a.indexOf(b) >= 0 || b.indexOf(a) >= 0; }
  function spreadExtras(sels) {
    var all = [];
    ['A', 'B', 'C'].forEach(function (t) { ((sels[t] || {}).upgrades || []).forEach(function (u) { if (!all.some(function (x) { return same(x, u); })) all.push(u); }); });
    Object.keys(sels).forEach(function (t) { var s = sels[t], mine = s.upgrades || [];
      var add = all.filter(function (u) { return !mine.some(function (x) { return same(x, u); }); });
      var old = (s.optional_extras || []).filter(function (x) { return !add.concat(mine).some(function (u) { return same(x, u); }); });
      s.optional_extras = add.concat(old); });
  }
  function extraPrices(extras, q, dest) {
    var su = q.settings_used || {}, pr = su.profit || {}, buf = (su.reference_buffer_pct || 0) / 100, ratio = q.price && q.cost ? q.price / q.cost : pr.mode === 'ratio' ? 1 + (pr.value || 0) : 1, pax = q.pax || 20;
    var cat = search(dest);
    return (extras || []).map(function (x) { var c = core(x);
      if (c.indexOf('游轮') >= 0) return { name: c, per_head: null, status: '另行核价', note: '要把一段改成游轮住宿，整团重新核价' };
      var hit = cat.filter(function (r) { return (r.category === '体验' || r.category === '门票') && r.unit === '人' && same(r.resourceName, c); })[0];
      if (!hit) return { name: c, per_head: null, status: '待核价', note: '资源库没有价格' };
      var ref = hit.usageLevel === 'reference', base = ref ? hit.baseMax * (1 + buf) : hit.baseMin;
      if (c.indexOf('阿布辛贝') >= 0) { var car = cat.filter(function (r) { return r.category === '内陆交通' && r.resourceName.indexOf('阿布辛贝') >= 0; })[0]; if (car) base += car.baseMax * Math.ceil(pax / 45) / pax; }
      return { name: c, per_head: Math.ceil(base * ratio / 10) * 10, status: ref ? '参考价' : '已核价', note: hit.note || '' };
    });
  }
  function defaultPlans(n, stays) {
    var days = +n.days || 8, nights = +n.nights || days - 1, seq = [], m, re = /([\u4e00-\u9fa5]+)\s*(\d+)/g;
    if (stays) { while ((m = re.exec(stays))) for (var k = 0; k < +m[2]; k++) seq.push(m[1]);
      if (seq.length !== nights) throw new Error('住宿一共 ' + seq.length + ' 晚，需求是 ' + nights + ' 晚，请改一下'); }
    else seq = caseOf(n.destination).route.map(function (d) { return d.overnight; }).filter(function (x) { return x !== '返程'; }).slice(0, nights);
    var route = [];
    for (var i = 0; i < days; i++) { var o = i < nights ? seq[i] : '返程', pv = i > 0 && i <= nights ? seq[i - 1] : null;
      var moved = pv && pv !== o && o !== '返程';
      route.push({ day: i + 1, city: moved ? pv + '—' + o : (o === '返程' ? seq[nights - 1] : o), title: o === '返程' ? '返程' : (moved ? pv + '—' + o : o + '游览'), overnight: o }); }
    var cat = search(n.destination), cities = seq.filter(function (c, i) { return seq.indexOf(c) === i; }), inland = [];
    inland = caseOf(n.destination).common.inland.slice();
    for (i = 1; i < seq.length; i++) if (seq[i] !== seq[i - 1]) { var h = cat.filter(function (r) { return r.category === '内陆交通' && r.resourceName.indexOf(seq[i - 1]) >= 0 && r.resourceName.indexOf(seq[i]) >= 0 && r.resourceName.indexOf('包车') < 0; })[0];
      if (h && inland.indexOf(core(h.resourceName)) < 0) inland.push(core(h.resourceName)); }
    var tick = cat.filter(function (r) { return r.category === '门票' && r.serviceLevel === '核心' && cities.indexOf(r.city) >= 0; }).map(function (r) { return core(r.resourceName); });
    var ups = cat.filter(function (r) { return r.serviceLevel === '升级' && r.unit === '人' && cities.indexOf(r.city) >= 0; }).sort(function (a, b) { return (a.category !== '门票') - (b.category !== '门票'); }).map(function (r) { return core(r.resourceName); });
    var own = cat.filter(function (r) { return r.serviceLevel === '自费'; }).map(function (r) { return core(r.resourceName); });
    var ml = 2 * (days - 1), lvl = n.hotel_level || '四星', up = { '四星': '五星', '三星': '四星' }[lvl] || lvl;
    return [route, { inland: inland, core_tickets: tick }, {
      A: { tier: 'A', hotel_level: lvl, hotel_pick: 'low', vehicle: '22 座中巴', expert_guide: false, upgrades: [], meals: { '标准团餐': ml }, optional_extras: own.slice() },
      B: { tier: 'B', hotel_level: lvl, hotel_pick: 'mid', vehicle: '45 座旅游大巴', expert_guide: false, upgrades: ups.slice(0, 2), meals: { '标准团餐': ml - 2, '特色餐': 2 }, optional_extras: own.slice() },
      C: { tier: 'C', hotel_level: up, hotel_pick: 'high', vehicle: '45 座豪华大巴', expert_guide: true, upgrades: ups.slice(0, 3), meals: { '标准团餐': ml - 6, '特色餐': 3, '高档餐厅': 3 }, optional_extras: own.slice() } }];
  }
  function priceSel(n, tier, sel, ov, route, common) {
    var plan = { name: sel.name, tier: tier, destination: n.destination || '埃及', date: n.date, pax: n.pax, days: route.length, departure: n.departure_city || '北京', includes_flight: !!n.flight_included, includes_visa: n.visa_included !== false, items: buildItems(route, common, sel, n, ov) };
    var q = pricePlan(plan), b = n.budget_per_head ? checkBudget(q, +n.budget_per_head, n.budget_includes_flight) : null;
    q.draft = !!n.draft; q.assumptions = n.assumptions || []; q.optional = extraPrices(onRoute(sel.optional_extras, route, n.destination), q, n.destination); return [q, b];
  }
  function addVersion(iid, tier, parent, kind, req, ch, sel, ov, q, b, x) {
    var no = st.versions.filter(function (v) { return v.inquiry_id === iid && v.tier === tier; }).length + 1;
    var v = { id: st.vseq++, inquiry_id: iid, tier: tier, no: no, parent_id: parent, kind: kind, request: req, changes: ch, sel: sel, overrides: ov, quote: q, budget: b, created: now(), np: (x || {}).np || null, route: (x || {}).route || null };
    st.versions.push(v); save(); return v.id;
  }
  function full(id) { var q = clone(inq(id)); q.versions = st.versions.filter(function (v) { return v.inquiry_id === id; }).sort(function (a, b) { return a.tier.localeCompare(b.tier) || a.no - b.no; }); q.versions.forEach(function (v) { v.stale = staleOf(v); v.full = fullHotels(v); });
    if (q.needs && q.extract) { q.extract.known = knownOf(q.needs); q.clarity = clarity(q); var pc = findCase(q.needs.destination || ''); q.promos = pc ? promos(pc.key) : []; } return q; }
  var KEY_NEEDS = [['destination', '目的地'], ['pax', '人数'], ['date', '出发日期'], ['days', '天数'], ['hotel_level', '酒店等级'], ['flight_included', '含不含机票'], ['rooms', '房间分配'], ['budget_per_head', '预算'], ['budget_includes_flight', '预算含不含机票']];
  // 需求清晰度：影响价格的 9 项明确了几项；追问到第几轮；超过设定轮数就建议按默认出方案
  function clarity(q) {
    var n = q.needs || {}, ex = q.extract || {}, ans = n.ask_answers || {}, man = {}; ASK.forEach(function (a) { if (ans[a[1]]) man[a[0]] = 1; });
    var miss = KEY_NEEDS.filter(function (k) { return !man[k[0]] && (n[k[0]] == null || n[k[0]] === '' || (k[0] === 'days' && n.days_said === false)); }).map(function (k) { return k[1]; });
    var mx = st.settings.max_ask_rounds || 3, rs = ex.rounds || [];
    return { done: KEY_NEEDS.length - miss.length, total: KEY_NEEDS.length, missing: miss, round: rs.length + 1, max_rounds: mx, rounds: rs, enough: rs.length >= mx || !(ex.ask || []).filter(function (a) { return !ans[a]; }).length }; }
  // 主推 / 促销资源：追问时顺带推荐，客户感兴趣的加进方案
  function promos(dest) { return search(dest, null, null, null, null, null).filter(function (r) { return r.promo; }).map(function (r) { return { id: r.id, name: core(r.resourceName), category: r.category, city: r.city, level: r.serviceLevel, unit: r.unit, price: r.baseMin === r.baseMax ? r.baseMin : null, promo: r.promo }; }); }
  var MODE_CN = { plan_first: '先出方案再匹配资源', resource_first: '先看资源再出方案' }, NM = { A: 'A 基础版', B: 'B 推荐版', C: 'C 升级版' };
  function addPromos(sels, n, route) {
    var pk = n.promo_pick || [], out = []; if (!pk.length) return out;
    var rows = search(n.destination, null, null, null, null, null).filter(function (r) { return r.promo && pk.some(function (x) { return same(r.resourceName, x); }); });
    var ups = onRoute(rows.filter(function (r) { return r.category === '体验' || r.category === '门票'; }).map(function (r) { return core(r.resourceName); }), route, n.destination);
    ['B', 'C'].forEach(function (t) { var s = sels[t]; s.upgrades = (s.upgrades || []).concat(ups.filter(function (u) { return !(s.upgrades || []).some(function (x) { return same(u, x); }); })); });
    if (ups.length) out.push('主推：' + ups.join('、') + ' 加进了 B、C，A 列为可选自费');
    var hs = rows.filter(function (r) { return r.category === '酒店'; });
    if (hs.length) { Object.keys(sels).forEach(function (t) { sels[t].prefer_promo = true; }); out.push('主推：同一档酒店优先用 ' + hs.map(function (r) { return core(r.resourceName); }).join('、')); }
    return out; }
  // 先看资源再出方案：方案里资源库查不到价的，换成库里有价的；同一档里主推的优先
  function fitResources(n, route, common, sels) {
    var notes = [];
    ['A', 'B', 'C'].forEach(function (t) {
      var s = sels[t]; s.prefer_promo = true; var q = priceSel(n, t, s, s.overrides || [], route, common)[0], ov = {};
      (s.overrides || []).forEach(function (o) { ov[+o.night] = o; });
      q.lines.forEach(function (l) {
        if (l.status !== '待核价') return;
        if (l.category === '酒店') {
          var li = LEVELS.indexOf(l.level), have = LEVELS.filter(function (x) { return x !== l.level && search(n.destination, '酒店', l.city, x, null, null).some(function (r) { return r.city === l.city; }); });
          var key = function (x) { var i = LEVELS.indexOf(x); return (i > li ? 10 : 0) + Math.abs(i - li); }; have.sort(function (a, b) { return key(a) - key(b); });
          var m = l.label.match(/第(\d+)(?:–(\d+))?晚/);
          if (have.length && m) { var down = LEVELS.indexOf(have[0]) < li;
            for (var k = +m[1]; k <= +(m[2] || m[1]); k++) ov[k] = Object.assign({}, ov[k] || {}, { night: k, level: have[0], pick: down ? 'high' : 'low' });
            notes.push('资源：' + NM[t] + ' 资源库没有' + l.city + l.level + '的价格，' + m[0] + '改住' + have[0] + '里' + (down ? '最好' : '最经济') + '的一家'); return; } }
        var hit = (s.upgrades || []).filter(function (u) { return same(u, l.label); })[0];
        if (hit) { s.upgrades = s.upgrades.filter(function (u) { return u !== hit; });
          var alt = search(n.destination, null, null, '升级', null, null).filter(function (r) { return r.unit === '人' && onRoute([core(r.resourceName)], route, n.destination).length && !s.upgrades.some(function (u) { return same(r.resourceName, u); }); }).map(function (r) { return core(r.resourceName); })[0];
          if (alt) s.upgrades.push(alt); notes.push('资源：' + NM[t] + ' 资源库没有「' + hit + '」的价格，' + (alt ? '换成「' + alt + '」' : '先去掉')); return; }
        notes.push('资源：' + NM[t] + '「' + l.label + '」资源库里没有能替换的，仍需销售核价'); });
      s.overrides = Object.keys(ov).map(Number).sort(function (a, b) { return a - b; }).map(function (k) { return ov[k]; }); });
    return notes; }
  function readyPlans(q) {
    var miss = [['destination', '目的地'], ['pax', '人数']].filter(function (k) { return !(q.needs || {})[k[0]]; }).map(function (k) { return k[1]; });
    if (miss.length) throw new Error('还不能出方案：缺' + miss.join('、') + '，请先问客户（或在「核对 / 修改 AI 提取的信息」里填上）');
    var dc = findCase(q.needs.destination); if (!dc) throw new Error('演示版只有「' + Object.keys(D.cases).join('」「') + '」的价格，目的地请改成其中一个'); q.needs.destination = dc.key; }
  // 出三档并核价，不保存
  function buildPlans(q, manual, mode) {
    var n = assumptions(q.needs), route, common, sels = {}, model;
    if (manual) { var dp = defaultPlans(n, manual.stays); route = dp[0]; common = dp[1]; sels = dp[2]; model = '手动模板（未用 AI）'; }
    else { var cs = caseOf(n.destination); common = clone(cs.common); model = '按公司样例报价整理';
      ['A', 'B', 'C'].forEach(function (t) {
        var f = fitDays(cs.route, cs.common.core_tickets, cs.sels[t], cs.sels[t].overrides, n.days), s = sels[t] = f.sel; s.overrides = f.ov; route = f.route; s.upgrades = onRoute(s.upgrades, f.route, n.destination);
        if (n.hotel_level !== '四星') { s.hotel_level = t === 'C' ? LEVELS[Math.min(2, LEVELS.indexOf(n.hotel_level) + 1)] : n.hotel_level; s.overrides = []; delete s.hotel_note; } }); }
    spreadExtras(sels); var notes = addPromos(sels, n, route);
    if (mode === 'resource_first') notes = notes.concat(fitResources(n, route, common, sels));
    spreadExtras(sels); var res = {};
    ['A', 'B', 'C'].forEach(function (t) { var s = sels[t]; s.name = s.name || NM[t]; s.highlights = planSummary(s); res[t] = priceSel(n, t, s, s.overrides || [], route, common); });
    return { route: route, common: common, sels: sels, res: res, notes: notes, model: model }; }

  var KIND_CN = { price: '请销售核价', order: '下单申请' };
  function closeReq(iid, kind, result) {
    (inq(iid).todo || []).forEach(function (t) { if (t.status === 'open' && t.kind === kind) { t.status = 'done'; t.result = result; t.done_at = now(); } });
    save();
  }
  var API = {
    list: function () { return st.inquiries.slice().reverse().map(function (q) { return { id: q.id, raw: q.raw, created: q.created, deal: !!q.deal, has_plans: !!q.route, todo: (q.todo || []).filter(function (t) { return t.status === 'open'; }).map(function (t) { return t.kind_cn; }) }; }); },
    get: function (id) { return full(id); },
    editRaw: function (id, raw) {
      raw = String(raw || '').trim(); if (!raw) throw new Error('询价内容不能为空');
      var q = inq(id), f = API.create(raw), nq = inq(f.id), keep = (q.needs || {}).ask_answers, reps = (q.replies || []).slice();
      st.inquiries = st.inquiries.filter(function (x) { return x !== nq; }); st.seq--;
      q.raw = raw; q.needs = nq.needs; q.extract = nq.extract; q.replies = []; if (keep) q.needs.ask_answers = keep;
      reps.forEach(function (r) { API.reply(id, r); }); save(); return full(id);
    },
    create: function (raw) {
      var c = findCase(raw); if (!c) throw new Error('演示版只有「' + Object.keys(D.cases).join('」「') + '」两个示例的价格，请写清是哪个目的地');
      var got = readText(raw, {}), n = Object.assign({ destination: c.key, departure_city: null, date: null, date_text: null, pax: null, days: 8, nights: 7, hotel_level: null, visa_included: null, flight_included: null, rooms: null, budget_per_head: null, budget_includes_flight: null, preference: null }, got);
      n.days = n.days || 8; n.days_said = !!got.days; n.nights = n.days - 1;
      n.preference = ['性价比', '文化深度', '轻松', '亲子', '蜜月', '团建', '摄影'].filter(function (w) { return raw.indexOf(w) >= 0; }).map(function (w) { return { 性价比: '性价比高', 文化深度: '文化深度游' }[w] || w; }).join('、') || null;
      settle(n);
      var ask = askOf(n), q = { id: st.seq++, raw: raw, replies: [], extract: { ask: ask, ask_all: ask.slice(), leave_blank: clone(c.extract.leave_blank), wechat: ask.length ? WX[0](ask) : '', known: knownOf(n) }, needs: n, route: null, common: null, plans: null, deal: null, created: now(), t0: Date.now() };
      st.inquiries.push(q); save(); return full(q.id);
    },
    reply: function (id, text) {
      // 演示版不连 AI：按简单规则读客户回复，读到的才算回答了
      var q = inq(id), n = clone(q.needs || {}), got = readText(text, n, true), before = (q.extract.ask || []).slice(); q.replies.push(text);
      Object.assign(n, got); if (got.days) { n.nights = n.days - 1; n.days_said = true; }
      settle(n); q.needs = n; q.extract.ask = askOf(n).filter(function (x) { return (q.extract.ask_all || []).indexOf(x) >= 0; });
      q.extract.rounds = (q.extract.rounds || []).concat([{ asked: before, answered: before.filter(function (x) { return q.extract.ask.indexOf(x) < 0; }), at: now() }]); save(); return full(id); },
    promo: function (id, names) { var q = inq(id); q.needs.promo_pick = (names || []).map(String); save(); return full(id); },
    compare: function (id) {
      var q = inq(id); readyPlans(q); var out = {};
      Object.keys(MODE_CN).forEach(function (m) { var r = buildPlans(clone(q), null, m);
        out[m] = { name: MODE_CN[m], notes: r.notes, tiers: ['A', 'B', 'C'].map(function (t) { var x = r.res[t][0]; return { tier: t, name: NM[t], status: x.status, per_head: x.per_head, from_per_head: x.from_per_head, counts: x.counts, missing: x.missing || [], budget: (r.res[t][1] || {}).result || null }; }) }; });
      return out; },
    wechat: function (id) { var q = inq(id), ex = q.extract || {}; var nd = q.needs || {}, done = nd.ask_answers || {}, a = (ex.ask || []).concat((nd.ask_reopen || []).filter(function (x) { return (ex.ask || []).indexOf(x) < 0; })).filter(function (x) { return !done[x]; }); if (!a.length) return full(id); var k = ((ex.wechat_n || 0) + 1) % WX.length; ex.wechat_n = k; ex.wechat = WX[k](a, (q.needs || {}).destination || ''); save(); return full(id); },
    needs: function (id, ch) {
      var q = inq(id), n = q.needs, od = n.days; Object.assign(n, ch); if ('date' in ch) n.date = ch.date ? normDate(ch.date) : null;
      if ('days' in ch) { n.days = +n.days || 8; if (n.days !== od) n.days_said = true; } n.nights = n.days - 1; settle(n);
      var left = askOf(n), all = q.extract.ask_all || []; q.extract.ask_all = all.concat(left.filter(function (x) { return all.indexOf(x) < 0; })); q.extract.ask = left; save(); return full(id); },
    stays: function (id) {
      var n = inq(id).needs, cs = caseOf(n.destination), r, g = []; try { r = fitDays(cs.route, cs.common.core_tickets, {}, [], n.days).route; } catch (e) { return cs.stays; }
      r.slice(0, -1).forEach(function (d) { var l = g[g.length - 1]; if (l && l[0] === d.overnight) l[1]++; else g.push([d.overnight, 1]); }); return g.map(function (x) { return x[0] + ' ' + x[1]; }).join('、'); },
    plans: function (id, manual, mode) {
      var q = inq(id); readyPlans(q); mode = MODE_CN[mode] ? mode : (st.settings.plan_mode || 'plan_first');
      var r = buildPlans(q, manual, mode); q.route = r.route; q.common = r.common;
      q.plans = { model: r.model, manual: !!manual, notes: r.notes, mode: mode, mode_cn: MODE_CN[mode], promo_pick: (q.needs.promo_pick || []).slice() };
      st.versions = st.versions.filter(function (v) { return v.inquiry_id !== id; }); q.base = { destination: q.needs.destination, days: q.needs.days, hotel_level: q.needs.hotel_level };
      q.deal = null; q.t_plans = q.t_plans || Date.now();
      ['A', 'B', 'C'].forEach(function (t) { var s = r.sels[t], x = r.res[t]; addVersion(id, t, null, 'initial', '', [], s, s.overrides || [], x[0], x[1]); });
      save(); return full(id);
    },
    revise: function (vid, req) {
      var v = ver(vid), c = ctx(v), rr = ruleRevise(v.sel, v.overrides, req, c.n, c.route), rev = rr[0], ch = rr[1], x = { np: v.np, route: v.route };
      var ap = applyRevision(v.sel, rev, v.overrides), sel = ap[0], ov = ap[1], f = null;
      if (rev.days) {
        try { f = fitDays(c.route, c.common.core_tickets || [], sel, ov, rev.days, rev.drop_day); } catch (e) { ch.push('提示：天数没改。' + e.message); delete rev.days; delete rev.drop_day; }
        if (f) { sel = f.sel; ov = f.ov; x.route = f.route; ch = ch.concat(f.ch); var keep = onRoute(sel.upgrades, f.route, c.n.destination);
          sel.upgrades.forEach(function (u) { if (keep.indexOf(u) < 0) ch.push('路线不经过了，去掉：' + u); }); sel.upgrades = keep; } }
      if (!f && !Object.keys(rev).length) throw new Error(ch.map(function (y) { return y.replace(/^提示：/, ''); }).join('；') + '。没有生成新版本。'); // 什么都没改到，不存一个一样的版本
      if (rev.patch) x.np = Object.assign({}, v.np || {}, rev.patch);
      var c2 = ctx({ inquiry_id: v.inquiry_id, np: x.np, route: x.route }); sel.highlights = planSummary(sel);
      var r = priceSel(c2.n, v.tier, sel, ov, c2.route, c2.common), nq = r[0];
      ch = ch.concat(describeChanges(v.quote, nq).filter(function (y) {
        var name = y.replace(/^(新增|去掉或拆分)：/, '').replace(/（.*$/, '');
        if ((rev.hotel_overrides || rev.days) && /酒店 第|游轮 第/.test(name)) return false;
        return !ch.some(function (z) { return z.indexOf(name) >= 0; });
      }));
      if (rev.hotel_overrides && !rev.days && !rev.patch && nq.per_head && nq.per_head === v.quote.per_head) ch.push('提示：资源库里这一晚没有更合适的同等级酒店，所以价格没变；可以改成「升一档」或请销售补一家酒店的价格');
      if (nq.per_head && v.quote.per_head) { var d = nq.per_head - v.quote.per_head; ch.push('人均 ' + fmt(v.quote.per_head) + ' → ' + fmt(nq.per_head) + '（' + (d >= 0 ? '+' : '') + fmt(d) + '）'); }
      return { new_version: addVersion(v.inquiry_id, v.tier, vid, 'revise', req, ch, sel, ov, nq, r[1], x), inquiry: full(v.inquiry_id) };
    },
    reprice: function (vid, kind, req, pre) {
      var v = ver(vid), c = ctx(v), was = fullHotels(v), r = priceSel(c.n, v.tier, v.sel, v.overrides, c.route, c.common);
      var ch = (pre || []).concat(was.map(function (h) { return h + ' 满房，已跳过这家'; })).concat(describeChanges(v.quote, r[0]));
      if (v.quote.per_head !== r[0].per_head) ch.push('人均 ' + (v.quote.per_head ? fmt(v.quote.per_head) : '待核价') + ' → ' + (r[0].per_head ? fmt(r[0].per_head) : '待核价'));
      return { new_version: addVersion(v.inquiry_id, v.tier, vid, kind || 'reprice', req || '重新核价', ch.length ? ch : ['价格没有变化'], v.sel, v.overrides, r[0], r[1], c.x), inquiry: full(v.inquiry_id) };
    },
    fill: function (vid, fills) {
      var v = ver(vid), lines = {}, done = [];
      v.quote.lines.forEach(function (l) { lines[l.label] = l; });
      fills.forEach(function (f) {
        var l = lines[f.label], price = Math.round(+f.price); if (!l || !(price > 0)) return;
        var r = l.resource || {}, unit = r.unit || { 酒店: '间/晚', 游轮: '人/晚', 用车: '车/天', 导游: '天', 餐饮: '人/餐' }[l.category] || '人';
        if (r.id && resById(r.id)) { // 已经在资源库里的：直接改那一条，有效期照旧，以后价格变了还能再改
          var s0 = resById(r.id), dt = v.quote.date;
          editRes(r.id, { usageLevel: 'quote_basis', baseMin: price, baseMax: price, isActive: true, note: '销售核价回填', validFrom: s0.validFrom && s0.validFrom > dt ? dt : s0.validFrom, validTo: s0.validTo && s0.validTo < dt ? dt : s0.validTo }, '补价');
        } else addPrice({ destination: v.quote.destination, category: l.category || '其他', city: r.city || l.city || '全程', resourceName: r.name || (l.category === '酒店' ? (l.city || '') + (l.level || '') + '酒店' : l.label) + '（销售核价）', serviceLevel: l.level || null, unit: unit, baseMin: price });
        done.push(l.label + '：销售核价 ¥' + fmt(price) + '/' + unit + '，已存进资源库');
      });
      if (!done.length) throw new Error('没有填到可用的价格，请填大于 0 的数字');
      save(); var res = API.reprice(vid, 'refill', '销售补价后重新核价', done), nv = ver(res.new_version);
      closeReq(v.inquiry_id, 'price', '已补价，生成' + nv.sel.name + ' 第 ' + nv.no + ' 版（' + nv.quote.status + '）'); res.inquiry = full(v.inquiry_id); return res;
    },
    adjust: function (vid, per) {
      var v = ver(vid), q = clone(v.quote), b = v.budget; if (q.cost == null) throw new Error('还有待核价项，没有总价，不能改价'); if (!(per > 0)) throw new Error('请填大于 0 的价格');
      q.per_head = per; q.price = per * q.pax; q.profit = q.price - q.cost; q.message = '销售手动改价为每人 ¥' + fmt(per);
      return { new_version: addVersion(v.inquiry_id, v.tier, vid, 'adjust', '销售改价为每人 ¥' + fmt(per), ['人均 ' + fmt(v.quote.per_head) + ' → ' + fmt(per) + '（成本不变，毛利 ' + fmt(q.profit) + '）'], v.sel, v.overrides, q, b ? checkBudget(q, +b.budget_per_head, b.budget_includes_flight) : null, ctx(v).x), inquiry: full(v.inquiry_id) };
    },
    // 标记 / 取消满房：同一出发日期的所有方案都会跳过这家
    soldout: function (vid, rid, on) {
      var v = ver(vid); st.full = (st.full || []).filter(function (x) { return !(x.id === rid && x.date === v.quote.date); });
      if (on) st.full.push({ id: rid, date: v.quote.date, at: now() }); save(); return { inquiry: full(v.inquiry_id) }; },
    unfull: function (rid) { st.full = (st.full || []).filter(function (x) { return x.id !== rid; }); save(); },
    fullDates: function (rid) { return (st.full || []).filter(function (x) { return x.id === rid; }).map(function (x) { return x.date; }); },
    agree: function (vid) { var v = ver(vid); v.agreed = now(); save(); return { inquiry: full(v.inquiry_id) }; },
    confirm: function (vid) {
      var v = ver(vid); if (v.quote.status !== '正式价') throw new Error('还有参考价或待核价项目，全部核完价才能确认为正式报价');
      if (v.quote.draft) throw new Error('出发日期还没确认，只能算草案，不能确认为正式报价');
      if (staleOf(v)) throw new Error('需求改过，这一版已经对不上，请先重新核价');
      if (fullHotels(v).length) throw new Error(fullHotels(v).join('、') + ' 满房，请先重新核价换一家');
      var q0 = inq(v.inquiry_id); v.confirmed = { by: '销售', at: now() }; if (!q0.t_ok) { q0.t_ok = Date.now(); q0.ok_vid = vid; } save(); return { ok: true, inquiry: full(v.inquiry_id) };
    },
    check: function (vid) {
      var v = ver(vid), res = checkOrder(v.quote, v.budget), exp = v.quote.valid_until, expired = !!(exp && exp < today());
      res.rules.push(v.confirmed ? { rule: '销售已确认为正式报价', ok: true, detail: v.confirmed.at + ' 已确认' } : { rule: '销售已确认为正式报价', ok: false, detail: '全部核完价后，销售点「确认为正式报价」' });
      if (!v.confirmed) res.can_order = false;
      var bad = function (rule, detail, hard) { res.rules.unshift({ rule: rule, ok: false, detail: detail }); res.can_order = false; res.hard = res.hard || hard; };
      res.expired = expired;
      if (!expired) res.rules.unshift({ rule: '报价在有效期内', ok: true, detail: '有效期到 ' + exp });
      var c = ctx(v), stale = staleOf(v), fh = fullHotels(v);
      if (!expired && !stale && !fh.length && v.quote.cost != null) {
        var now = priceSel(c.n, v.tier, v.sel, v.overrides, c.route, c.common)[0], rr;
        if (now.cost == null) rr = { rule: '下单前复查资源库', ok: false, detail: '有价格已失效或下架，请重新核价' };
        else if (now.cost > v.quote.cost) rr = { rule: '下单前复查资源库', ok: false, detail: '成本比报价时涨了 ¥' + fmt(now.cost - v.quote.cost) + '（全团）：请重新核价，或主管批准按原价接单（差价公司承担）' };
        else rr = { rule: '下单前复查资源库', ok: true, detail: '价格没有上涨，酒店没有标记满房' };
        res.rules.splice(1, 0, rr); if (!rr.ok) res.can_order = false;
      }
      var par = v.kind === 'reprice' && v.parent_id ? ver(v.parent_id) : null;
      if (par && par.quote.per_head && v.quote.per_head && par.quote.per_head !== v.quote.per_head) {
        res.rules.push({ rule: '客户同意新价格', ok: !!v.agreed, detail: '重新核价后每人 ¥' + fmt(par.quote.per_head) + ' → ¥' + fmt(v.quote.per_head) + (v.agreed ? '，' + v.agreed + ' 客户已同意' : '，要先找客户确认') });
        if (!v.agreed) { res.can_order = false; res.need_agree = true; } }
      if (expired) bad('报价在有效期内', '有效期到 ' + exp + '，已过期：请先「重新核价」，价格有变要找客户确认', '报价已过期，请先重新核价');
      if (fh.length) bad('酒店有房', fh.join('、') + ' 满房：请重新核价，系统会换成同等级其他酒店', '酒店满房，请先重新核价换一家');
      if (stale) bad('和最新需求一致', stale === 'plan' ? '天数、酒店等级或目的地改过，请重新出三个方案' : '人数、日期、机票或签证改过，请重新核价', '需求改过，请先' + (stale === 'plan' ? '重新出三个方案' : '重新核价'));
      if (v.quote.draft) bad('出发日期已确认', '还没有具体日期，只能出草案', '出发日期还没确认，草案不能下单');
      if (v.quote.price == null) res.hard = res.hard || '还有待核价项，没有总价';
      if (res.hard) res.next = res.hard; else if (!res.can_order && !res.next) res.next = !v.confirmed ? '销售先确认为正式报价' : res.need_agree ? '先找客户确认新价格' : '重新核价，或主管批准并记录原因';
      return res;
    },
    order: function (vid, approver, reason) {
      var v = ver(vid), chk = API.check(vid);
      if (!v.confirmed) return { ok: false, check: chk, msg: '不能下单：销售还没确认为正式报价', inquiry: full(v.inquiry_id) };
      if (!chk.can_order && (chk.hard || !approver))
        return { ok: false, check: chk, msg: '不能下单：' + (chk.hard || '需要主管批准（填写批准人和原因）'), inquiry: full(v.inquiry_id) };
      inq(v.inquiry_id).deal = { version_id: vid, label: v.sel.name + ' 第 ' + v.no + ' 版', price: v.quote.price, per_head: v.quote.per_head, cost: v.quote.cost, at: now(), approver: approver || null, reason: reason || null, check: chk, note: '定制团，没有对应产品，用报价快照下单' };
      closeReq(v.inquiry_id, 'order', '销售已确认成交：' + v.sel.name + ' 第 ' + v.no + ' 版');
      save(); return { ok: true, inquiry: full(v.inquiry_id) };
    },
    request: function (vid, kind, note) {
      var v = ver(vid), q = inq(v.inquiry_id); q.todo = q.todo || [];
      if (!q.todo.some(function (t) { return t.status === 'open' && t.kind === kind && t.version_id === vid; })) {
        if (kind === 'order') { var c = API.check(vid); note = (note ? note + '；' : '') + (c.can_order ? '下单检查已通过' : '下单检查未通过：' + c.rules.filter(function (r) { return !r.ok; }).map(function (r) { return r.rule; }).join('、')); }
        q.todo.push({ id: q.todo.length + 1, kind: kind, kind_cn: KIND_CN[kind], version_id: vid, label: v.sel.name + ' 第 ' + v.no + ' 版', note: note || '', at: now(), status: 'open' });
        save();
      }
      return { ok: true, inquiry: full(v.inquiry_id) };
    },
    settings: function () { return clone(st.settings); },
    saveSettings: function (c) { Object.keys(c).forEach(function (k) { st.settings[k] = (c[k] && typeof c[k] === 'object' && st.settings[k]) ? Object.assign(st.settings[k], c[k]) : c[k]; }); save(); return clone(st.settings); },
    resources: function () { return Object.keys(D.cases).reduce(function (a, k) { return a.concat(search(k, null, null, null, null, null, false)); }, []).map(function (r) {
      return Object.assign(r, { fullDates: API.fullDates(r.id), log: (st.log || []).filter(function (x) { return x.id === r.id; }).reverse() }); }); },
    saveRes: saveRes,
    activeRes: function (id, on) { if (!resById(id)) throw new Error('找不到这条资源，请刷新页面'); editRes(id, { isActive: !!on }); save(); return { id: id, affected: usedBy(id) }; },
    reset: function () { st = fresh(); save(); },
    version: function (vid) { var v = ver(vid); if (!v) return null; var q = clone(inq(v.inquiry_id)), c = ctx(v); q.route = c.route;
      Object.assign(q.needs, v.np || {}, { days: c.n.days, nights: c.n.nights, visa_included: c.n.visa_included, departure_city: q.needs.departure_city || '北京' }); if (v.quote.draft) q.needs.date = null; else q.needs.date = v.quote.date; return { v: clone(v), inq: q }; },
    // PPT 议题 8 的指标：都从流程里自动记，不用人填
    stats: function () {
      var mins = [], first = 0, rows = st.inquiries.map(function (q) {
        var r = { id: q.id, raw: q.raw, versions: st.versions.filter(function (v) { return v.inquiry_id === q.id; }).length, plan: q.t0 && q.t_plans ? (q.t_plans - q.t0) / 60000 : null, ok: null, rework: 0, deal: !!q.deal };
        if (q.t0 && q.t_ok) { r.ok = (q.t_ok - q.t0) / 60000; mins.push(r.ok); var v = ver(q.ok_vid); while (v) { if (v.kind === 'revise' || v.kind === 'adjust') r.rework++; v = v.parent_id ? ver(v.parent_id) : null; } if (!r.rework) first++; }
        return r; });
      mins.sort(function (a, b) { return a - b; }); var k = mins.length;
      return { total: rows.length, confirmed: k, median: k ? (k % 2 ? mins[(k - 1) / 2] : (mins[k / 2 - 1] + mins[k / 2]) / 2) : null, first: first, rows: rows.reverse() }; }
  };

  // ---------------- 导出用：按天分配、费用包含 ----------------
  var CAT_ORDER = ['酒店', '游轮', '用车', '内陆交通', '国际机票', '导游', '地接', '门票', '体验', '餐饮', '签证', '杂项'];
  var clean = function (s) { return String(s || '').replace(/（测试[AB]?）/g, ''); };
  function dayPlan(route, q) {
    var days = route.map(function (d) { return { day: d.day, city: d.city || '', title: d.title || '', overnight: d.overnight || '', sights: (d.free || []).slice(), spots: d.spots || [], hotel: '', meals: { l: '', d: '' } }; }), n = days.length, i;
    q.lines.forEach(function (l) {
      var r = l.resource || {};
      if ((l.category === '酒店' || l.category === '游轮') && l.label.indexOf('第') >= 0) {
        var sp = l.label.split('第').pop().replace('晚', '').split('–'), a = +sp[0], b = +(sp[1] || sp[0]);
        for (var k = a; k <= b; k++) if (k <= n) days[k - 1].hotel = r.name ? clean(r.name) : l.label + '（待核价）';
      } else if (l.category === '门票' || l.category === '体验' || (!l.category && r.name)) {
        var city = r.city || '', nm = clean(r.name || l.label).replace('门票', ''), inner = days.length > 2 ? days.slice(1, -1) : days;
        var fix = days.filter(function (d) { return d.spots.indexOf(nm) >= 0; })[0]; if (fix) { fix.sights.unshift(nm); return; }
        var c = inner.filter(function (d) { return city && d.city === city; });
        if (!c.length) c = inner.filter(function (d) { return city && d.city.indexOf(city) >= 0; });
        if (!c.length) c = inner;
        c.sort(function (x, y) { return x.sights.length - y.sights.length; })[0].sights.push(nm);
      }
    });
    var meals = {}; q.lines.forEach(function (l) { if (l.category === '餐饮') meals[l.label] = l.times; });
    var special = []; ['高档餐厅', '特色餐'].forEach(function (k) { for (var j = 0; j < (meals[k] || 0); j++) special.push(k.replace('埃及', '')); });
    var step = special.length ? Math.max(1, Math.floor((n - 1) / special.length)) : 1, used = {};
    special.forEach(function (m, j) { if (j * step < n - 1) { days[j * step].meals.d = m; used[j * step] = 1; } });
    for (i = 0; i < n - 1; i++) { if (meals['标准团餐']) { days[i].meals.l = '团餐'; if (!used[i]) days[i].meals.d = '团餐'; } }
    return days;
  }
  function includeList(q, n) {
    var inc = [];
    CAT_ORDER.forEach(function (c) {
      var ls = q.lines.filter(function (l) { return (l.category || '体验') === c; }); if (!ls.length) return;
      if (c === '酒店') inc.push('全程 ' + ls.reduce(function (a, l) { return a + l.times; }, 0) + ' 晚酒店住宿（双人间）');
      else if (c === '门票') inc.push('景点首道门票：' + ls.map(function (l) { return l.label.replace('门票', ''); }).join('、'));
      else if (c === '体验') inc.push('升级体验：' + ls.map(function (l) { return l.label; }).join('、'));
      else if (c === '餐饮') inc.push('行程中所列用餐：' + ls.map(function (l) { return l.label + ' ' + l.times + ' 次'; }).join('、'));
      else ls.forEach(function (l) { inc.push(l.label); });
    });
    return [inc, ['单房差'].concat(n.flight_included ? [] : [flightLabel(n)], n.visa_included === false ? ['签证'] : [], ['个人消费及行程外自费项目'])];
  }
  // 行程单 / 产品介绍册的数据（和本地版 exports.itinerary_data 一致）
  function itineraryData(vid) {
    var r = API.version(vid); if (!r) return null;
    var v = r.v, q = r.inq, qt = v.quote, sel = v.sel, n = q.needs, io = includeList(qt, n);
    var notes = ['报价有效期至 ' + qt.valid_until + '，过期需重新核价。'].concat(qt.assumptions || []);
    if (qt.status !== '正式价') notes.push('含参考价或待核价项目，最终价格以销售核价确认为准。');
    notes.push('网上演示版：资源价格为测试数据。');
    return { title: (n.destination || '') + n.days + '天' + n.nights + '晚 · ' + sel.name, org: '游客邦', version: '第 ' + v.no + ' 版', start: n.date || '', date: n.date || '', pax: qt.pax,
      status: (qt.draft ? '草案（出发日期未定），' : '') + (qt.status === '正式价' && !v.confirmed ? '已核价，待销售确认' : ({ '正式价': '正式报价', '参考价': '参考价，以最终核价为准', '待核价': '部分项目待核价' }[qt.status] || qt.status)),
      priceLine: qt.per_head ? '每人 ¥' + fmt(qt.per_head) : '待核价', highlights: sel.highlights || [],
      days: dayPlan(q.route, qt).map(function (d) { return { day: d.day, city: d.city, title: d.title || d.city, sights: d.sights, hotel: d.hotel || (d.overnight === '返程' ? '返程' : ''), meals: { b: d.day > 1 ? '酒店早餐' : '', l: d.meals.l, d: d.meals.d } }; }),
      include: io[0], exclude: io[1], optional: (qt.optional || []).map(function (o) { return o.name + (o.per_head ? '　每人 ¥' + fmt(o.per_head) + (o.status === '参考价' ? '（参考价）' : '') : '　' + o.status); }).concat(qt.optional ? [] : sel.optional_extras || []), notes: notes };
  }
  // 路书 JSON：每晚住宿、每天安排、费用、版本分开存，改一处只动一处（含采购价，只给内部用）
  function roadbook(vid) {
    var r = API.version(vid); if (!r) return null; var v = r.v, q = r.inq, qt = v.quote, n = q.needs, par = v.parent_id ? ver(v.parent_id) : null, stays = [];
    qt.lines.forEach(function (l) { var m = l.label.match(/第\s*(\d+)(?:–(\d+))?\s*晚/); if (!m) return;
      for (var i = +m[1]; i <= +(m[2] || m[1]); i++) stays.push({ night: i, city: l.city, hotel: l.resource ? clean(l.resource.name) : null, resourceId: l.resource ? l.resource.id : null, level: l.level, roomType: '双人间', rooms: l.count, unitCost: l.unit_price, cost: l.unit_price == null ? null : l.unit_price * l.count, priceStatus: l.status }); });
    stays.sort(function (a, b) { return a.night - b.night; });
    return { schema: 'ykb.roadbook/1',
      inquiry: { id: q.id, raw: q.raw, destination: n.destination, departureCity: n.departure_city, departureDate: n.date || null, pax: qt.pax, days: n.days, nights: n.nights, flightIncluded: !!qt.includes_flight, visaIncluded: n.visa_included !== false },
      version: { id: v.id, tier: v.tier, no: v.no, name: v.sel.name, parentId: v.parent_id, parentNo: par ? par.no : null, kind: v.kind, request: v.request || null, changes: v.changes || [], createdAt: v.created, confirmedAt: v.confirmed ? v.confirmed.at : null },
      days: dayPlan(q.route, qt).map(function (d) { return { day: d.day, city: d.city, title: d.title, sights: d.sights, meals: { lunch: d.meals.l || null, dinner: d.meals.d || null }, stayNight: d.day <= stays.length ? d.day : null }; }),
      stays: stays,
      costItems: qt.lines.map(function (l) { return { label: l.label, category: l.category, count: l.count, times: l.times, unitCost: l.unit_price, cost: l.subtotal, priceStatus: l.status, resourceId: l.resource ? l.resource.id : null }; }),
      quote: { currency: 'CNY', status: qt.status, draft: !!qt.draft, totalCost: qt.cost, profit: qt.cost == null ? null : qt.profit, totalPrice: qt.price, pricePerHead: qt.per_head, validUntil: qt.valid_until }, assumptions: qt.assumptions || [] };
  }
  window.YKB = { roadbook: roadbook, API: API, dayPlan: dayPlan, includeList: includeList, itineraryData: itineraryData, clean: clean, fmt: fmt };
})();
