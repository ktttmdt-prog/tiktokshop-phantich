/* Sổ Excel cho ban lãnh đạo (đi kèm báo cáo .html): trang tóm tắt, kết quả kinh doanh, doanh số, quảng cáo, đối chiếu, kiểm tra.
   - Mọi con số là CÔNG THỨC lấy từ các sheet “DL …” (số liệu tổng hợp, không có mã đơn, không có thông tin khách hàng).
   - Giá trị lưu sẵn trong ô lấy từ bộ tính của báo cáo .html; sheet “Kiểm tra” so hai cách tính với nhau.
   - Chỉ dùng dữ liệu đã tổng hợp (cube) nên người nhận không thể truy ra đơn hàng hay khách hàng. */
(function (root) {
  'use strict';
  var M = root.TTSM, V = root.TTSV, X = root.TTSX, S = X.S, R = {};
  var NA = 'Chưa có số liệu', UNDEF = 'Không xác định', DASH = '–';
  function q(s) { return '"' + String(s).replace(/"/g, '""') + '"'; }
  function num(x) { return typeof x === 'number' && isFinite(x); }
  function r0(x) { return Math.sign(x) * Math.round(Math.abs(x)); }
  function L(c) { return X.col(c); }
  var PER = [['TuNgay', 'DenNgay'], ['TuNgay0', 'DenNgay0']];
  // SUMIFS/COUNTIFS các dòng nằm trọn trong kỳ p (0 = kỳ này, 1 = kỳ trước)
  function sumP(name, a, b, p, extra) { return 'SUMIFS(' + name + ',' + a + ',">="&' + PER[p][0] + ',' + b + ',"<="&' + PER[p][1] + (extra ? ',' + extra : '') + ')'; }
  function cntP(a, b, p, extra) { return 'COUNTIFS(' + a + ',">="&' + PER[p][0] + ',' + b + ',"<="&' + PER[p][1] + (extra ? ',' + extra : '') + ')'; }
  function guard(cnt, f) { return 'IF(' + cnt + '=0,' + q(NA) + ',' + f + ')'; }
  function ratioF(a, b) { return 'IF(AND(ISNUMBER(' + a + '),ISNUMBER(' + b + ')),IF(' + b + '=0,' + q(UNDEF) + ',' + a + '/' + b + '),' + q(NA) + ')'; }
  function ratioV(a, b) { return num(a) && num(b) ? (b === 0 ? UNDEF : a / b) : NA; }
  function chgF(a, b) { return 'IF(AND(ISNUMBER(' + a + '),ISNUMBER(' + b + ')),IF(' + b + '=0,' + q(DASH) + ',(' + a + '-' + b + ')/ABS(' + b + ')),' + q(DASH) + ')'; }
  function chgV(a, b) { return num(a) && num(b) && b !== 0 ? (a - b) / Math.abs(b) : DASH; }
  // % thay đổi so BÌNH QUÂN NGÀY (kỳ này 5 ngày, kỳ trước 7 ngày vẫn so được); khoản trừ (số âm) so theo độ lớn – chi phí tăng ghi dấu +
  function dayChgF(a, b, n) { var d1 = 'SoNgay' + n, d0 = 'SoNgay' + n + '0', x = a + '/' + d1, y = b + '/' + d0; return 'IF(AND(ISNUMBER(' + a + '),ISNUMBER(' + b + '),' + d1 + '>0,' + d0 + '>0),IF(' + b + '=0,' + q(DASH) + ',IF(AND(' + a + '<=0,' + b + '<0),ABS(' + x + ')-ABS(' + y + '),' + x + '-' + y + ')/ABS(' + y + ')),' + q(DASH) + ')'; }
  function dayChgV(a, b, d1, d0) { if (!num(a) || !num(b) || b === 0 || !d1 || !d0) return DASH; var x = a / d1, y = b / d0; return (a <= 0 && b < 0 ? Math.abs(x) - Math.abs(y) : x - y) / Math.abs(y); }
  function ptF(a, b) { return 'IF(AND(ISNUMBER(' + a + '),ISNUMBER(' + b + ')),' + a + '-' + b + ',' + q(DASH) + ')'; }
  function ptV(a, b) { return num(a) && num(b) ? a - b : DASH; }
  function orNA(cond, x) { return cond && x != null ? x : NA; }

  /* data: {cube (đã prepare), f, remaining, rankIndex, meta:{title, createdAt}} */
  R.build = function (data) {
    var f = data.f, cube = data.cube, ctx = V.compute(cube, f, { remaining: data.remaining, rankIndex: data.rankIndex }), br = M.brief(ctx);
    var pf = { from: br.prevFrom, to: br.prevTo, shop: f.shop, ent: '' };
    var c = { b: X.book(), f: f, pf: pf, cube: cube, ctx: ctx, br: br, meta: data.meta, checks: [], A: [ctx.ads, M.ads(cube, { from: pf.from, to: pf.to, shop: f.shop, ent: f.ent })], SH: [ctx.shop, M.shop(cube, pf)], OR: [ctx.orders, M.orders(cube, pf)], PL: [br.pl, br.plPrev], remaining: data.remaining || 0, controls: data.controls || [] };
    c.N = days(c);
    var dm = /^(\d{4})-(\d\d)-(\d\d) (\d\d:\d\d)/.exec(data.meta.createdAt || ''); c.meta = { title: data.meta.title, kind: data.meta.kind || '', createdAt: dm ? dm[3] + '/' + dm[2] + '/' + dm[1] + ' ' + dm[4] : data.meta.createdAt };
    var foot = data.meta.title + ' – lập ' + c.meta.createdAt;
    var cover = c.b.add('Tóm tắt');
    var pl = profit(c), sales = salesSheet(c), ads = adsDaily(c), camp = campaigns(c), ord = ordersSheet(c), rc = recon(c), ck = c.b.add('Kiểm tra');
    params(c); dataSheets(c); sources(c);
    checks(c, ck); summary(c, cover, sales, ads);
    c.b.sheets.forEach(function (s) { s.footer = foot; s.fit = true; });
    return X.build(c.b);
  };

  /* Số ngày có số liệu của từng nguồn, kỳ này và kỳ trước */
  function days(c) {
    var P = [c.f, c.pf], cnt = function (rows, f, date, ok) { var d = {}; rows.forEach(function (r) { var x = date(r); if (x && x >= f.from && x <= f.to && (!c.f.shop || r.shop === c.f.shop) && (!ok || ok(r))) d[x] = 1; }); return Object.keys(d).length; }, byDate = function (r) { return r.date; };
    return { Shop: P.map(function (f) { return cnt(c.cube._shop, f, byDate); }), DH: P.map(function (f) { return cnt(c.cube._ord, f, byDate); }),
      QC: P.map(function (f) { return cnt(c.cube._ads, f, function (r) { return r.from === r.to ? r.from : null; }, function (r) { return !c.f.ent || r.ent === c.f.ent; }); }),
      QT: c.PL.map(function (p) { return p ? p.days : 0; }) };
  }
  function dayF(n, p) {
    var rows = 'ROW(INDIRECT(' + PER[p][0] + '&":"&' + PER[p][1] + '))';
    if (n === 'QT') { var ok = '(QT_Tu>=' + PER[p][0] + ')*(QT_Den<=' + PER[p][1] + ')'; return 'IF(' + cntP('QT_Tu', 'QT_Den', p) + '=0,0,SUMPRODUCT(MAX(' + ok + '*QT_Den))-(1000000-SUMPRODUCT(MAX(' + ok + '*(1000000-QT_Tu))))+1)'; }
    return 'SUMPRODUCT(--(COUNTIFS(' + (n === 'Shop' ? 'Shop_Ngay,' + rows : n === 'DH' ? 'DH_Ngay,' + rows : 'QC_Tu,' + rows + ',QC_Den,' + rows + ',QC_Tinh,1') + ')>0))';
  }
  function head(c, s, title, notes, lastCol) {
    s.set(1, 0, title, S.Title); s.heights[1] = 24;
    s.set(2, 0, 'Kỳ này ' + M.fmtPeriod(c.f.from, c.f.to) + ' · kỳ trước ' + M.fmtPeriod(c.pf.from, c.pf.to) + ' · ' + c.ctx.shopLabel + (c.ctx.campLabel ? ' · chiến dịch: ' + c.ctx.campLabel : ''), S.Note);
    var r = 3; (notes || []).forEach(function (t) { s.set(r++, 0, t, S.Note); });
    s.grid = false; return r + 1;
  }
  function header(s, r, cols, widths) { cols.forEach(function (t, i) { s.set(r, i, t, S.HeadC); if (widths && widths[i]) s.widths[i] = widths[i]; }); s.freeze = r; s.titleRow = r; s.heights[r] = 32; }
  function name(c, s, n, r, col) { c.b.name(n, s.abs(r, col)); }
  function stat(s, ref, first) { s.cf.push({ ref: ref, f: 'LEFT(' + first + ',4)="KHỚP"', dxf: X.DXF.good }, { ref: ref, f: 'LEFT(' + first + ',4)="LỆCH"', dxf: X.DXF.bad }, { ref: ref, f: 'LEFT(' + first + ',7)="LƯU Ý:"&" "', dxf: X.DXF.warn }); }

  // ================= KẾT QUẢ KINH DOANH =================
  function profit(c) {
    var s = c.b.add('Kết quả kinh doanh'), P = c.PL, both = P[1] != null;
    s.tab = 'FF0CA30C';
    var r = head(c, s, 'KẾT QUẢ KINH DOANH KÊNH TIKTOK SHOP (theo tiền quyết toán)', ['Nguồn: báo cáo quyết toán của TikTok, file Chi phí Business Center, booking và giá vốn kế toán nhập. Khoản trừ ghi trong ngoặc. Đơn vị: đồng.', '“% thay đổi mỗi ngày” so bình quân ngày quyết toán: kỳ này ' + (c.N.QT[0] || 0) + ' ngày, kỳ trước ' + (c.N.QT[1] || 0) + ' ngày. So hai kỳ khác số ngày thì xem cột này và cột “% DT thuần”, không xem chênh lệch số tổng.']);
    header(s, r, ['STT', 'Chỉ tiêu', 'Kỳ này', '% DT thuần', 'Kỳ trước', '% DT thuần', 'Chênh lệch (số tổng)', '% thay đổi mỗi ngày', 'Cách tính / nguồn'], [6, 54, 19, 11, 19, 11, 19, 11, 62]);
    r++;
    if (!P[0]) {
      s.set(r, 0, '', S.Text); s.set(r, 1, 'Kỳ này chưa có báo cáo quyết toán của TikTok – chưa lập được kết quả kinh doanh', S.Bold);
      [2, 4].forEach(function (k) { s.set(r, k, NA, S.Center); });
      ['PL_DTThuan', 'PL_LaiGop', 'PL_TienVe', 'PL_HoanTien', 'PL_TienHang', 'PL_ChenhTien', 'PL_QC', 'PL_BK'].forEach(function (n) { name(c, s, n, r, 2); name(c, s, n + '0', r, 4); });
      return s;
    }
    var row = {}, no = 0;
    var QT = function (k, p) { return sumP('QT_' + k, 'QT_Tu', 'QT_Den', p); };
    var has = function (k) { return (c.cube.stlr.cols || []).indexOf(k) >= 0; };
    /* fF(p, C) → công thức của kỳ p (C = chữ cột); fV(pl) → giá trị để đối chiếu */
    function line(key, label, fF, fV, o) {
      o = o || {};
      var bold = o.tot, sub = o.sub, money = bold ? S.TotNeg : sub ? S.NegSub : S.Neg;
      s.set(r, 0, sub ? '' : String(++no), bold ? S.TotText : S.Center);
      s.set(r, 1, label, bold ? S.TotText : sub ? S.Indent : S.Text);
      [0, 1].forEach(function (p) {
        var col = p ? 4 : 2;
        if (p && !both) { s.set(r, col, NA, bold ? S.TotNeg : money); return; }
        var v = fV(P[p], p); s.fx(r, col, fF(p, L(col)), v == null ? NA : v, money);
      });
      [[2, 3], [4, 5]].forEach(function (x, p) {
        var a = L(x[0]) + r, b = L(x[0]) + '$' + row.net;
        
        var pv = p && !both ? null : fV(P[p], p);
        s.fx(r, x[1], 'IF(AND(ISNUMBER(' + a + '),ISNUMBER(' + b + ')),IF(' + b + '=0,' + q(DASH) + ',' + a + '/' + b + '),' + q(DASH) + ')', p && !both ? DASH : num(pv) && P[p].net ? pv / P[p].net : DASH, bold ? S.TotPct1 : S.Pct1);
      });
      var a0 = fV(P[0], 0), b0 = both ? fV(P[1], 1) : null;
      s.fx(r, 6, 'IF(AND(ISNUMBER(C' + r + '),ISNUMBER(E' + r + ')),C' + r + '-E' + r + ',' + q(DASH) + ')', num(a0) && num(b0) ? a0 - b0 : DASH, bold ? S.TotNeg : S.Diff);
      s.fx(r, 7, key === 'diff' ? q(DASH) : dayChgF('C' + r, 'E' + r, 'QT'), key === 'diff' ? DASH : dayChgV(a0, b0, c.N.QT[0], c.N.QT[1]), bold ? S.TotChg : S.Chg);
      s.set(r, 8, o.note || '', bold ? S.TotText : S.Text);
      row[key] = r; r++;
    }
    row.net = r + (has('gross_after') ? 1 : 0) + (has('refund_after') ? 1 : 0);
    if (has('gross_after')) line('gross', 'Tiền hàng (sau giảm giá của người bán)', function (p) { return QT('gross_after', p); }, function (x) { return x.gross || 0; }, { note: 'SUMIFS sheet DL Quyết toán' });
    if (has('refund_after')) line('refund', 'Hoàn tiền cho khách', function (p) { return QT('refund_after', p); }, function (x) { return x.refund; }, { note: 'SUMIFS sheet DL Quyết toán' });
    line('net', 'Doanh thu thuần', function (p) { return QT('revenue_total', p); }, function (x) { return x.net; }, { tot: 1, note: '“Tổng doanh thu” của TikTok = tiền hàng + hoàn tiền' });
    // các nhóm phí: dòng nhóm = tổng các dòng phí bên dưới
    M.STLR_GROUPS.forEach(function (g) {
      if (g.key === 'tax') return;
      var keys = g.keys.filter(has), pk = { platform: 'platform', promo: 'promo', creator: 'creator', ads: 'adsStl' }[g.key];
      if (!keys.length) return;
      var used = keys.filter(function (k) { return P[0].lines[k] || (both && P[1].lines[k]); });
      var gr = r, first = r + 1, lastR = r + used.length;
      line('g_' + g.key, g.label, function (p, C) { return used.length ? 'SUM(' + C + first + ':' + C + lastR + ')' : '0'; }, function (x) { return x[pk]; }, { note: g.hint });
      used.forEach(function (k) { line(k, M.STLR_LABEL[k] || k, function (p) { return QT(k, p); }, function (x) { return x.lines[k] || 0; }, { sub: 1 }); });
      row['g_' + g.key] = gr;
    });
    var gk = ['platform', 'promo', 'creator', 'ads'].filter(function (k) { return row['g_' + k]; });
    var taxKeys = ['vat_withheld', 'pit_withheld'].filter(has);
    var sumG = function (C) { return gk.map(function (k) { return C + row['g_' + k]; }).join('+') || '0'; };
    line('other', 'Phí khác chưa phân nhóm', function (p, C) { return 'ROUND(' + QT('fees_total', p) + '-(' + sumG(C) + ')' + taxKeys.map(function (k) { return '-' + QT(k, p); }).join('') + ',0)'; }, function (x) { return x.otherFees; }, { note: 'Tổng phí của TikTok − các nhóm phí trên − thuế khấu trừ thay' });
    line('adj', 'Điều chỉnh (bồi thường, phạt…)', function (p) { return has('adj_total') ? QT('adj_total', p) : '0'; }, function (x) { return x.adj; });
    line('after', 'Còn lại sau phí sàn', function (p, C) { return C + row.net + '+' + sumG(C) + '+' + C + row.other + '+' + C + row.adj; }, function (x) { return x.afterPlatform; }, { tot: 1, note: 'Doanh thu thuần + các khoản phí + điều chỉnh' });
    line('ad', 'Chi phí quảng cáo (gồm thuế nhà cung cấp tự thu)', function (p) {
      var qc = p ? sumP('QC_ChiPhi', 'QC_Tu', 'QC_Den', 1) : sumP('QC_ChiPhi', 'QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'), nq = p ? cntP('QC_Tu', 'QC_Den', 1) : cntP('QC_Tu', 'QC_Den', 0, 'QC_Tinh,1');
      return 'IF(' + cntP('TK_Tu', 'TK_Den', p) + '>0,-(' + sumP('TK_SoTien', 'TK_Tu', 'TK_Den', p) + '+' + sumP('TK_Thue', 'TK_Tu', 'TK_Den', p) + '),IF(' + nq + '>0,-' + qc + ',' + q(NA) + '))';
    }, function (x) { return x.adCost; }, { note: 'File Chi phí BC (gồm thuế); chưa có thì báo cáo chiến dịch' });
    line('bk', 'Booking nhà sáng tạo', function (p) { return '-' + sumP('BK_Phi', 'BK_Ngay', 'BK_Ngay', p); }, function (x) { return x.booking || 0; }, { note: 'SUMIFS sheet DL Booking' });
    line('before', 'Còn lại trước giá vốn', function (p, C) { return 'IF(ISNUMBER(' + C + row.ad + '),' + C + row.after + '+' + C + row.ad + '+' + C + row.bk + ',' + q(NA) + ')'; }, function (x) { return x.beforeCogs; }, { tot: 1 });
    line('cogs', 'Giá vốn hàng bán', function (p, C) { return 'IF(CachGiaVon' + (p ? '0' : '') + '="Thực tế",-' + sumP('GV_Von', 'GV_Tu', 'GV_Den', p) + ',IF(CachGiaVon' + (p ? '0' : '') + '="Tỷ lệ",-ROUND(TyLeGiaVon*' + C + row.net + ',0),' + q(NA) + '))'; }, function (x) { return x.cogs; }, { note: 'Thực tế: kế toán nhập đủ kỳ; Tỷ lệ: ước tính (sheet Tham số)' });
    line('contr', 'LÃI ĐÓNG GÓP CỦA KÊNH', function (p, C) { return 'IF(AND(ISNUMBER(' + C + row.before + '),ISNUMBER(' + C + row.cogs + ')),' + C + row.before + '+' + C + row.cogs + ',' + q(NA) + ')'; }, function (x) { return x.contribution; }, { tot: 1, note: 'Chưa trừ chi phí chung của công ty' });
    line('opex', 'Chi phí vận hành kênh', function (p) { return 'IF(AND(CachGiaVon' + (p ? '0' : '') + '="Thực tế",' + cntP('GV_Tu', 'GV_Den', p, 'GV_VanHanh,"<>0"') + '>0),-' + sumP('GV_VanHanh', 'GV_Tu', 'GV_Den', p) + ',' + q(NA) + ')'; }, function (x) { return x.opex || null; }, { note: 'Nhân sự LIVE, studio… (kế toán nhập)' });
    line('afterOpex', 'Lãi sau chi phí vận hành kênh', function (p, C) { return 'IF(AND(ISNUMBER(' + C + row.contr + '),ISNUMBER(' + C + row.opex + ')),' + C + row.contr + '+' + C + row.opex + ',' + q(NA) + ')'; }, function (x) { return x.opex ? x.afterOpex : null; }, { tot: 1 });
    line('tax', 'Thuế TikTok khấu trừ thay (không phải chi phí)', function (p) { return taxKeys.length ? taxKeys.map(function (k) { return QT(k, p); }).join('+') : '0'; }, function (x) { return x.taxWithheld; }, { note: 'GTGT, TNCN nộp thay' });
    line('cash', 'Tiền TikTok trả về', function (p) { return QT('settlement_total', p); }, function (x) { return x.settlement; }, { tot: 1, note: 'Số “Tổng tiền quyết toán” của TikTok' });
    line('diff', 'Kiểm tra: sau phí sàn + thuế khấu trừ − tiền trả về', function (p, C) { return 'ROUND(' + C + row.after + '+' + C + row.tax + '-' + C + row.cash + ',0)'; }, function (x) { return x.cashCheck; }, { note: 'Phải bằng 0' });
    [['PL_DTThuan', 'net'], ['PL_LaiGop', 'contr'], ['PL_TienVe', 'cash'], ['PL_ChenhTien', 'diff'], ['PL_QC', 'ad'], ['PL_BK', 'bk']].forEach(function (x) { name(c, s, x[0], row[x[1]], 2); name(c, s, x[0] + '0', row[x[1]], 4); });
    [['PL_TienHang', 'gross'], ['PL_HoanTien', 'refund']].forEach(function (x) { var t = row[x[1]]; if (t) { name(c, s, x[0], t, 2); name(c, s, x[0] + '0', t, 4); } });
    c.plRow = row; c.plSheet = s;
    c.br.warn.forEach(function (t, i) { s.set(r + 1 + i, 1, '! ' + t, S.Note); });
    // phép kiểm tra nội bộ
    if (row.gross && row.refund) c.checks.push(['Doanh thu thuần = tiền hàng + hoàn tiền', 'PL_DTThuan', 'PL_TienHang+PL_HoanTien', P[0].net, (P[0].gross || 0) + P[0].refund, 1]);
    c.checks.push(['Tiền TikTok trả về = còn lại sau phí sàn + thuế khấu trừ thay', 'PL_TienVe', s.abs(row.after, 2) + '+' + s.abs(row.tax, 2), P[0].settlement, P[0].afterPlatform + P[0].taxWithheld, 1]);
    var ak = M.STLR_ADJ.filter(has); if (ak.length && has('adj_total')) c.checks.push(['Điều chỉnh: tổng = cộng từng loại bồi thường, phạt', sumP('QT_adj_total', 'QT_Tu', 'QT_Den', 0), ak.map(function (k) { return sumP('QT_' + k, 'QT_Tu', 'QT_Den', 0); }).join('+'), P[0].adj, ak.reduce(function (t, k) { return t + (c.ctx.stlr.t[k] || 0); }, 0), 0]);
    c.checks.push(['Tổng phí TikTok = cộng từng loại phí + thuế khấu trừ (không có phí chưa phân nhóm)', sumP('QT_fees_total', 'QT_Tu', 'QT_Den', 0), sumP('QT_fees_total', 'QT_Tu', 'QT_Den', 0) + '-' + s.abs(row.other, 2), c.ctx.stlr.t.fees_total || 0, (c.ctx.stlr.t.fees_total || 0) - P[0].otherFees, 0]);
    return s;
  }

  // ================= DOANH SỐ TOÀN SHOP =================
  function salesSheet(c) {
    var s = c.b.add('Doanh số theo ngày'), sp = c.SH[0], info = { has: sp.n > 0 };
    s.tab = 'FF0CA30C';
    var r = head(c, s, 'DOANH SỐ TOÀN SHOP (Phân tích shop – mọi kênh, chưa trừ hủy/hoàn)', ['Mỗi ngày là công thức SUMIFS từ sheet DL Shop. Đơn vị: đồng.']);
    var CH = M.CHANNELS.map(function (x) { return x.label; });
    header(s, r, ['Ngày', 'GMV', 'Đơn hàng', 'Đơn SKU', 'Số món', 'AOV (GMV ÷ đơn)', 'SKU/đơn', 'Hoàn tiền', 'Lượt hiển thị SP', 'Lượt nhấp SP', 'CTR'].concat(CH.map(function (x) { return 'GMV ' + x; })), [13, 18, 12, 12, 12, 15, 9, 15, 15, 13, 9, 17, 17, 17, 17, 17]);
    r++;
    var first = r, ch = M.CHANNELS.map(function (x) { return x.k; });
    var col = [['GMV', 'gmv'], ['Don', 'orders'], ['SKU', 'sku'], ['Mon', 'items'], null, null, ['Hoan', 'refund'], ['HienThi', 'impr'], ['Nhap', 'clicks'], null].concat(ch.map(function (k, i) { return ['K' + (i + 1), k]; }));
    var days = {}; c.cube._shop.forEach(function (x) { if (x.date >= c.f.from && x.date <= c.f.to && (!c.f.shop || x.shop === c.f.shop)) days[x.date] = 1; });
    var list = Object.keys(days).sort(), src = c.cube._shop.filter(function (x) { return !c.f.shop || x.shop === c.f.shop; });
    function sumD(d, k) { var t = 0; src.forEach(function (x) { if (x.date === d) t += x[k] || 0; }); return t; }
    if (!list.length) { s.set(r, 0, NA, S.Center); r++; }
    list.forEach(function (d) {
      s.set(r, 0, d, S.Date);
      col.forEach(function (x, i) { if (x) s.fx(r, i + 1, 'SUMIFS(Shop_' + x[0] + ',Shop_Ngay,$A' + r + ')', sumD(d, x[1]), S.Money); });
      var g = sumD(d, 'gmv'), o = sumD(d, 'orders'), k = sumD(d, 'sku'), im = sumD(d, 'impr'), cl = sumD(d, 'clicks');
      s.fx(r, 5, 'IF(C' + r + '=0,' + q(UNDEF) + ',ROUND(B' + r + '/C' + r + ',0))', o ? r0(g / o) : UNDEF, S.Money); s.fx(r, 6, 'IF(C' + r + '=0,' + q(UNDEF) + ',D' + r + '/C' + r + ')', o ? k / o : UNDEF, S.Num2);
      s.fx(r, 10, 'IF(I' + r + '=0,' + q(UNDEF) + ',J' + r + '/I' + r + ')', im ? cl / im : UNDEF, S.Pct); r++;
    });
    var last = Math.max(first, r - 1), T = r;
    s.set(r, 0, 'TỔNG', S.TotText);
    col.forEach(function (x, i) { if (x) s.fx(r, i + 1, 'SUM(' + L(i + 1) + first + ':' + L(i + 1) + last + ')', sp[x[1]] || 0, S.TotMoney); });
    s.fx(r, 5, 'IF(C' + r + '=0,' + q(UNDEF) + ',ROUND(B' + r + '/C' + r + ',0))', sp.orders ? r0(sp.gmv / sp.orders) : UNDEF, S.TotMoney); s.fx(r, 6, 'IF(C' + r + '=0,' + q(UNDEF) + ',D' + r + '/C' + r + ')', sp.orders ? sp.sku / sp.orders : UNDEF, S.TotNum2);
    s.fx(r, 10, 'IF(I' + r + '=0,' + q(UNDEF) + ',J' + r + '/I' + r + ')', sp.impr ? sp.clicks / sp.impr : UNDEF, S.TotPct); r++;
    s.set(r, 0, 'Tỷ trọng', S.Text); ch.forEach(function (k, i) { s.fx(r, 11 + i, 'IF($B' + T + '=0,' + q(UNDEF) + ',' + L(11 + i) + T + '/$B' + T + ')', sp.gmv ? sp[k] / sp.gmv : UNDEF, S.Pct1); }); r++;
    name(c, s, 'Ngay_GMV', T, 1); name(c, s, 'Ngay_Don', T, 2);
    info.s = s; info.first = first; info.last = last; info.days = list; info.gmv = list.map(function (d) { return sumD(d, 'gmv'); });
    // theo tháng
    r += 1; s.set(r++, 0, 'Theo tháng (toàn bộ số liệu có trong báo cáo)', S.Section);
    ['Tháng', 'GMV', 'Đơn hàng', 'Đơn SKU', 'Số món', 'AOV', 'SKU/đơn', 'Hoàn tiền'].forEach(function (t, i) { s.set(r, i, t, S.HeadC); }); r++;
    var all = M.shop(c.cube, { from: '0000-01-01', to: '9999-12-31', shop: c.f.shop });
    all.byMonth.forEach(function (m) {
      s.set(r, 0, m.month + '-01', S.Month);
      [['GMV', m.gmv], ['Don', m.orders], ['SKU', m.sku], ['Mon', m.items]].forEach(function (x, i) { s.fx(r, 1 + i, 'SUMIFS(Shop_' + x[0] + ',Shop_Ngay,">="&$A' + r + ',Shop_Ngay,"<="&EOMONTH($A' + r + ',0))', x[1], S.Money); });
      s.fx(r, 5, 'IF(C' + r + '=0,' + q(UNDEF) + ',ROUND(B' + r + '/C' + r + ',0))', m.orders ? r0(m.gmv / m.orders) : UNDEF, S.Money); s.fx(r, 6, 'IF(C' + r + '=0,' + q(UNDEF) + ',D' + r + '/C' + r + ')', m.orders ? m.sku / m.orders : UNDEF, S.Num2);
      s.fx(r, 7, 'SUMIFS(Shop_Hoan,Shop_Ngay,">="&$A' + r + ',Shop_Ngay,"<="&EOMONTH($A' + r + ',0))', m.refund, S.Money); r++;
    });
    if (sp.n) {
      c.checks.push(['GMV: cộng từng ngày = tổng dữ liệu trong kỳ', 'Ngay_GMV', sumP('Shop_GMV', 'Shop_Ngay', 'Shop_Ngay', 0), sp.gmv, sp.gmv, 1]);
      c.checks.push(['Đơn hàng: cộng từng ngày = tổng dữ liệu trong kỳ', 'Ngay_Don', sumP('Shop_Don', 'Shop_Ngay', 'Shop_Ngay', 0), sp.orders, sp.orders, 1]);
      c.checks.push(['GMV = tổng 5 kênh bán (chênh lệch là phần TikTok không gắn kênh)', 'Ngay_GMV', ch.map(function (k, i) { return s.abs(T, 11 + i); }).join('+'), sp.gmv, sp.chSum, 0]);
    }
    return info;
  }

  // ================= QUẢNG CÁO =================
  function bandF(x, th) {
    var k = th.length, inner = '"Từ "&MocROAS_' + k + '&" trở lên"';
    for (var i = k; i >= 1; i--) inner = 'IF(' + x + '<MocROAS_' + i + ',' + (i === 1 ? '"Dưới "&MocROAS_1' : '"Từ "&MocROAS_' + (i - 1) + '&" đến dưới "&MocROAS_' + i) + ',' + inner + ')';
    return 'IF(ISNUMBER(' + x + '),' + inner + ',' + q(UNDEF) + ')';
  }
  function bandV(x, th) { if (!num(x)) return UNDEF; var i = 0; while (i < th.length && x >= th[i]) i++; return !i ? 'Dưới ' + th[0] : i === th.length ? 'Từ ' + th[i - 1] + ' trở lên' : 'Từ ' + th[i - 1] + ' đến dưới ' + th[i]; }
  function adsDaily(c) {
    var s = c.b.add('Quảng cáo theo ngày'), a = c.A[0], th = c.ctx.thresholds, info = { has: a.n > 0 };
    s.tab = 'FF1F4E79';
    var r = head(c, s, 'QUẢNG CÁO THEO NGÀY', ['ROAS = doanh thu gộp theo báo cáo quảng cáo ÷ chi phí; CIR = chi phí ÷ doanh thu gộp. Dòng tổng tính lại từ số tổng, không lấy trung bình.']);
    header(s, r, ['Ngày', 'Chi phí Ads', 'Doanh thu gộp', 'Đơn SKU', 'Chi phí/đơn SKU', 'ROAS', 'CIR', 'Trạng thái'], [24, 18, 20, 12, 17, 10, 10, 26]);
    r++;
    var first = r;
    if (!a.byDay.length) { s.set(r, 0, NA, S.Center); r++; }
    function missing(fn) { return a.rows.some(function (x) { return fn(x) && x.sku == null && x.cost + x.rev > 0; }); }
    function ratios(rr, cost, rev, sku, tot, missF, miss) {
      s.fx(rr, 4, 'IF(' + missF + '>0,' + q('Thiếu số đơn') + ',IF(D' + rr + '=0,' + q(UNDEF) + ',ROUND(B' + rr + '/D' + rr + ',0)))', miss ? 'Thiếu số đơn' : sku ? r0(cost / sku) : UNDEF, tot ? S.TotMoney : S.Money);
      s.fx(rr, 5, 'IF(B' + rr + '=0,' + q(UNDEF) + ',C' + rr + '/B' + rr + ')', cost ? rev / cost : UNDEF, tot ? S.TotNum2 : S.Num2);
      s.fx(rr, 6, 'IF(C' + rr + '=0,' + q(UNDEF) + ',B' + rr + '/C' + rr + ')', rev ? cost / rev : UNDEF, tot ? S.TotPct : S.Pct);
      s.fx(rr, 7, bandF('F' + rr, th), bandV(cost ? rev / cost : null, th), tot ? S.TotText : S.Text);
    }
    a.byDay.forEach(function (d) {
      s.set(r, 0, d.date, S.Date);
      [['QC_ChiPhi', d.cost], ['QC_DoanhThu', d.rev], ['QC_Don', d.sku]].forEach(function (x, i) { s.fx(r, 1 + i, 'SUMIFS(' + x[0] + ',QC_Tu,$A' + r + ',QC_Den,$A' + r + ',QC_Tinh,1)', x[1], S.Money); });
      ratios(r, d.cost, d.rev, d.sku, false, 'SUMIFS(QC_ThieuDon,QC_Tu,$A' + r + ',QC_Den,$A' + r + ',QC_Tinh,1)', missing(function (x) { return x.from === d.date && x.to === d.date; })); r++;
    });
    var last = Math.max(first, r - 1), pl = { cost: 0, rev: 0, sku: 0 };
    a.periodLevel.forEach(function (x) { pl.cost += x.cost; pl.rev += x.rev; pl.sku += x.sku || 0; });
    s.set(r, 0, 'Số liệu cấp kỳ (không chia ngày)', S.Text);
    [['QC_ChiPhi', pl.cost], ['QC_DoanhThu', pl.rev], ['QC_Don', pl.sku]].forEach(function (x, i) { s.fx(r, 1 + i, 'SUMPRODUCT((QC_Tu<>QC_Den)*(QC_Tu>=TuNgay)*(QC_Den<=DenNgay)*(QC_Tinh=1),' + x[0] + ')', x[1], S.Money); });
    ratios(r, pl.cost, pl.rev, pl.sku, false, 'SUMPRODUCT((QC_Tu<>QC_Den)*(QC_Tu>=TuNgay)*(QC_Den<=DenNgay)*(QC_Tinh=1),QC_ThieuDon)', missing(function (x) { return x.from !== x.to; })); r++;
    s.set(r, 0, 'TỔNG', S.TotText);
    [a.cost, a.rev, a.sku].forEach(function (v, i) { s.fx(r, 1 + i, 'SUM(' + L(1 + i) + first + ':' + L(1 + i) + (r - 1) + ')', v, S.TotMoney); });
    ratios(r, a.cost, a.rev, a.sku, true, sumP('QC_ThieuDon', 'QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'), missing(function () { return true; }));
    name(c, s, 'Ngay_QC', r, 1); name(c, s, 'Ngay_DTQC', r, 2); name(c, s, 'Ngay_DonQC', r, 3);
    s.filter = null;
    info.s = s; info.first = first; info.last = last; info.days = a.byDay.map(function (d) { return d.date; }); info.cost = a.byDay.map(function (d) { return d.cost; }); info.rev = a.byDay.map(function (d) { return d.rev; });
    if (a.n) {
      var QP = function (n) { return sumP(n, 'QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'); };
      c.checks.push(['Chi phí quảng cáo: theo ngày = tổng dữ liệu', 'Ngay_QC', QP('QC_ChiPhi'), a.cost, a.cost, 1]);
      c.checks.push(['Doanh thu quảng cáo: theo ngày = tổng dữ liệu', 'Ngay_DTQC', QP('QC_DoanhThu'), a.rev, a.rev, 1]);
    }
    return info;
  }
  function campaigns(c) {
    var s = c.b.add('Chiến dịch'), a = c.A[0], th = c.ctx.thresholds, ti = c.ctx.rankIndex;
    s.tab = 'FF1F4E79';
    var r = head(c, s, 'CHIẾN DỊCH QUẢNG CÁO – xếp theo doanh thu còn thiếu so với mốc ROAS ' + th[ti], ['Còn thiếu = MAX(0, mốc × chi phí − doanh thu gộp). Mốc ROAS là ô vàng ở sheet Tham số: sửa là tính lại.']);
    header(s, r, ['Mã', 'Tên chiến dịch', 'Chi phí Ads', 'Doanh thu gộp', 'Đơn SKU', 'ROAS', 'Trạng thái'].concat(th.map(function (t, i) { return 'Còn thiếu để đạt mốc ' + (i + 1); })), [9, 48, 18, 20, 12, 10, 26, 20, 20, 20, 20]);
    th.forEach(function (t, i) { s.fx(r, 7 + i, '"Còn thiếu để đạt mốc "&MocROAS_' + (i + 1), 'Còn thiếu để đạt mốc ' + t, S.HeadC); });
    r++; var first = r, ids = codes(c);
    a.byCampaign.slice().sort(function (x, y) { return (y.cost > 0 ? y.short[ti] : -1) - (x.cost > 0 ? x.short[ti] : -1) || y.cost - x.cost; }).forEach(function (x) {
      s.set(r, 0, ids[x.ent], S.Center); s.set(r, 1, x.name, S.Text);
      [['QC_ChiPhi', x.cost], ['QC_DoanhThu', x.rev], ['QC_Don', x.sku]].forEach(function (y, i) { s.fx(r, 2 + i, sumP(y[0], 'QC_Tu', 'QC_Den', 0, 'QC_Ma,$A' + r), y[1], S.Money); });
      s.fx(r, 5, 'IF(C' + r + '=0,' + q(UNDEF) + ',D' + r + '/C' + r + ')', x.cost ? x.rev / x.cost : UNDEF, S.Num2); s.fx(r, 6, bandF('F' + r, th), bandV(x.cost ? x.rev / x.cost : null, th), S.Text);
      th.forEach(function (t, i) { s.fx(r, 7 + i, 'IF(C' + r + '=0,' + q(UNDEF) + ',MAX(0,ROUND(MocROAS_' + (i + 1) + '*C' + r + '-D' + r + ',0)))', x.cost ? Math.max(0, r0(t * x.cost - x.rev)) : UNDEF, S.Money); });
      r++;
    });
    if (!a.byCampaign.length) { s.set(r, 1, NA, S.Center); r++; }
    var last = r - 1;
    s.set(r, 0, '', S.TotText); s.set(r, 1, 'TỔNG (tính lại từ số tổng)', S.TotText);
    [a.cost, a.rev, a.sku].forEach(function (v, i) { s.fx(r, 2 + i, 'SUM(' + L(2 + i) + first + ':' + L(2 + i) + last + ')', v, S.TotMoney); });
    s.fx(r, 5, 'IF(C' + r + '=0,' + q(UNDEF) + ',D' + r + '/C' + r + ')', a.cost ? a.rev / a.cost : UNDEF, S.TotNum2); s.fx(r, 6, bandF('F' + r, th), bandV(a.cost ? a.rev / a.cost : null, th), S.TotText);
    th.forEach(function (t, i) { s.fx(r, 7 + i, 'IF(C' + r + '=0,' + q(UNDEF) + ',MAX(0,ROUND(MocROAS_' + (i + 1) + '*C' + r + '-D' + r + ',0)))', a.cost ? Math.max(0, r0(t * a.cost - a.rev)) : UNDEF, S.TotMoney); });
    name(c, s, 'CD_ChiPhi', r, 2); name(c, s, 'CD_DoanhThu', r, 3);
    if (a.n) {
      c.checks.push(['Chi phí quảng cáo: theo chiến dịch = theo ngày', 'CD_ChiPhi', 'Ngay_QC', a.cost, a.cost, 1]);
      c.checks.push(['Doanh thu quảng cáo: theo chiến dịch = theo ngày', 'CD_DoanhThu', 'Ngay_DTQC', a.rev, a.rev, 1]);
    }
    return s;
  }
  // mã ngắn CD001… thay cho ID chiến dịch (ID 16–19 chữ số: Excel chỉ giữ 15 chữ số nên SUMIFS theo ID sẽ cộng nhầm)
  function codes(c) {
    if (c.codes) return c.codes; c.codes = {};
    var i = 0; c.cube._ads.forEach(function (r) { if (!c.f.shop || r.shop === c.f.shop) { var e = r.ent || ''; if (!c.codes[e]) { i++; c.codes[e] = 'CD' + ('00' + i).slice(-3); } } });
    return c.codes;
  }

  // ================= ĐƠN HÀNG =================
  function ordersSheet(c) {
    var s = c.b.add('Đơn hàng'), O = c.OR, n0 = cntP('DH_Ngay', 'DH_Ngay', 0), n1 = cntP('DH_Ngay', 'DH_Ngay', 1);
    var r = head(c, s, 'ĐƠN HÀNG (theo ngày tạo đơn, mỗi đơn tính 1 lần)', ['Tỷ lệ hủy = đơn hủy ÷ đơn có trạng thái. Tỷ lệ hoàn = đơn hoàn ÷ đơn không hủy, đã thanh toán.']);
    header(s, r, ['Chỉ tiêu', 'Kỳ này', 'Kỳ trước', 'Thay đổi', 'Cách tính'], [46, 20, 20, 14, 60]); r++;
    var row = {};
    function line(k, label, fF, fV, st, o) {
      o = o || {}; s.set(r, 0, label, o.tot ? S.TotText : S.Text);
      [0, 1].forEach(function (p) { s.fx(r, 1 + p, fF(p, L(1 + p)), O[p].n ? (fV(O[p]) == null ? NA : fV(O[p])) : NA, st); });
      var a = O[0].n ? fV(O[0]) : null, b = O[1].n ? fV(O[1]) : null;
      if (o.pct) s.fx(r, 3, ptF('B' + r, 'C' + r), ptV(a, b), S.Chg); else s.fx(r, 3, dayChgF('B' + r, 'C' + r, 'DH'), dayChgV(a, b, c.N.DH[0], c.N.DH[1]), S.Chg);
      s.set(r, 4, o.note || (o.pct ? 'Thay đổi tính bằng điểm %' : 'Thay đổi so bình quân ngày'), S.Text); row[k] = r; r++;
    }
    function base(k, n, label, st) { line(k, label, function (p) { return guard(p ? n1 : n0, sumP('DH_' + n, 'DH_Ngay', 'DH_Ngay', p)); }, function (o) { return o[k]; }, st || S.Money); }
    base('orders', 'Don', 'Số đơn hàng'); base('skuLines', 'SKU', 'Số đơn SKU (dòng)'); base('qty', 'SL', 'Số lượng sản phẩm'); base('orderAmt', 'GiaTri', 'Giá trị đơn hàng');
    base('cancelOrders', 'Huy', 'Đơn hủy'); base('cancelAmt', 'GTHuy', 'Giá trị đơn hủy'); base('retOrders', 'Hoan', 'Đơn hoàn / trả'); base('refundAmt', 'TienHoan', 'Tiền hoàn');
    base('unpaidOrders', 'ChuaTT', 'Đơn chưa thanh toán'); base('unpaidAmt', 'GTChuaTT', 'Giá trị chưa thanh toán'); base('unknownOrders', 'KhongRo', 'Đơn không rõ trạng thái'); base('unknownAmt', 'GTKhongRo', 'Giá trị không rõ trạng thái');
    // điều kiện giống báo cáo .html: thiếu cột trạng thái / giá trị / hoàn tiền thì không tính tỷ lệ
    var flag = function (n, p) { return 'SUMIFS(DH_' + n + ',DH_Ngay,">="&' + PER[p][0] + ',DH_Ngay,"<="&' + PER[p][1] + ')>0'; };
    var R2 = function (a, b, cond) { return 'IF(AND(ISNUMBER(' + a + '),' + cond + '),IF((' + b + ')>0,' + a + '/(' + b + '),' + q(NA) + '),' + q(NA) + ')'; };
    line('net', 'Doanh số sau hoàn / hủy', function (p, C) { return 'IF(AND(ISNUMBER(' + C + row.orderAmt + '),' + flag('CoTT', p) + ',' + flag('CoGT', p) + ',' + flag('CoHoan', p) + '),IF(' + C + row.orderAmt + '>' + C + row.unknownAmt + ',' + C + row.orderAmt + '-' + C + row.unknownAmt + '-' + C + row.cancelAmt + '-' + C + row.unpaidAmt + '-' + C + row.refundAmt + ',' + q(NA) + '),' + q(NA) + ')'; }, function (o) { return o.netSales; }, S.TotMoney, { tot: 1, note: 'Giá trị đơn − không rõ − hủy − chưa thanh toán − hoàn' });
    line('cr', 'Tỷ lệ hủy theo số đơn', function (p, C) { return R2(C + row.cancelOrders, C + row.orders + '-' + C + row.unknownOrders, flag('CoTT', p)); }, function (o) { return o.cancelRateCount; }, S.Pct, { pct: 1 });
    line('cv', 'Tỷ lệ hủy theo giá trị', function (p, C) { return R2(C + row.cancelAmt, C + row.orderAmt + '-' + C + row.unknownAmt, flag('CoTT', p) + ',' + flag('CoGT', p)); }, function (o) { return o.cancelRateValue; }, S.Pct, { pct: 1 });
    line('rr', 'Tỷ lệ hoàn theo số đơn', function (p, C) { return R2(C + row.retOrders, C + row.orders + '-' + C + row.unknownOrders + '-' + C + row.cancelOrders + '-' + C + row.unpaidOrders, flag('CoTT', p)); }, function (o) { return o.returnRateCount; }, S.Pct, { pct: 1 });
    line('rv', 'Tỷ lệ hoàn theo giá trị', function (p, C) { return R2(C + row.refundAmt, C + row.orderAmt + '-' + C + row.unknownAmt + '-' + C + row.cancelAmt + '-' + C + row.unpaidAmt, flag('CoTT', p) + ',' + flag('CoGT', p) + ',' + flag('CoHoan', p)); }, function (o) { return o.returnRateValue; }, S.Pct, { pct: 1 });
    [['DH_TyLeHuy', 'cr'], ['DH_TyLeHoan', 'rr'], ['DH_DoanhSoSau', 'net']].forEach(function (x) { name(c, s, x[0], row[x[1]], 1); name(c, s, x[0] + '0', row[x[1]], 2); });
    return s;
  }

  // ================= ĐỐI CHIẾU =================
  var CAT = { ads: 'Quảng cáo (TikTok Ads)', platform: 'Phí dịch vụ / phí sàn TikTok Shop', creator: 'Hoa hồng nhà sáng tạo', other: 'Khác' };
  var TXL = { topup: 'Nạp tiền', billpay: 'Thanh toán hóa đơn', transfer: 'Chuyển số dư nội bộ', credit: 'Tăng/giảm số dư tín dụng', promo: 'Khuyến mãi', refund: 'Hoàn tiền', other: 'Khác' };
  function recon(c) {
    var s = c.b.add('Đối chiếu'), rc = c.ctx.rec, t = rc.topup, a = c.A[0];
    var r = head(c, s, 'ĐỐI CHIẾU CHI PHÍ QUẢNG CÁO VÀ TIỀN TRẢ TIKTOK', ['So các nguồn độc lập với nhau. Chênh lệch chỉ có ý nghĩa khi kỳ của hai nguồn trùng nhau.']);
    header(s, r, ['Chỉ tiêu', 'Giá trị', 'Nguồn / cách tính'], [62, 22, 78]); r++;
    function line(label, f, v, note, tot) { s.set(r, 0, label, tot ? S.TotText : S.Text); s.fx(r, 1, f, v, tot ? S.TotNeg : S.Neg); s.set(r, 2, note || '', tot ? S.TotText : S.Text); return r++; }
    var nT = cntP('TK_Tu', 'TK_Den', 0), nQ = cntP('QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'), nH = cntP('HD_Tu', 'HD_Den', 0), nN = cntP('NT_Ngay', 'NT_Ngay', 0);
    var rA = line('Chi phí theo báo cáo chiến dịch (dashboard)', guard(nQ, 'Ngay_QC'), orNA(a.n, a.cost), 'Sheet Quảng cáo theo ngày');
    var rB = line('Chi phí theo file Chi phí Business Center (chưa thuế)', guard(nT, sumP('TK_SoTien', 'TK_Tu', 'TK_Den', 0)), orNA(rc.acct.n, rc.acct.amount), 'Sheet DL Chi phí QC');
    line('Thuế ước tính (file Chi phí)', guard(nT, sumP('TK_Thue', 'TK_Tu', 'TK_Den', 0)), orNA(rc.acct.n, rc.acct.tax), 'Thể hiện riêng');
    line('Chênh lệch file Chi phí − dashboard', ptF('B' + rB, 'B' + rA), rc.acct.n && a.n ? rc.acct.amount - a.cost : DASH, '', true);
    var cat = {}; rc.invByCat.forEach(function (x) { cat[x.category] = x; });
    var rN = line('Hóa đơn quảng cáo – tiền trước thuế', guard(nH, sumP('HD_Net', 'HD_Tu', 'HD_Den', 0, 'HD_Nhom,' + q(CAT.ads))), rc.invAll.length ? (cat.ads ? cat.ads.net : 0) : NA, 'Sheet DL Hóa đơn');
    var rV = line('Hóa đơn quảng cáo – tiền thuế', guard(nH, sumP('HD_Thue', 'HD_Tu', 'HD_Den', 0, 'HD_Nhom,' + q(CAT.ads))), rc.invAll.length ? (cat.ads ? cat.ads.tax : 0) : NA, '');
    ['platform', 'creator', 'other'].forEach(function (k) { if (cat[k]) line('Hóa đơn ' + CAT[k] + ' – tổng tiền', guard(nH, sumP('HD_Tong', 'HD_Tu', 'HD_Den', 0, 'HD_Nhom,' + q(CAT[k]))), cat[k].amount, ''); });
    var NT = function (x) { return guard(nN, sumP('NT_SoTien', 'NT_Ngay', 'NT_Ngay', 0, x)); };
    var r1 = line('Nạp tiền thành công', NT('NT_Nhom,' + q(TXL.topup) + ',NT_OK,1'), orNA(t.nAll, t.topup), 'Tính vào tiền thực trả');
    var r2 = line('Thanh toán hóa đơn bằng thẻ / chuyển khoản', NT('NT_Nhom,' + q(TXL.billpay) + ',NT_OK,1,NT_ThanhToan,"<>Số dư"'), orNA(t.nAll, t.billCard), 'Tính vào tiền thực trả');
    line('Thanh toán hóa đơn trả từ số dư', NT('NT_Nhom,' + q(TXL.billpay) + ',NT_OK,1,NT_ThanhToan,' + q('Số dư')), orNA(t.nAll, t.billBalance), 'Không tính – đã tính khi nạp');
    line('Chuyển số dư nội bộ (ròng)', NT('NT_Nhom,' + q(TXL.transfer) + ',NT_OK,1'), orNA(t.nAll, t.transferNet), 'Không tính');
    line('Tín dụng khuyến mãi', NT('NT_Nhom,' + q(TXL.promo) + ',NT_OK,1'), orNA(t.nAll, t.promo), 'Không tính');
    var r3 = line('TIỀN THỰC TRẢ TIKTOK ADS', 'IF(ISNUMBER(B' + r1 + '),B' + r1 + '+B' + r2 + ',' + q(NA) + ')', orNA(t.nAll, t.cashOut), 'Nạp tiền + thanh toán hóa đơn không trả từ số dư', true);
    name(c, s, 'DC_TienThucTra', r3, 1); name(c, s, 'DC_ChiPhiFile', rB, 1); name(c, s, 'DC_HDNet', rN, 1); name(c, s, 'DC_HDThue', rV, 1);
    return s;
  }

  // ================= THAM SỐ =================
  function params(c) {
    var s = c.b.add('Tham số'), r = head(c, s, 'THAM SỐ – ô màu vàng sửa được, cả sổ tự tính lại', ['Sửa ngày chỉ đúng khi ngày nằm trong khoảng dữ liệu của báo cáo. Sau khi sửa ngày, các dòng “so với báo cáo .html” ở sheet Kiểm tra sẽ báo LỆCH là bình thường.']);
    s.tab = 'FFFAB219'; s.widths[0] = 56; s.widths[1] = 22; s.widths[2] = 70;
    function p(label, v, st, n, note) { s.set(r, 0, label, S.Bold); s.set(r, 1, v, st); s.set(r, 2, note || '', S.Text); name(c, s, n, r, 1); r++; }
    p('Kỳ này – từ ngày', c.f.from, S.InDate, 'TuNgay'); p('Kỳ này – đến ngày', c.f.to, S.InDate, 'DenNgay');
    p('Kỳ trước – từ ngày', c.pf.from, S.InDate, 'TuNgay0'); p('Kỳ trước – đến ngày', c.pf.to, S.InDate, 'DenNgay0');
    p('Chiến dịch (mã CD…, để trống = tất cả)', c.f.ent ? codes(c)[c.f.ent] || '' : '', S.InText, 'MaCD', 'Mã ở sheet Chiến dịch');
    c.ctx.thresholds.forEach(function (t, i) { p('Mốc ROAS ' + (i + 1), t, S.InNum2, 'MocROAS_' + (i + 1), i ? 'Phải lớn hơn mốc trước' : 'Mốc thấp nhất'); });
    var m = function (x) { return !x ? 'Chưa có' : x.cogsMethod === 'actual' ? 'Thực tế' : x.cogsMethod === 'rate' ? 'Tỷ lệ' : 'Chưa có'; };
    p('Cách tính giá vốn – kỳ này', m(c.PL[0]), S.InText, 'CachGiaVon', 'Thực tế / Tỷ lệ / Chưa có'); p('Cách tính giá vốn – kỳ trước', m(c.PL[1]), S.InText, 'CachGiaVon0', 'Thực tế / Tỷ lệ / Chưa có');
    var rate = c.cube.mgmt && typeof c.cube.mgmt.cogsRate === 'number' ? c.cube.mgmt.cogsRate : 0;
    p('Tỷ lệ giá vốn ước tính (% doanh thu thuần)', rate, S.InPct, 'TyLeGiaVon', 'Chỉ dùng khi cách tính là “Tỷ lệ”');
    r++; s.set(r++, 0, 'Số ngày có số liệu (tự tính – dùng để so bình quân ngày)', S.Section);
    [['Shop', 'Phân tích shop'], ['DH', 'Đơn hàng'], ['QC', 'Báo cáo quảng cáo theo ngày'], ['QT', 'Quyết toán']].forEach(function (x) {
      [0, 1].forEach(function (k) {
        s.set(r, 0, x[1] + (k ? ' – kỳ trước' : ' – kỳ này'), S.Text);
        if (x[0] === 'QT' && !(c.cube.stlr.cols || []).slice(5).length) s.set(r, 1, 0, S.Money); else s.fx(r, 1, dayF(x[0], k), c.N[x[0]][k], S.Money);
        name(c, s, 'SoNgay' + x[0] + (k ? '0' : ''), r, 1); r++;
      });
    });
  }

  // ================= DỮ LIỆU NGUỒN =================
  function dataSheets(c) {
    var sh = function (r) { return !c.f.shop || r.shop === c.f.shop; }, nm = function (id) { return M.shopName(c.cube, id); }, ids = codes(c);
    function sheet(title, note, cols, rows) { // cols: {t, w, st, g(row), n (tên vùng), f(dòng)}
      var s = c.b.add(title); s.tab = 'FF8A97A6';
      s.set(1, 0, title.replace('DL ', 'Dữ liệu ') + ' – nguồn cho công thức', S.Title); s.set(2, 0, note + ' · ' + rows.length + ' dòng', S.Note);
      header(s, 4, cols.map(function (x) { return x.t; }), cols.map(function (x) { return x.w || 16; }));
      var r = 5; (rows.length ? rows : [null]).forEach(function (o) {
        cols.forEach(function (x, i) {
          if (x.f) { s.fx(r, i, x.f(r), o ? x.v(o) : x.v0, x.st || S.Text); return; }
          var v = o ? x.g(o) : null; s.set(r, i, v == null ? null : v, x.st || S.Text);
        }); r++;
      });
      if (!rows.length) s.set(7, 0, 'Kỳ này chưa nhập nguồn dữ liệu này.', S.Note);
      cols.forEach(function (x, i) { if (x.n) c.b.name(x.n, s.absRange(5, i, Math.max(r - 1, 6))); }); // ít nhất 2 dòng: SUMPRODUCT trên vùng 1 ô trả về #VALUE!
      if (rows.length) s.filter = 'A4:' + L(cols.length - 1) + (r - 1);
      s.grid = false; return s;
    }
    var g = function (k) { return function (o) { return o[k]; }; }, z = function (k) { return function (o) { return o[k] || 0; }; }, shop = { t: 'Shop', w: 24, g: function (o) { return nm(o.shop); } };
    var yn = { t: 'Ngày chưa kết thúc', w: 11, g: function (o) { return o.partial ? 'Có' : ''; } }, imp = { t: 'Lần nhập #', w: 9, st: S.Int, g: g('imp') };
    sheet('DL Quảng cáo', 'Báo cáo chiến dịch TikTok', [shop, { t: 'Từ ngày', w: 12, st: S.Date, g: g('from'), n: 'QC_Tu' }, { t: 'Đến ngày', w: 12, st: S.Date, g: g('to'), n: 'QC_Den' }, { t: 'Mã', w: 9, g: function (o) { return ids[o.ent || '']; }, n: 'QC_Ma' }, { t: 'Tên chiến dịch', w: 44, g: g('name') },
      { t: 'Chi phí', st: S.Money, g: z('cost'), n: 'QC_ChiPhi' }, { t: 'Doanh thu gộp', w: 18, st: S.Money, g: z('rev'), n: 'QC_DoanhThu' }, { t: 'Đơn SKU', w: 11, st: S.Money, g: g('sku'), n: 'QC_Don' },
      { t: 'ROAS', w: 9, st: S.Num2, f: function (r) { return 'IF(F' + r + '=0,' + q(UNDEF) + ',G' + r + '/F' + r + ')'; }, v: function (o) { return o.cost ? o.rev / o.cost : UNDEF; }, v0: UNDEF },
      { t: 'Tính (1/0)', w: 9, st: S.Int, n: 'QC_Tinh', f: function (r) { return 'IF(B' + r + '="",0,IF(OR(MaCD="",MaCD=D' + r + '),1,0))'; }, v: function (o) { return !c.f.ent || o.ent === c.f.ent ? 1 : 0; }, v0: 0 },
      { t: 'Thiếu số đơn (1/0)', w: 11, st: S.Int, n: 'QC_ThieuDon', f: function (r) { return 'IF(AND(H' + r + '="",F' + r + '+G' + r + '>0),1,0)'; }, v: function (o) { return o.sku == null && o.cost + o.rev > 0 ? 1 : 0; }, v0: 0 }, yn, imp], c.cube._ads.filter(sh));
    sheet('DL Shop', 'Phân tích shop (Shop Analytics) theo ngày', [{ t: 'Ngày', w: 12, st: S.Date, g: g('date'), n: 'Shop_Ngay' }, shop, { t: 'GMV', w: 18, st: S.Money, g: z('gmv'), n: 'Shop_GMV' }, { t: 'Đơn hàng', w: 12, st: S.Money, g: z('orders'), n: 'Shop_Don' }, { t: 'Đơn SKU', w: 12, st: S.Money, g: z('sku'), n: 'Shop_SKU' }, { t: 'Số món', w: 12, st: S.Money, g: z('items'), n: 'Shop_Mon' },
      { t: 'Hoàn tiền', st: S.Money, g: z('refund'), n: 'Shop_Hoan' }, { t: 'Lượt hiển thị SP', st: S.Money, g: z('impr'), n: 'Shop_HienThi' }, { t: 'Lượt nhấp SP', w: 13, st: S.Money, g: z('clicks'), n: 'Shop_Nhap' }]
      .concat(M.CHANNELS.map(function (x, i) { return { t: 'GMV ' + x.label, w: 17, st: S.Money, g: z(x.k), n: 'Shop_K' + (i + 1) }; })).concat([yn, imp]), c.cube._shop.filter(sh));
    sheet('DL Đơn hàng', 'File đơn hàng, đã gộp theo ngày – không có mã đơn, không có khách hàng', [{ t: 'Ngày', w: 12, st: S.Date, g: g('date'), n: 'DH_Ngay' }, shop].concat([['Đơn hàng', 'orders', 'Don'], ['Đơn SKU', 'skuLines', 'SKU'], ['Số lượng', 'qty', 'SL'], ['Giá trị đơn', 'orderAmt', 'GiaTri'], ['Đơn hủy', 'cancelOrders', 'Huy'], ['Giá trị hủy', 'cancelAmt', 'GTHuy'], ['Đơn hoàn', 'retOrders', 'Hoan'], ['Tiền hoàn', 'refundAmt', 'TienHoan'],
      ['Đơn chưa TT', 'unpaidOrders', 'ChuaTT'], ['Giá trị chưa TT', 'unpaidAmt', 'GTChuaTT'], ['Đơn không rõ', 'unknownOrders', 'KhongRo'], ['Giá trị không rõ', 'unknownAmt', 'GTKhongRo'], ['Có trạng thái', 'hasStatus', 'CoTT'], ['Có giá trị đơn', 'hasOrderAmt', 'CoGT'], ['Có tiền hoàn', 'hasRefund', 'CoHoan']].map(function (x) { return { t: x[0], w: 15, st: S.Money, g: z(x[1]), n: 'DH_' + x[2] }; })), c.cube._ord.filter(sh));
    var stKeys = (c.cube.stlr && c.cube.stlr.cols || []).slice(5);
    if (stKeys.length) sheet('DL Quyết toán', 'Báo cáo quyết toán của TikTok (mỗi dòng một kỳ)', [shop, { t: 'Từ ngày', w: 12, st: S.Date, g: g('from'), n: 'QT_Tu' }, { t: 'Đến ngày', w: 12, st: S.Date, g: g('to'), n: 'QT_Den' }].concat(stKeys.map(function (k) { return { t: M.STLR_LABEL[k] || { settlement_total: 'Tổng tiền quyết toán', revenue_total: 'Tổng doanh thu', gross_after: 'Tiền hàng sau giảm giá', gross_before: 'Tiền hàng trước giảm giá', seller_disc: 'Giảm giá của người bán', refund_after: 'Hoàn tiền sau giảm giá', refund_before: 'Hoàn tiền trước giảm giá', refund_seller_disc: 'Hoàn giảm giá của người bán', fees_total: 'Tổng phí', adj_total: 'Tổng điều chỉnh' }[k] || k, w: 18, st: S.Neg, g: z(k), n: 'QT_' + k }; })), c.cube._stlr.filter(sh));
    sheet('DL Chi phí QC', 'File Chi phí (Cost) của Business Center', [shop, { t: 'Từ ngày', w: 12, st: S.Date, g: g('from'), n: 'TK_Tu' }, { t: 'Đến ngày', w: 12, st: S.Date, g: g('to'), n: 'TK_Den' }, { t: 'Tài khoản', w: 36, g: g('accountName') }, { t: 'Loại', w: 22, g: g('type') }, { t: 'Chi phí', st: S.Money, g: z('amount'), n: 'TK_SoTien' }, { t: 'Thuế', st: S.Money, g: z('tax'), n: 'TK_Thue' }, imp], c.cube._acct.filter(sh));
    sheet('DL Nạp tiền', 'Giao dịch TikTok Ads, đã gộp theo ngày – không có số chứng từ', [{ t: 'Ngày', w: 12, st: S.Date, g: g('date'), n: 'NT_Ngay' }, { t: 'Tài khoản', w: 36, g: g('accountName') }, { t: 'Nhóm', w: 26, g: function (o) { return TXL[o.cls || 'other'] || o.cls; }, n: 'NT_Nhom' }, { t: 'Thanh toán', w: 16, g: function (o) { return o.pay || '(không ghi)'; }, n: 'NT_ThanhToan' }, { t: 'Thành công (1/0)', w: 12, st: S.Int, g: function (o) { return o.ok === 0 ? 0 : 1; }, n: 'NT_OK' }, { t: 'Số tiền', st: S.Neg, g: z('amount'), n: 'NT_SoTien' }], c.cube._topup.filter(sh));
    sheet('DL Hóa đơn', 'Hóa đơn TikTok, đã gộp theo nhóm', [{ t: 'Từ ngày', w: 12, st: S.Date, g: g('from'), n: 'HD_Tu' }, { t: 'Đến ngày', w: 12, st: S.Date, g: g('to'), n: 'HD_Den' }, { t: 'Nhóm', w: 36, g: function (o) { return CAT[o.category] || o.category; }, n: 'HD_Nhom' }, { t: 'Diễn giải', w: 36, g: g('description') }, { t: 'Số dòng', w: 9, st: S.Int, g: z('count') }, { t: 'Tổng tiền', st: S.Money, g: z('amount'), n: 'HD_Tong' }, { t: 'Tiền thuế', st: S.Money, g: z('tax'), n: 'HD_Thue' }, { t: 'Trước thuế', st: S.Money, g: z('net'), n: 'HD_Net' }, { t: 'Thuế TNCN', st: S.Money, g: z('pit') }], c.cube._inv.filter(sh));
    var ent = M.mgmtCosts(c.cube, { from: '0000-01-01', to: '9999-12-31', shop: c.f.shop }).entries;
    sheet('DL Giá vốn', 'Kế toán nhập theo kỳ', [{ t: 'Từ ngày', w: 12, st: S.Date, g: g('from'), n: 'GV_Tu' }, { t: 'Đến ngày', w: 12, st: S.Date, g: g('to'), n: 'GV_Den' }, { t: 'Giá vốn', w: 18, st: S.Money, g: z('cogs'), n: 'GV_Von' }, { t: 'Chi phí vận hành kênh', w: 18, st: S.Money, g: z('opex'), n: 'GV_VanHanh' }, { t: 'Ghi chú', w: 44, g: g('note') }], ent);
    sheet('DL Booking', 'Booking nhà sáng tạo', [{ t: 'Ngày', w: 12, st: S.Date, g: g('date'), n: 'BK_Ngay' }, { t: 'Kênh nhà sáng tạo', w: 34, g: g('creator') }, { t: 'Hình thức', w: 14, g: g('ctype') }, { t: 'Phí booking', st: S.Money, g: z('fee'), n: 'BK_Phi' }, { t: 'GMV ghi nhận', st: S.Money, g: g('gmv') }], c.cube._booking.filter(sh));
  }
  function sources(c) {
    var s = c.b.add('Nguồn dữ liệu'), r = head(c, s, 'CÁC LẦN NHẬP DỮ LIỆU', ['File gốc xuất từ TikTok mà kế toán đã nhập – dùng để truy ngược khi cần kiểm tra.']); s.tab = 'FF8A97A6';
    header(s, r, ['Lần nhập #', 'Thời điểm nhập', 'Loại dữ liệu', 'Shop', 'Từ ngày', 'Đến ngày', 'File', 'Dòng mới', 'Trùng', 'Cập nhật'], [10, 20, 46, 24, 12, 12, 60, 10, 10, 10]); r++;
    (c.cube.imports || []).forEach(function (i) { [i.id, i.time, i.datasetLabel, i.shopName, i.from, i.to, i.fileName, i['new'], i.dup, i.update].forEach(function (v, k) { s.set(r, k, v, k === 4 || k === 5 ? S.Date : typeof v === 'number' ? S.Int : S.Text); }); r++; });
  }

  // ================= KIỂM TRA =================
  function checks(c, s) {
    s.tab = 'FFD03B3B';
    var r = head(c, s, 'KIỂM TRA SỐ LIỆU – mỗi dòng tính cùng một số bằng hai cách', ['A và B đều là công thức. KHỚP khi chênh lệch không quá 1 đồng. Dòng “LƯU Ý” là chênh lệch ngay trong số liệu TikTok xuất ra, cần xem lại file gốc.']);
    var rk = r; r += 2;
    header(s, r, ['#', 'Nội dung kiểm tra', 'A', 'B', 'Chênh lệch A − B', 'Kết quả'], [6, 84, 22, 22, 20, 22]); r++;
    var first = r, n = 0;
    function line(t, fa, fb, va, vb, must) {
      n++; var none = !num(va) && !num(vb), same = num(va) && num(vb) && Math.abs(va - vb) <= 1;
      s.set(r, 0, n, S.Center); s.set(r, 1, t, S.Text); s.fx(r, 2, fa, va == null ? NA : va, S.Neg); s.fx(r, 3, fb, vb == null ? NA : vb, S.Neg);
      s.fx(r, 4, 'IF(AND(ISNUMBER(C' + r + '),ISNUMBER(D' + r + ')),C' + r + '-D' + r + ',IF(C' + r + '=D' + r + ',0,' + q(DASH) + '))', num(va) && num(vb) ? va - vb : !num(va) && !num(vb) ? 0 : DASH, S.Neg);
      s.fx(r, 5, 'IF(AND(ISTEXT(C' + r + '),ISTEXT(D' + r + ')),' + q(NA) + ',IF(ISNUMBER(E' + r + '),IF(ABS(E' + r + ')<=1,"KHỚP",' + q(must ? 'LỆCH' : 'LƯU Ý: có chênh') + '),' + q(must ? 'LỆCH' : 'LƯU Ý: có chênh') + '))', none ? NA : same ? 'KHỚP' : must ? 'LỆCH' : 'LƯU Ý: có chênh', S.CenterBold); r++;
      if (!none) res[same ? 'ok' : must ? 'bad' : 'note']++;
    }
    var rcA = c.ctx.rec.acct; c.cover = [0, 1].map(function (k) { var x = k ? M.reconcile(c.cube, c.pf, null).acct : rcA, y = c.A[k]; return !c.f.ent && x.n && x.amount > 0 && y.n ? y.cost / x.amount : null; });
    if (!c.f.ent && rcA.n && c.A[0].n) c.checks.push(['Báo cáo chiến dịch phủ đủ chi phí quảng cáo theo file Cost (thiếu thì ROAS chỉ phản ánh phần có báo cáo)', 'Ngay_QC', 'DC_ChiPhiFile', c.A[0].cost, rcA.amount, 0]);
    var res = { ok: 0, bad: 0, note: 0 }, t = function (x) { s.set(r, 0, '', S.TotText); s.set(r, 1, x, S.TotText); [2, 3, 4, 5].forEach(function (k) { s.set(r, k, '', S.TotText); }); r++; };
    t('I. Kiểm tra nội bộ: cộng chi tiết phải bằng tổng');
    c.checks.forEach(function (k) { line(k[0], k[1], k[2], k[3], k[4], k[5]); });
    t('II. So với báo cáo .html: cột A là công thức của sổ này, cột B là số ghi trong báo cáo .html lúc lập');
    var a = c.A[0], sp = c.SH[0], o = c.OR[0], pl = c.PL[0], st = function (v) { return num(v) ? String(v) : q(NA); };
    function cmp(label, f, v) { v = num(v) ? Math.round(v * 1e6) / 1e6 : NA; line('So với báo cáo .html – ' + label, f, st(v), v, v, 1); }
    cmp('Chi phí quảng cáo', guard(cntP('QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'), 'Ngay_QC'), a.n ? a.cost : null); cmp('Doanh thu gộp quảng cáo', guard(cntP('QC_Tu', 'QC_Den', 0, 'QC_Tinh,1'), 'Ngay_DTQC'), a.n ? a.rev : null);
    cmp('GMV toàn shop', guard(cntP('Shop_Ngay', 'Shop_Ngay', 0), 'Ngay_GMV'), sp.n ? sp.gmv : null); cmp('Đơn hàng toàn shop', guard(cntP('Shop_Ngay', 'Shop_Ngay', 0), 'Ngay_Don'), sp.n ? sp.orders : null);
    cmp('Doanh số sau hoàn/hủy', 'DH_DoanhSoSau', o.n ? o.netSales : null);
    cmp('Doanh thu thuần', 'PL_DTThuan', pl ? pl.net : null);
    // từng nhóm phí: dòng “Phí khác” là số bù trừ nên phải so riêng từng nhóm mới bắt được sai ở một loại phí
    if (pl) [['gross', 'Tiền hàng', pl.gross], ['refund', 'Hoàn tiền cho khách', pl.refund], ['g_platform', 'Phí sàn TikTok', pl.platform], ['g_promo', 'Phí chương trình khuyến mãi', pl.promo], ['g_creator', 'Hoa hồng nhà sáng tạo', pl.creator], ['g_ads', 'Quảng cáo / dịch vụ trừ vào tiền hàng', pl.adsStl], ['other', 'Phí khác chưa phân nhóm', pl.otherFees], ['adj', 'Điều chỉnh', pl.adj], ['after', 'Còn lại sau phí sàn', pl.afterPlatform],
      ['ad', 'Chi phí quảng cáo gồm thuế', pl.adCost], ['bk', 'Booking', pl.booking], ['cogs', 'Giá vốn hàng bán', pl.cogs], ['opex', 'Chi phí vận hành kênh', pl.opex || null], ['tax', 'Thuế TikTok khấu trừ thay', pl.taxWithheld]].forEach(function (x) { if (c.plRow[x[0]]) cmp(x[1], c.plSheet.abs(c.plRow[x[0]], 2), x[2]); });
    cmp('Lãi đóng góp', 'PL_LaiGop', pl ? pl.contribution : null); cmp('Tiền TikTok trả về', 'PL_TienVe', pl ? pl.settlement : null);
    cmp('Hóa đơn quảng cáo trước thuế', 'DC_HDNet', c.ctx.rec.invAll.length ? c.ctx.rec.inv.net : null); cmp('Hóa đơn quảng cáo – tiền thuế', 'DC_HDThue', c.ctx.rec.invAll.length ? c.ctx.rec.inv.tax : null); cmp('Tiền thực trả TikTok Ads', 'DC_TienThucTra', c.ctx.rec.topup.nAll ? c.ctx.rec.topup.cashOut : null);
    // số tổng kế toán ghi lại từ màn hình TikTok: bắt được trường hợp tải thiếu file mà hai phép so trên không thấy
    if (c.controls.length) {
      t('III. So với số tổng kế toán ghi từ màn hình TikTok (cột B)');
      var CV = { gmv: ['Ngay_GMV', sp.n ? sp.gmv : null], stl: ['PL_TienVe', pl ? pl.settlement : null], cost: ['DC_ChiPhiFile', c.ctx.rec.acct.n ? c.ctx.rec.acct.amount : null] };
      c.controls.forEach(function (x) { if (CV[x.k]) line('So với màn hình TikTok – ' + x.label, CV[x.k][0], st(x.v), CV[x.k][1], x.v, 1); });
    }
    var last = r - 1, rng = 'F' + first + ':F' + last;
    c.verdict = !res.bad && !res.ok ? 'Chưa có số liệu để kiểm tra' : !res.bad ? 'KHỚP – ' + res.ok + ' phép kiểm tra đều khớp' + (res.note ? ', ' + res.note + ' dòng cần lưu ý' : '') : 'LỆCH – có ' + res.bad + ' phép kiểm tra không khớp, xem cột Kết quả';
    s.set(rk, 0, '', S.Text); s.set(rk, 1, 'KẾT LUẬN', S.TotText);
    s.fx(rk, 2, 'IF(COUNTIF(' + rng + ',"LỆCH")+COUNTIF(' + rng + ',"KHỚP")=0,"Chưa có số liệu để kiểm tra",IF(COUNTIF(' + rng + ',"LỆCH")=0,"KHỚP – "&COUNTIF(' + rng + ',"KHỚP")&" phép kiểm tra đều khớp"&IF(COUNTIF(' + rng + ',"LƯU Ý*")>0,", "&COUNTIF(' + rng + ',"LƯU Ý*")&" dòng cần lưu ý",""),"LỆCH – có "&COUNTIF(' + rng + ',"LỆCH")&" phép kiểm tra không khớp, xem cột Kết quả"))', c.verdict, S.CenterBold);
    s.merge(rk, 2, rk, 5); s.heights[rk] = 24; [3, 4, 5].forEach(function (k) { s.set(rk, k, '', S.CenterBold); });
    name(c, s, 'KT_KetLuan', rk, 2); stat(s, 'F' + first + ':F' + last, 'F' + first); stat(s, 'C' + rk, 'C' + rk);
    c.checkCount = n;
  }

  // ================= TRANG TÓM TẮT =================
  function summary(c, s, sales, ads) {
    s.tab = 'FF1F4E79'; s.grid = false; s.portrait = false;
    for (var i = 0; i < 12; i++) s.widths[i] = 13.5;
    function band(r, text, st, h) { for (var k = 0; k < 12; k++) s.set(r, k, '', st); s.set(r, 0, text, st); s.merge(r, 0, r, 11); s.heights[r] = h; }
    band(1, (c.meta.kind === 'week' ? 'BÁO CÁO TUẦN – ' : c.meta.kind === 'month' ? 'BÁO CÁO THÁNG – ' : 'BÁO CÁO ') + 'KINH DOANH TIKTOK SHOP', S.Cover, 38);
    band(2, 'Kỳ ' + M.fmtPeriod(c.f.from, c.f.to) + '   ·   so với ' + M.fmtPeriod(c.pf.from, c.pf.to) + '   ·   ' + c.ctx.shopLabel + '   ·   lập lúc ' + c.meta.createdAt, S.CoverSub, 22);
    var P = c.PL, A = c.A, SH = c.SH, O = c.OR;
    var SH0 = function (n, p) { return guard(cntP('Shop_Ngay', 'Shop_Ngay', p), sumP('Shop_' + n, 'Shop_Ngay', 'Shop_Ngay', p)); }, QCf = function (n, p) { return guard(cntP('QC_Tu', 'QC_Den', p, 'QC_Tinh,1'), sumP(n, 'QC_Tu', 'QC_Den', p, 'QC_Tinh,1')); };
    var roasF = function (p) { return 'IFERROR((' + QCf('QC_DoanhThu', p) + ')/(' + QCf('QC_ChiPhi', p) + '),' + q(NA) + ')'; }, roasV = function (a) { return a.n && a.cost ? a.rev / a.cost : NA; };
    var plv = function (p, k) { return P[p] && P[p][k] != null ? P[p][k] : NA; };
    // Dòng so sánh dùng đúng cách của báo cáo .html: số tiền/số đếm so bình quân ngày; khoản theo doanh thu thuần so bằng điểm %
    var NOP = 'kỳ trước chưa có số liệu', G = c.br.gr, N = c.N;
    function day(cur, f0, n, v1, v0) { return { f: function (ref) { return 'IF(AND(ISNUMBER(' + ref + '),ISNUMBER(' + f0 + ')),' + dayChgF(ref, '(' + f0 + ')', n) + ',' + q(NOP) + ')'; }, v: num(v1) && num(v0) ? dayChgV(v1, v0, N[n][0], N[n][1]) : NOP, st: S.KpiDay }; }
    function r1(x) { return Math.round(x * 1000) / 10; }
    function rate(name1, pre) { // tỷ lệ trên doanh thu thuần và chênh điểm % so kỳ trước
      var f1 = name1(''), f0 = name1('0');
      return { f: function () { return 'IF(AND(ISNUMBER(' + f1 + '),ISNUMBER(PL_DTThuan)),IF(PL_DTThuan>0,' + q(pre) + '&ROUND((' + f1 + ')/PL_DTThuan*100,1)&"% DT thuần"&IF(AND(ISNUMBER(' + f0 + '),ISNUMBER(PL_DTThuan0)),IF(PL_DTThuan0>0," ("&IF(ROUND(((' + f1 + ')/PL_DTThuan-(' + f0 + ')/PL_DTThuan0)*100,1)>=0,"+","")&ROUND(((' + f1 + ')/PL_DTThuan-(' + f0 + ')/PL_DTThuan0)*100,1)&" điểm)",""),""),' + q(DASH) + '),' + q(NA) + ')'; } };
    }
    function rateV(a, b, pre) { if (!num(a) || !P[0]) return NA; if (!(P[0].net > 0)) return DASH; var x = a / P[0].net, t = pre + r1(x) + '% DT thuần'; if (num(b) && P[1] && P[1].net > 0) { var d = r1(x - b / P[1].net); t += ' (' + (d >= 0 ? '+' : '') + d + ' điểm)'; } return t; }
    function withRate(nameF, pre, a, b) { var o = rate(nameF, pre); o.v = rateV(a, b, pre); o.st = S.KpiText; return o; }
    var pl1 = P[0], pl0 = P[1], adv = function (p) { return p && p.adCost != null ? -(p.adCost + p.booking) : null; }, hasAd = adv(pl1) != null, adF = function (z) { return '-(PL_QC' + z + '+PL_BK' + z + ')'; };
    var covF = function (p) { return 'SUMIFS(TK_SoTien,TK_Tu,">="&' + PER[p][0] + ',TK_Den,"<="&' + PER[p][1] + ')'; }, qcF = function (p) { return sumP('QC_ChiPhi', 'QC_Tu', 'QC_Den', p, 'QC_Tinh,1'); }, cv = c.cover;
    var roas = { f: function (ref) {
      var base = 'IF(AND(ISNUMBER(' + ref + '),ISNUMBER(' + roasF(1) + ')),(' + ref + '-(' + roasF(1) + '))/ABS(' + roasF(1) + '),' + q(NOP) + ')';
      if (c.f.ent) return base;
      return 'IF(AND(ISNUMBER(' + ref + '),' + covF(0) + '>0),IF(' + qcF(0) + '/' + covF(0) + '<0.95,"chỉ phủ "&ROUND(' + qcF(0) + '/' + covF(0) + '*100,0)&"% chi phí QC",IF(AND(' + covF(1) + '>0,' + qcF(1) + '>0),IF(' + qcF(1) + '/' + covF(1) + '<0.95,"kỳ trước thiếu báo cáo",' + base + '),' + base + ')),' + base + ')';
    }, v: cv[0] != null && cv[0] < 0.95 ? 'chỉ phủ ' + Math.round(cv[0] * 100) + '% chi phí QC' : cv[0] != null && cv[1] != null && cv[1] < 0.95 ? 'kỳ trước thiếu báo cáo' : num(roasV(A[0])) && num(roasV(A[1])) ? (roasV(A[0]) - roasV(A[1])) / Math.abs(roasV(A[1])) : NOP, st: S.KpiChg };
    var T = [
      ['DOANH SỐ ĐẶT HÀNG (GMV)', SH0('GMV', 0), orNA(SH[0].n, SH[0].gmv), S.KpiMoney, day(0, SH0('GMV', 1), 'Shop', orNA(SH[0].n, SH[0].gmv), orNA(SH[1].n, SH[1].gmv))],
      ['DOANH THU THUẦN', 'PL_DTThuan', plv(0, 'net'), S.KpiMoney, day(0, 'PL_DTThuan0', 'QT', plv(0, 'net'), plv(1, 'net'))],
      ['LÃI ĐÓNG GÓP CỦA KÊNH' + (pl1 && pl1.cogsMethod === 'rate' ? ' (giá vốn ước tính)' : ''), 'PL_LaiGop', plv(0, 'contribution'), S.KpiMoney, withRate(function (z) { return 'PL_LaiGop' + z; }, 'biên ', pl1 && pl1.contribution, pl0 && pl0.contribution)],
      ['TIỀN TIKTOK TRẢ VỀ', 'PL_TienVe', plv(0, 'settlement'), S.KpiMoney, withRate(function (z) { return 'PL_TienVe' + z; }, '', pl1 && pl1.settlement, pl0 && pl0.settlement)],
      hasAd ? ['QUẢNG CÁO VÀ BOOKING (gồm thuế)', 'IF(AND(ISNUMBER(PL_QC),ISNUMBER(PL_BK)),' + adF('') + ',' + q(NA) + ')', adv(pl1), S.KpiMoney, { f: function () { return rate(function (z) { return 'IF(AND(ISNUMBER(PL_QC' + z + '),ISNUMBER(PL_BK' + z + ')),' + adF(z) + ',"")'; }, '').f(); }, v: rateV(adv(pl1), adv(pl0), ''), st: S.KpiText }]
        : ['CHI PHÍ QUẢNG CÁO (báo cáo chiến dịch)', QCf('QC_ChiPhi', 0), orNA(A[0].n, A[0].cost), S.KpiMoney, day(0, QCf('QC_ChiPhi', 1), 'QC', orNA(A[0].n, A[0].cost), orNA(A[1].n, A[1].cost))],
      ['ROAS (báo cáo chiến dịch)', roasF(0), roasV(A[0]), S.KpiNum2, roas],
      ['SỐ ĐƠN HÀNG', SH0('Don', 0), orNA(SH[0].n, SH[0].orders), S.KpiMoney, day(0, SH0('Don', 1), 'Shop', orNA(SH[0].n, SH[0].orders), orNA(SH[1].n, SH[1].orders))],
      ['TỶ LỆ ĐƠN HỦY', 'DH_TyLeHuy', tl(O[0]), S.KpiPct, { f: function (ref) { return 'IF(AND(ISNUMBER(' + ref + '),ISNUMBER(DH_TyLeHuy0)),(' + ref + '-DH_TyLeHuy0)*100,' + q(NOP) + ')'; }, v: num(tl(O[0])) && num(tl(O[1])) ? (tl(O[0]) - tl(O[1])) * 100 : NOP, st: S.KpiPt }]
    ];
    function tl(o) { return o.n && o.cancelRateCount != null ? o.cancelRateCount : NA; }
    var r = 4;
    T.forEach(function (t, i) {
      var col = (i % 4) * 3, rr = r + Math.floor(i / 4) * 4;
      [0, 1, 2].forEach(function (d) { for (var k = 0; k < 3; k++) s.set(rr + d, col + k, '', d === 0 ? S.KpiLabel : d === 1 ? t[3] : t[4].st); s.merge(rr + d, col, rr + d, col + 2); });
      s.set(rr, col, t[0], S.KpiLabel); s.fx(rr + 1, col, t[1], t[2], t[3]);
      s.fx(rr + 2, col, t[4].f(L(col) + (rr + 1)), t[4].v, t[4].st);
      s.heights[rr] = 20; s.heights[rr + 1] = 30; s.heights[rr + 2] = 18; s.heights[rr + 3] = 8;
    });
    r += 8;
    for (var k = 0; k < 12; k++) s.set(r, k, '', S.Verdict);
    s.set(r, 0, 'Kiểm tra số liệu', S.Verdict); s.merge(r, 0, r, 2); s.fx(r, 3, 'KT_KetLuan', c.verdict, S.Verdict); s.merge(r, 3, r, 11); s.heights[r] = 24; stat(s, 'D' + r, 'D' + r);
    r += 2;
    var top = r - 1, H = 15;
    if (sales.has && sales.days.length) s.charts.push({ title: 'Doanh số theo ngày (triệu đồng)', at: [0, top, 6, top + H], cats: { ref: sales.s.absRange(sales.first, 0, sales.last), vals: sales.days.map(ser), fmt: 'dd/mm' }, series: [{ name: 'GMV', ref: sales.s.absRange(sales.first, 1, sales.last), vals: sales.gmv, color: '1F4E79' }] });
    if (ads.has && ads.days.length) s.charts.push({ title: 'Quảng cáo theo ngày (triệu đồng)', at: [sales.has && sales.days.length ? 6 : 0, top, sales.has && sales.days.length ? 12 : 6, top + H], cats: { ref: ads.s.absRange(ads.first, 0, ads.last), vals: ads.days.map(ser), fmt: 'dd/mm' },
      series: [{ name: 'Chi phí', ref: ads.s.absRange(ads.first, 1, ads.last), vals: ads.cost, color: 'D9822B' }, { name: 'Doanh thu gộp', ref: ads.s.absRange(ads.first, 2, ads.last), vals: ads.rev, color: '1F4E79' }] });
    if (s.charts.length) r += H + 1;
    function block(title, list) {
      if (!list.length) return;
      s.set(r, 0, title, S.Section); r++;
      list.forEach(function (t) { s.set(r, 0, '•  ' + t, S.Body); s.merge(r, 0, r, 11); s.heights[r] = 16 * Math.max(1, Math.ceil(t.length / 158)); r++; });
      r++;
    }
    var clean = function (t) { return String(t).replace(/<[^>]+>/g, ''); };
    block('Việc cần quyết định', c.br.decisions.map(function (d) { return clean(d.t); }));
    block('Nhận định chính', c.ctx.comments.map(function (x) { return clean(x.t); }));
    var more = []; if (c.cover[0] != null && c.cover[0] < 0.95) more.push('Báo cáo chiến dịch mới phủ ' + Math.round(c.cover[0] * 100) + '% chi phí quảng cáo theo file Cost; ROAS và các trang Quảng cáo, Chiến dịch chỉ phản ánh phần có báo cáo.');
    else if (c.cover[0] == null && !c.f.ent && c.A[0].n) more.push('Kỳ này chưa có file Cost đúng kỳ nên chưa biết báo cáo chiến dịch phủ bao nhiêu phần chi phí quảng cáo; ROAS và chi phí quảng cáo chỉ là phần có báo cáo chiến dịch.');
    [['Shop', 'Phân tích shop'], ['QT', 'Quyết toán']].forEach(function (x) { var a = c.N[x[0]]; if (a[0] && a[1] && a[0] !== a[1]) more.push(x[1] + ': kỳ này có ' + a[0] + ' ngày số liệu, kỳ trước ' + a[1] + ' ngày; phần trăm so kỳ trước tính theo bình quân ngày.'); });
    block('Lưu ý về số liệu', c.br.warn.map(clean).concat(more));
    [['Người lập', 0], ['Kế toán trưởng', 4], ['Ban lãnh đạo', 8]].forEach(function (x) { s.set(r, x[1], x[0], S.Sign); s.merge(r, x[1], r, x[1] + 3); s.set(r + 1, x[1], '(ký, ghi rõ họ tên)', S.SignNote); s.merge(r + 1, x[1], r + 1, x[1] + 3); });
    r += 6; s.set(r, 0, 'Không chứa tên, số điện thoại, địa chỉ khách hàng và mã đơn hàng. Bấm vào ô bất kỳ để xem công thức; nguồn số nằm ở các sheet “DL …”.', S.Note);
  }
  function ser(d) { return Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5 + 25569; }

  root.TTSLX = R;
})(typeof window !== 'undefined' ? window : self);
