/* 询报价工具自带的行程单 / 产品介绍册渲染（不依赖其他项目）。
   数据：{ title, org, status, version, date, pax, priceLine, highlights[], days:[{day, date, city, title, sights[], meals:{b,l,d}, hotel}],
          include[], exclude[], optional[], notes[] }
   样式只是够用，版式和审美以后按反馈调。 */
(function () {
  var esc = function (s) { return String(s == null ? '' : s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); };
  var li = function (xs) { return (xs || []).length ? '<ul>' + xs.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>' : '<p class="m">—</p>'; };
  var meal = function (m) { return [m.b && '早 ' + m.b, m.l && '午 ' + m.l, m.d && '晚 ' + m.d].filter(Boolean).join('　') || '—'; };

  var CSS = '*{box-sizing:border-box}body{margin:0;background:#eef0f3;font:14px/1.65 "Microsoft YaHei",system-ui,sans-serif;color:#1f2329}'
    + '.bar{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid #e3e5e8;padding:10px 20px;display:flex;gap:8px;align-items:center}.bar b{flex:1}'
    + '.bar button{border:1px solid #d0d3d6;background:#fff;border-radius:8px;padding:6px 14px;cursor:pointer;font:inherit;font-size:13px}'
    + '.page{max-width:820px;margin:20px auto;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.08)}'
    + 'h2{font-size:16px;margin:24px 0 8px}ul{margin:4px 0;padding-left:20px}.m{color:#8f959e}'
    + 'table{border-collapse:collapse;width:100%;font-size:13px}th,td{border:1px solid #d0d3d6;padding:6px 8px;text-align:left;vertical-align:top}th{background:#f2f3f5}'
    + '.sheet{padding:44px 52px}.sheet h1{font-size:21px;margin:0 0 4px}.kv{display:grid;grid-template-columns:repeat(4,1fr);gap:0;margin-top:14px;border:1px solid #d0d3d6}'
    + '.kv div{padding:8px 10px;border-right:1px solid #d0d3d6}.kv div:last-child{border-right:0}.kv span{display:block;font-size:12px;color:#8f959e}.kv b{font-size:15px}'
    + '.sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:36px}.sign div{border-top:1px solid #1f2329;padding-top:6px;font-size:12px;color:#646a73}'
    + '.cover{background:#2f3a45;color:#fff;padding:64px 52px 48px}.cover small{letter-spacing:.2em;font-size:12px;opacity:.7}.cover h1{font-size:30px;margin:10px 0 8px;line-height:1.3}'
    + '.cover .sub{opacity:.85}.cover .price{margin-top:22px;font-size:22px;font-weight:700}.cover .price em{font-style:normal;font-size:12px;font-weight:400;opacity:.75;margin-left:6px}'
    + '.hl{display:flex;flex-wrap:wrap;gap:8px;margin-top:18px}.hl span{background:rgba(255,255,255,.14);border-radius:14px;padding:3px 12px;font-size:12.5px}'
    + '.bro{padding:8px 52px 44px}.day{display:grid;grid-template-columns:64px 1fr;gap:14px;padding:16px 0;border-bottom:1px solid #eef0f2}'
    + '.day .n{font-size:24px;font-weight:700;color:#2f3a45;line-height:1}.day .n small{display:block;font-size:11px;font-weight:400;color:#8f959e;margin-top:4px}'
    + '.day h3{margin:0 0 4px;font-size:15px}.day .s{margin:4px 0}.day .s span{display:inline-block;background:#f2f3f5;border-radius:4px;padding:1px 8px;margin:2px 4px 2px 0;font-size:12.5px}'
    + '.day .x{font-size:12.5px;color:#646a73}.cols{display:grid;grid-template-columns:1fr 1fr;gap:24px}'
    + '@media(max-width:640px){.sheet,.bro{padding:20px}.cover{padding:40px 20px}.kv{grid-template-columns:1fr 1fr}.cols{grid-template-columns:1fr}}'
    + '@media print{body{background:#fff}.bar{display:none}.page{margin:0;box-shadow:none}.cover{-webkit-print-color-adjust:exact;print-color-adjust:exact}}';

  function sheet(d) {
    var h = '<div class="page sheet"><div class="m" style="font-size:12px">' + esc(d.org) + ' · 行程单 · ' + esc(d.version) + '</div><h1>' + esc(d.title) + '</h1>';
    h += '<div class="kv"><div><span>出发日期</span><b>' + esc(d.date || '待定') + '</b></div><div><span>人数</span><b>' + esc(d.pax) + ' 人</b></div>'
      + '<div><span>天数</span><b>' + d.days.length + ' 天</b></div><div><span>报价</span><b>' + esc(d.priceLine) + '</b></div></div>';
    h += '<h2>每日行程</h2><table><tr><th style="width:84px">日期</th><th>行程</th><th style="width:150px">用餐</th><th style="width:180px">住宿</th></tr>';
    d.days.forEach(function (x) {
      h += '<tr><td><b>D' + x.day + '</b><br><span class="m">' + esc(x.date || '') + '</span></td><td><b>' + esc(x.title) + '</b>'
        + (x.sights.length ? '<br>游览：' + esc(x.sights.join('、')) : '') + '</td><td>' + esc(meal(x.meals)) + '</td><td>' + esc(x.hotel || '—') + '</td></tr>';
    });
    h += '</table><div class="cols"><div><h2>费用包含</h2>' + li(d.include) + '</div><div><h2>费用不含</h2>' + li(d.exclude) + '</div></div>';
    if ((d.optional || []).length) h += '<h2>可选自费</h2><p>' + esc(d.optional.join('、')) + '</p>';
    h += '<h2>说明</h2>' + li(d.notes) + '<div class="sign"><div>旅行社（盖章）</div><div>客户确认（签字）</div></div></div>';
    return h;
  }
  function brochure(d) {
    var h = '<div class="page"><div class="cover"><small>' + esc(d.org) + ' · 产品介绍</small><h1>' + esc(d.title) + '</h1>'
      + '<div class="sub">' + esc(d.date || '日期待定') + '　·　' + esc(d.pax) + ' 人　·　' + d.days.length + ' 天</div>'
      + '<div class="price">' + esc(d.priceLine) + '<em>' + esc(d.status) + '</em></div>'
      + '<div class="hl">' + (d.highlights || []).map(function (x) { return '<span>' + esc(x) + '</span>'; }).join('') + '</div></div><div class="bro">';
    d.days.forEach(function (x) {
      h += '<div class="day"><div class="n">D' + x.day + '<small>' + esc(x.date || '') + '</small></div><div><h3>' + esc(x.title) + '</h3>'
        + (x.sights.length ? '<div class="s">' + x.sights.map(function (s) { return '<span>' + esc(s) + '</span>'; }).join('') + '</div>' : '')
        + '<div class="x">用餐：' + esc(meal(x.meals)) + (x.hotel ? '　·　住宿：' + esc(x.hotel) : '') + '</div></div></div>';
    });
    h += '<div class="cols"><div><h2>费用包含</h2>' + li(d.include) + '</div><div><h2>费用不含</h2>' + li(d.exclude) + '</div></div>';
    if ((d.optional || []).length) h += '<h2>可选自费</h2><p>' + esc(d.optional.join('、')) + '</p>';
    return h + '<h2>说明</h2>' + li(d.notes) + '</div></div>';
  }
  window.renderItinerary = function (d, kind) {
    document.title = d.title + (kind === 'brochure' ? ' · 产品介绍册' : ' · 行程单');
    document.head.insertAdjacentHTML('beforeend', '<style>' + CSS + '</style>');
    document.body.innerHTML = '<div class="bar"><b>' + (kind === 'brochure' ? '产品介绍册' : '行程单') + '（给客户看）</b><button onclick="print()">打印 / 存为 PDF</button></div>'
      + (kind === 'brochure' ? brochure(d) : sheet(d));
  };
  // 从出发日期推每天的日期
  window.dayDates = function (start, n) {
    var out = [], wk = '日一二三四五六';
    for (var i = 0; i < n; i++) {
      if (!start) { out.push(''); continue; }
      var t = new Date(start + 'T00:00:00'); t.setDate(t.getDate() + i);
      out.push((t.getMonth() + 1) + '月' + t.getDate() + '日 周' + wk[t.getDay()]);
    }
    return out;
  };
})();
