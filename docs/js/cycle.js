/* Chu kỳ báo cáo tuần / tháng: xác định kỳ, soát đủ nguồn, danh sách file cần tải, đối chiếu số tổng.
   Chỉ tính toán trên số liệu đã tổng hợp (cube); không truy cập TikTok, không gửi dữ liệu đi đâu.
   - Tuần: thứ Hai → Chủ nhật. Tháng: ngày 1 → ngày cuối.
   - File cấp kỳ (Quyết toán, Cost) tải theo “ô kỳ” = tuần cắt tại ranh giới tháng. Mọi ô nằm trọn trong một tuần VÀ một tháng
     nên cùng một bộ file dùng được cho cả báo cáo tuần lẫn báo cáo tháng, không chồng lấn. */
(function (root) {
  'use strict';
  var M = root.TTSM, Y = {};
  function dow(d) { return new Date(d + 'T00:00:00Z').getUTCDay(); }
  function monthEnd(d) { var y = +d.slice(0, 4), m = +d.slice(5, 7); return d.slice(0, 8) + ('0' + new Date(Date.UTC(y, m, 0)).getUTCDate()).slice(-2); }
  function dm(d) { return d.slice(8, 10) + '/' + d.slice(5, 7); }
  function eachDay(a, b, fn) { for (var d = a; d <= b; d = M.addDays(d, 1)) fn(d); }
  Y.monday = function (d) { return M.addDays(d, -((dow(d) + 6) % 7)); };
  Y.week = function (d) { var a = Y.monday(d); return { from: a, to: M.addDays(a, 6) }; };
  Y.month = function (d) { return { from: d.slice(0, 8) + '01', to: monthEnd(d) }; };
  Y.kind = function (from, to) { return dow(from) === 1 && to === M.addDays(from, 6) ? 'week' : from.slice(8) === '01' && to === monthEnd(from) ? 'month' : ''; };
  Y.label = function (from, to) {
    var k = Y.kind(from, to);
    return k === 'week' ? 'tuần ' + dm(from) + ' – ' + dm(to) + '/' + to.slice(0, 4) : k === 'month' ? 'tháng ' + from.slice(5, 7) + '/' + from.slice(0, 4) : M.fmtPeriod(from, to);
  };
  /* Kỳ đã kết thúc gần nhất đứng đầu danh sách */
  Y.list = function (kind, today, n) {
    var out = [], d = kind === 'month' ? M.addDays(today.slice(0, 8) + '01', -1) : M.addDays(Y.monday(today), -1);
    for (var i = 0; i < n; i++) { var p = kind === 'month' ? Y.month(d) : Y.week(d); out.push(p); d = M.addDays(p.from, -1); }
    return out;
  };
  /* Chia kỳ thành các ô: cắt tại thứ Hai và tại ngày 1 */
  Y.cells = function (from, to) {
    var out = [], a = from;
    while (a <= to) { var b = M.addDays(Y.monday(a), 6), e = monthEnd(a); if (e < b) b = e; if (b > to) b = to; out.push({ from: a, to: b }); a = M.addDays(b, 1); }
    return out;
  };
  Y.ranges = function (days) { // gộp danh sách ngày liền nhau thành khoảng
    var out = []; days.forEach(function (d) { var l = out[out.length - 1]; if (l && M.addDays(l.to, 1) === d) l.to = d; else out.push({ from: d, to: d }); });
    return out;
  };
  Y.fmtRange = function (r) { return r.from === r.to ? dm(r.from) : dm(r.from) + '–' + dm(r.to); };

  var SC = 'Seller Center → ';
  Y.SOURCES = [
    { k: 'shop', label: 'Phân tích shop', use: 'GMV, đơn, kênh bán', lv: 'day', week: 'req', month: 'req', ref: '5F', how: SC + 'Số liệu phân tích → Phân tích cửa hàng → Số liệu chính → Xuất' },
    { k: 'ads', label: 'Quảng cáo GMV Max theo ngày', use: 'chi phí QC, ROAS, chiến dịch', lv: 'day', week: 'req', month: 'req', ref: '5G', how: SC + 'Marketing → Quảng cáo cửa hàng → Danh sách chiến dịch → Xuất → Theo ngày (2 file: Product và LIVE)' },
    { k: 'ord', label: 'Đơn hàng', use: 'tỷ lệ hủy, hoàn', lv: 'day', week: 'req', month: 'req', ref: '5B', how: SC + 'Đơn hàng → Quản lý đơn hàng → Tất cả → Bộ lọc “Thời gian đã tạo” → Xuất Excel' },
    { k: 'stlr', label: 'Quyết toán (income, sheet Báo cáo)', use: 'doanh thu thuần, phí sàn, tiền về, lãi', lv: 'period', week: 'req', month: 'req', ref: '5A', how: SC + 'Tài chính → Giao dịch → Đã quyết toán → Xem thêm → Xuất đúng từng ô kỳ', name: 'QuyetToan_income' },
    { k: 'acct', label: 'Chi phí quảng cáo (Cost) – đủ các Business Center', use: 'chi phí QC gồm thuế', lv: 'period', week: 'req', month: 'req', ref: '3', how: 'Business Center → Tài chính → Giao dịch → tab Chi phí → chọn lại khoảng ngày → Xuất', name: 'Cost_<mã BC>' },
    { k: 'topup', label: 'Giao dịch thanh toán Ads (Transaction)', use: 'tiền thực trả TikTok', lv: 'any', week: 'opt', month: 'opt', ref: '4', how: 'Business Center → Tài chính → Giao dịch → tab Giao dịch → Xuất' },
    { k: 'vid', label: 'Video theo ngày', use: 'nguồn tăng trưởng', lv: 'day', week: 'opt', month: 'opt', ref: '5F', how: SC + 'Số liệu phân tích → Phân tích LIVE & video → Video → Hiệu suất → Xuất' },
    { k: 'llist', label: 'Danh sách phiên LIVE', use: 'giờ LIVE, GMV/giờ', lv: 'any', week: 'opt', month: 'opt', ref: '5D', how: SC + 'Số liệu phân tích → Phân tích LIVE & video → LIVE → Chi tiết → Xuất' },
    { k: 'vlist', label: 'Danh sách video', use: 'lượt xem mỗi video', lv: 'any', week: '', month: 'opt', ref: '5D', how: SC + 'Số liệu phân tích → Phân tích LIVE & video → Video → Chi tiết → Tháng → Xuất' },
    { k: 'aff', label: 'Liên kết – chỉ số cốt lõi', use: 'nhà sáng tạo', lv: 'any', week: '', month: 'opt', ref: '5F', how: SC + 'Số liệu phân tích → Liên kết → Hiệu suất → trọn tháng → Xuất' },
    { k: 'inv', label: 'Chi tiết hóa đơn phí sàn', use: 'đối chiếu hóa đơn', lv: 'any', week: '', month: 'opt', ref: '5C', how: SC + 'Tài chính → Giấy tờ thuế → Xuất chi tiết hóa đơn (có sau khi hết tháng)' },
    { k: 'booking', label: 'Booking nhà sáng tạo', use: 'chi phí booking', lv: 'any', week: 'opt', month: 'opt', ref: '5G', how: 'File mẫu booking do Marketing điền' },
    { k: 'mgmt', label: 'Giá vốn thực tế', use: 'lãi đóng góp (thiếu thì chỉ là ước tính theo tỷ lệ)', lv: 'period', week: 'opt', month: 'opt', ref: '', how: 'Cài đặt & chia sẻ → Giá vốn, chi phí vận hành', manual: true }
  ];

  function rowsOf(cube, k) { return k === 'mgmt' ? ((cube.mgmt && cube.mgmt.entries) || []).filter(function (e) { return typeof e.cogs === 'number'; }) : cube['_' + k] || []; }
  /* Soát một nguồn của một shop trong kỳ */
  function checkOne(src, rows, f, kind) {
    var got = {}, partial = {}, cut = {}, n = 0;
    rows.forEach(function (r) {
      var a = r.from || r.date, b = r.to || r.date;
      if (!a || b < f.from || a > f.to) return;
      if (a < f.from || b > f.to) { cut[a + '~' + b] = { from: a, to: b }; return; }
      n++; if (r.partial) partial[b] = 1; eachDay(a, b, function (d) { got[d] = 1; });
    });
    var miss = []; eachDay(f.from, f.to, function (d) { if (!got[d]) miss.push(d); });
    var o = { key: src.k, label: src.label, use: src.use, how: src.how, ref: src.ref, name: src.name || '', manual: !!src.manual, lv: src.lv, need: src[kind], n: n, missing: Y.ranges(miss), cut: Object.keys(cut).sort().map(function (k) { return cut[k]; }), partial: Object.keys(partial).sort(), todo: [] };
    if (src.lv === 'any') { o.missing = n ? [] : [{ from: f.from, to: f.to }]; o.st = n ? 'ok' : 'none'; }
    else o.st = !miss.length ? 'ok' : n ? 'miss' : o.cut.length ? 'cut' : 'none';
    if (o.st !== 'ok') o.todo = src.lv === 'period' && !src.manual ? Y.cells(f.from, f.to).filter(function (c) { return o.missing.some(function (m) { return !(m.to < c.from || m.from > c.to); }); }) : o.missing;
    return o;
  }
  Y.check = function (cube, f, kind, today) {
    var out = { kind: kind, from: f.from, to: f.to, ended: f.to < today, rows: [], warn: [] };
    Y.SOURCES.forEach(function (src) {
      if (!src[kind]) return;
      var all = rowsOf(cube, src.k), shops = {};
      all.forEach(function (r) { if (!f.shop || !r.shop || r.shop === f.shop) shops[r.shop || ''] = 1; });
      // nguồn có nhiều shop: soát riêng từng shop để shop này không che phần thiếu của shop kia
      var ids = src.k === 'acct' || src.k === 'topup' || src.k === 'mgmt' || src.k === 'booking' ? [null] : Object.keys(shops).sort(); if (!ids.length) ids = [null];
      ids.forEach(function (id) {
        var o = checkOne(src, all.filter(function (r) { return id === null ? (!f.shop || !r.shop || r.shop === f.shop) : (r.shop || '') === id; }), f, kind);
        o.shop = id && ids.length > 1 ? M.shopName(cube, id) : ''; out.rows.push(o);
      });
    });
    if (!out.ended) out.warn.push('Kỳ này chưa kết thúc (hôm nay ' + dm(today) + '): số liệu còn thay đổi, báo cáo chỉ là tạm tính.');
    // thiếu một Business Center: số tài khoản quảng cáo ít hơn kỳ trước
    var pp = M.prevPeriod(f.from, f.to), acc = function (p) { var s = {}; (cube._acct || []).forEach(function (r) { if ((!f.shop || r.shop === f.shop) && r.from >= p.from && r.to <= p.to && r.amount) s[r.accountId] = 1; }); return Object.keys(s).length; }, a1 = acc(f), a0 = acc(pp);
    if (a1 && a0 && a1 < a0) out.warn.push('File Cost kỳ này chỉ có ' + a1 + ' tài khoản quảng cáo, kỳ trước có ' + a0 + ': kiểm tra đã tải đủ các Business Center chưa.');
    var ra = M.reconcile(cube, f, null).acct, ad = M.ads(cube, { from: f.from, to: f.to, shop: f.shop, ent: '' });
    if (ra.n && ra.amount > 0 && ad.n && ad.cost / ra.amount < 0.95) out.warn.push('Báo cáo chiến dịch mới phủ ' + Math.round(ad.cost / ra.amount * 100) + '% chi phí theo file Cost (' + M.fmtMoney(ad.cost) + ' / ' + M.fmtMoney(ra.amount) + '): ROAS chỉ phản ánh phần này. Cần tải thêm báo cáo GMV Max hoặc báo cáo tùy chỉnh của các tài khoản còn lại.');
    out.missReq = out.rows.filter(function (r) { return r.need === 'req' && r.st !== 'ok'; });
    out.missOpt = out.rows.filter(function (r) { return r.need === 'opt' && r.st !== 'ok'; });
    out.ready = !out.missReq.length;
    return out;
  };
  /* Danh sách việc tải – văn bản để gửi nhân sự */
  Y.todoText = function (chk) {
    var L = ['CẦN TẢI CHO BÁO CÁO ' + Y.label(chk.from, chk.to).toUpperCase(), ''], i = 0;
    chk.missReq.concat(chk.missOpt.filter(function (r) { return !r.manual; })).forEach(function (r) {
      L.push(++i + '. ' + r.label + (r.shop ? ' – ' + r.shop : '') + (r.need === 'opt' ? ' (nên có)' : '') + ': ' + r.todo.map(Y.fmtRange).join('; ')); L.push('   ' + r.how + (r.ref ? ' (hướng dẫn mục ' + r.ref + ')' : ''));
      if (r.name) L.push('   Đặt tên file: ' + r.todo.map(function (c) { return r.name + '_' + c.from.replace(/-/g, '') + '-' + c.to.replace(/-/g, '') + '.xlsx'; }).join('; '));
    });
    return i ? L.join('\n') : 'Đã đủ file cho báo cáo ' + Y.label(chk.from, chk.to) + '.';
  };
  /* Số tổng để so với màn hình TikTok – bắt lỗi tải thiếu mà phép kiểm tra trong Excel không thấy được */
  Y.TOTALS = [{ k: 'gmv', label: 'GMV (Phân tích cửa hàng)' }, { k: 'stl', label: 'Tổng số tiền quyết toán' }, { k: 'cost', label: 'Tổng chi phí QC (Cost, cộng các BC)' }];
  Y.totals = function (cube, f) {
    var s = M.shop(cube, f), r = M.settlementReport(cube, f), a = M.reconcile(cube, f, null).acct;
    return { gmv: s.n ? s.gmv : null, stl: r.n ? r.t.settlement_total : null, cost: a.n ? a.amount : null };
  };
  Y.totalKey = function (f) { return f.from + '~' + f.to + '|' + (f.shop || ''); };

  root.TTSY = Y;
})(typeof window !== 'undefined' ? window : self);
