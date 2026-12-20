const $ = id => document.getElementById(id);
let DATA = null, BM = null, PAGES = null;
let SUB = 'ca-nhan';
let NOTES = {};
let RANGE = null, SPEND = {}, SPEND_RANGES = {};
let SORT = { key: null, dir: 1 };
let PSORT = { key: null, dir: 1 };
let HIDDEN = new Set();       // key các cột đang ẩn
let WIDTHS = {};             // độ rộng cột do người dùng chỉnh
let RESIZING = null;         // trạng thái đang kéo giãn cột
let JUST_RESIZED_AT = 0;     // mốc thời gian vừa kéo xong (bỏ qua click sắp xếp)
let TARGET = '';              // tiền tệ quy đổi ('' = tiền gốc)
let RATES = null;            // tỉ giá đơn vị / 1 USD
let SELECTED = new Set();     // id các TK đang tích chọn (để tải hóa đơn)

const fmt = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 2 });
const money = v => (v === null || v === undefined) ? '' : fmt.format(v);
const ZERO_DEC = new Set(['VND', 'JPY', 'KRW', 'TWD', 'CLP', 'HUF', 'IDR', 'PYG']);
const STATIC_RATES = { USD: 1, VND: 25400, EUR: 0.92, GBP: 0.78, THB: 36, SGD: 1.35, JPY: 150, CNY: 7.2, KRW: 1350, AUD: 1.5 };
function rateOf(cur) { return (RATES && RATES[cur]) || STATIC_RATES[cur]; }
function convVal(v, src) {
  if (v === null || v === undefined) return null;
  if (!TARGET || TARGET === src) return v;
  const rs = rateOf(src), rt = rateOf(TARGET);
  if (!rs || !rt) return v;
  return v / rs * rt;
}
function fmtCur(v, cur) {
  if (v === null || v === undefined) return '';
  const d = ZERO_DEC.has(cur) ? 0 : 2;
  return new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 0, maximumFractionDigits: d }).format(v);
}
// Hiển thị một số tiền của tài khoản a, tự quy đổi nếu đang chọn tiền tệ đích.
const mval = (a, v) => fmtCur(convVal(v, a.currency), TARGET || a.currency);
const curOf = a => TARGET || a.currency;
const shortDate = s => s ? new Date(s).toLocaleDateString('vi-VN') : '';
const adsManagerUrl = accId => `https://adsmanager.facebook.com/adsmanager/manage/campaigns?act=${accId}`;
const billingUrl = accId => `https://business.facebook.com/latest/billing_hub/accounts/details/?asset_id=${accId}&placement=campaign_manager`;
const settingsUrl = (accId, bizId) => `https://adsmanager.facebook.com/adsmanager/manage/ad_account_settings/ad_account_setup?act=${accId}${bizId ? `&business_id=${bizId}` : ''}`;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const csv = s => `"${String(s).replace(/"/g, '""')}"`;

// ==== Định nghĩa cột (bảng tài khoản) ====
// fixed: luôn hiện, không cho ẩn. num: canh phải. sumKey: cột có cộng tổng.
const COLUMNS = [
  { key: 'check', label: '', cls: 'col-check', fixed: true, noresize: true, nosort: true, w: 40,
    cell: a => `<input type="checkbox" class="rowchk" data-id="${esc(a.id)}" ${SELECTED.has(a.id) ? 'checked' : ''}>` },
  { key: 'status', label: 'TT', cls: 'col-tt', fixed: true, sort: 'statusLabel', w: 130, noresize: true,
    cell: a => `<span class="status ${a.statusKind}"><span class="dot"></span>${a.statusLabel}</span>` },
  { key: 'account', label: 'Tài khoản', cls: 'col-acc', fixed: true, sort: 'name', w: 260,
    cell: a => `<div class="acc-head"><a class="acc-name lnk" href="${adsManagerUrl(esc(a.accountId))}" target="_blank" rel="noopener" title="${esc(a.name)}">${esc(a.name)}</a><button class="dots" data-id="${esc(a.id)}" title="Tùy chọn">⋯</button></div><div class="acc-id trunc">${esc(a.accountId)}${a.business ? ' · ' + esc(a.business) : ''}</div>`,
    foot: rows => `${rows.length} tài khoản quảng cáo` },
  { key: 'rootId', label: 'ID gốc', sort: 'rootId', w: 185,
    // BM -> trang cài đặt doanh nghiệp; VIA (cá nhân sở hữu) -> trang cá nhân.
    cell: a => {
      if (!a.rootId) return '';
      const href = a.rootType === 'BM' ? bmSettingsUrl(esc(a.rootId)) : `https://www.facebook.com/profile.php?id=${esc(a.rootId)}`;
      const title = a.rootType === 'BM' ? 'Mở cài đặt doanh nghiệp (BM)' : 'Mở trang cá nhân sở hữu TK';
      return `<a class="lnk" href="${href}" target="_blank" rel="noopener" title="${title}">${esc(a.rootId)}</a> <span class="muted">${esc(a.rootType)}</span>`;
    } },
  { key: 'balance', label: 'Số dư', num: true, sort: 'balance', sumKey: 'balance', w: 120,
    cell: a => a.balance === null ? '' : `<a class="lnk" href="${billingUrl(esc(a.accountId))}" target="_blank" rel="noopener" title="Mở trang thanh toán / hóa đơn của TK">${mval(a, a.balance)}</a>` },
  { key: 'threshold', label: 'Ngưỡng', num: true, sort: 'threshold', sumKey: 'threshold', w: 120,
    cell: a => a.threshold === null ? '' : `<a class="lnk" href="${settingsUrl(esc(a.accountId), a.businessId)}" target="_blank" rel="noopener" title="Mở Thiết lập tài khoản quảng cáo">${mval(a, a.threshold)}</a>` },
  { key: 'thresholdLeft', label: 'Ngưỡng còn lại', num: true, sort: 'thresholdLeft', sumKey: 'thresholdLeft', w: 130,
    cell: a => { const low = a.thresholdLeft !== null && a.threshold !== null && a.thresholdLeft <= a.threshold * 0.2; return `<span class="${low ? 'low' : ''}">${mval(a, a.thresholdLeft)}</span>`; } },
  { key: 'spendCap', label: 'Giới hạn chi tiêu', num: true, sort: 'spendCap', sumKey: 'spendCap', w: 170,
    // Tự đặt -> hiện số đó. Chưa tự đặt -> hiện giới hạn NGÀY do Meta đặt cho TK (adtrust_dsl).
    cell: a => {
      if (a.spendCap !== null) return mval(a, a.spendCap);
      if (a.dailyLimit) return `<span title="Giới hạn chi tiêu hàng ngày do Meta đặt cho tài khoản này">${mval(a, a.dailyLimit)}<span class="muted"> /ngày</span></span>`;
      return '<span class="muted">Chưa đặt</span>';
    } },
  { key: 'setLimit', label: 'Đặt giới hạn chi tiêu', sort: 'capLeft', w: 262,
    // Hiện SỐ TIỀN CÒN LẠI trước khi chạm giới hạn (giống trang Thanh toán của Facebook):
    //   Còn lại: 945.645
    //   [thanh tiến độ]
    //   đã tiêu 2.554.355 / 3.500.000      [Đặt giới hạn]
    cell: a => {
      const cap = a.spendCap, sp = a.amountSpent || 0;
      const btn = `<button class="setlim" data-id="${esc(a.id)}" title="Đặt / gỡ / đặt lại giới hạn chi tiêu cho tài khoản">Đặt giới hạn</button>`;
      if (cap && cap > 0) {
        const left = Math.max(cap - sp, 0), pct = Math.min(sp / cap * 100, 100);
        const cls = pct >= 90 ? 'danger' : (pct >= 70 ? 'warn' : '');
        const tip = `Còn lại ${mval(a, left)} ${curOf(a)} · Đã tiêu ${mval(a, sp)} / Giới hạn ${mval(a, cap)} ${curOf(a)} (${pct.toFixed(0)}%)`;
        return `<div class="lim-wrap" title="${esc(tip)}">`
          + `<div class="lim-left ${cls}"><span class="lim-lbl">Còn lại</span><b>${mval(a, left)}</b></div>`
          + `<div class="lim-bar ${cls}"><i style="width:${pct}%"></i></div>`
          + `<div class="lim-row"><span class="lim-sub"><span class="muted">đã tiêu</span> ${mval(a, sp)}</span>${btn}</div></div>`;
      }
      const tip = a.dailyLimit ? `Chưa tự đặt giới hạn. Meta cho chạy tối đa ${mval(a, a.dailyLimit)} ${curOf(a)}/ngày` : 'Chưa đặt giới hạn chi tiêu';
      return `<div class="lim-wrap" title="${esc(tip)}"><div class="lim-left none"><span class="lim-lbl">Giới hạn</span><span class="muted">Chưa đặt</span></div><div class="lim-bar none"><i></i></div><div class="lim-row"><span class="lim-sub muted">${a.dailyLimit ? 'Meta: ' + mval(a, a.dailyLimit) + '/ngày' : '—'}</span>${btn}</div></div>`;
    } },
  { key: 'spent', label: 'Tổng tiêu', num: true, sort: 'spent', dyn: true, sumSpent: true, w: 120,
    cell: a => { const sp = spent(a); return sp === undefined ? '<span class="muted">…</span>' : (sp === null ? '<span class="muted">lỗi</span>' : `<span title="${esc(spentTip(a))}">${mval(a, sp)}</span>`); } },
  { key: 'accountType', label: 'Loại tài khoản', sort: 'accountType', w: 115, cell: a => esc(a.accountType || '') },
  { key: 'payment', label: 'Thẻ thanh toán', sort: 'payment', w: 270,
    // Quy tắc hiển thị: mỗi dòng 1 phương thức, cùng cỡ chữ, 4 cột thẳng hàng
    // [Loại] [Số đuôi / tên] [Hạn] [Chính|Phụ]. Dòng 1 luôn là thẻ mặc định (Chính).
    // Trống = Facebook không trả thông tin thẻ (TK chưa thêm thẻ, hoặc không có quyền xem tài chính trong BM chủ).
    cell: a => {
      let pms = a.paymentMethods || [];
      if (!pms.length && a.payment) pms = [{ kind: 'card', label: a.payment, sub: '', isDefault: true }];
      if (!pms.length) return '<span class="muted" title="Facebook không trả thông tin thẻ: TK chưa thêm phương thức thanh toán, hoặc bạn không có quyền xem tài chính trong BM sở hữu TK này">Chưa có thẻ</span>';
      const tip = pms.map((p, i) => `${p.isDefault ? 'Chính' : 'Phụ ' + i}: ${p.label}${p.sub ? ' (' + p.sub + ')' : ''}`).join('\n')
        + (a.paymentSource === 'page' ? `\nĐọc từ trang Thanh toán lúc ${new Date(a.paymentAt).toLocaleString('vi-VN')}` : '\nTừ API (có thể chỉ có thẻ mặc định) — bấm "Quét thẻ" để đọc đủ');
      let n = 0;
      return `<div class="pm-grid" title="${esc(tip)}">` + pms.map(p => {
        const { brand, num } = pmParts(p);
        const exp = (p.sub.match(/HH\s*([\d/]+)/) || [])[1] || '';
        const warn = /chưa xác minh/.test(p.sub) ? ' <span class="pm-warn" title="Thẻ chưa xác minh">!</span>' : '';
        const badge = p.isDefault ? '<span class="pm-badge chinh">Chính</span>' : `<span class="pm-badge phu">Phụ ${++n}</span>`;
        return `<span class="pm-brand">${esc(brand)}</span><span class="pm-num">${esc(num)}${warn}</span><span class="pm-exp">${esc(exp)}</span>${badge}`;
      }).join('') + '</div>';
    } },
  { key: 'taxId', label: 'Mã số thuế', sort: 'taxId', w: 150,
    // Lấy từ "Thông tin doanh nghiệp" trên trang Thanh toán của TK (trường tax_id).
    cell: a => a.taxId
      ? `<span class="verified" title="${esc(taxTip(a))}">✓ ${esc(a.taxId)}</span>`
      : (a.taxKnown ? `<span class="tax-none" title="${esc(taxTip(a))}">Chưa có MST</span>` : '<span class="muted" title="Facebook không trả trường mã số thuế cho tài khoản này">—</span>') },
  { key: 'nextBill', label: 'Ngày lập hóa đơn', sort: 'nextBill', w: 130, cell: a => a.nextBill ? shortDate(a.nextBill) : '' },
  { key: 'hiddenAdmins', label: 'Quản trị viên ẩn', num: true, sort: 'hiddenAdmins', w: 120, cell: a => a.hiddenAdmins == null ? '' : a.hiddenAdmins },
  { key: 'timezone', label: 'Múi giờ', sort: 'timezone', w: 140, cell: a => esc(a.timezone || '') },
  { key: 'disableReason', label: 'Lý do VHH', sort: 'disableReason', w: 170, cell: a => esc(a.disableReason || '') },
  { key: 'createdTime', label: 'Ngày tạo', sort: 'createdTime', w: 105, cell: a => shortDate(a.createdTime) },
  { key: 'note', label: 'Ghi chú', sort: 'note', w: 160, cell: a => `<input class="note-input" data-id="${esc(a.id)}" value="${esc(NOTES[a.id] || '')}" placeholder="…">` },
  { key: 'currency', label: 'Tiền tệ', sort: 'currency', w: 90, cell: a => esc(curOf(a)) },
  { key: 'role', label: 'Quyền', sort: 'role', w: 115, cell: a => esc(a.role) }
];
// Ẩn mặc định vài cột ít dùng để bảng gọn khi mở lần đầu
const DEFAULT_HIDDEN = ['nextBill', 'hiddenAdmins', 'timezone'];

init();

async function init() {
  const stored = await chrome.storage.local.get(['lastData', 'notes', 'alertsEnabled', 'hiddenCols', 'colWidths']);
  NOTES = stored.notes || {};
  $('alerts').checked = !!stored.alertsEnabled;
  HIDDEN = new Set(stored.hiddenCols || DEFAULT_HIDDEN);
  WIDTHS = stored.colWidths || {};
  buildColPanel();
  setupResize();
  setupBackgroundLinks();
  // Mặc định mở lên là chi tiêu HÔM NAY (không phải tổng). load() sẽ tải chi tiêu theo RANGE.
  // 12 tháng gần nhất để chọn đúng tháng (vd. Tháng 10/2026) thay vì chỉ "tháng trước"
  const mg = $('monthGroup'), now0 = new Date();
  for (let i = 0; i < 12; i++) {
    const d = new Date(now0.getFullYear(), now0.getMonth() - i, 1);
    const v = `m:${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const o = document.createElement('option'); o.value = v; o.textContent = `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`; mg.appendChild(o);
  }
  $('datePreset').value = 'today';
  onPresetChange();
  if (stored.lastData) { DATA = stored.lastData; render(); }
  load(false);

  $('reload').addEventListener('click', () => { load(true); if (SUB === 'bm') loadBM(true); if (SUB === 'page') loadPages(); });
  $('search').addEventListener('input', render);
  $('statusFilter').addEventListener('change', render);
  $('taxFilter').addEventListener('change', render);
  $('exportCsv').addEventListener('click', exportCsv);
  $('datePreset').addEventListener('change', onPresetChange);
  $('applyDate').addEventListener('click', applyCustomRange);
  $('alerts').addEventListener('change', () => {
    chrome.runtime.sendMessage({ type: 'setAlerts', enabled: $('alerts').checked });
    showNotice($('alerts').checked ? 'Đã bật cảnh báo — kiểm tra mỗi 30 phút và báo khi TK bị vô hiệu hóa hoặc sắp chạm ngưỡng.' : 'Đã tắt cảnh báo.');
    setTimeout(hideNotice, 4000);
  });

  $('colBtn').addEventListener('click', e => { e.stopPropagation(); $('colPanel').hidden = !$('colPanel').hidden; });
  document.addEventListener('click', e => { if (!$('colPanel').hidden && !$('colPanel').contains(e.target) && e.target !== $('colBtn')) $('colPanel').hidden = true; });

  $('currency').addEventListener('change', () => { TARGET = $('currency').value; render(); });
  chrome.runtime.sendMessage({ type: 'getRates' }, res => { if (res && res.ok) { RATES = res.data; if (TARGET) render(); } });
  setupRenameMenu();
  setupSpendCapMenu();

  $('scanBmBtn').addEventListener('click', toggleScanBM);
  $('bmDiagBtn').addEventListener('click', runBmDiag);
  $('bmDiagClose').addEventListener('click', () => $('bmDiagModal').hidden = true);
  $('bmDiagClose2').addEventListener('click', () => $('bmDiagModal').hidden = true);
  $('scanPmBtn').addEventListener('click', toggleScanPM);
  $('cardStatsBtn').addEventListener('click', openCardStats);
  $('cardClose').addEventListener('click', () => $('cardModal').hidden = true);
  $('cardClose2').addEventListener('click', () => $('cardModal').hidden = true);
  $('cardSearch').addEventListener('input', renderCardStats);
  $('cardOnlyMulti').addEventListener('change', renderCardStats);
  $('cardCsv').addEventListener('click', exportCardStats);
  $('cardDiagBtn').addEventListener('click', runCardDiag);
  $('cardRows').addEventListener('click', e => {
    const b = e.target.closest('[data-filter]');
    if (!b) return;
    // Bấm vào thẻ -> lọc bảng chính theo số thẻ đó
    $('cardModal').hidden = true; $('search').value = b.dataset.filter; render();
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area !== 'local') return;
    if (ch.bmScan) onScanProgress(ch.bmScan.newValue);
    if (ch.pmScan) onPmScanProgress(ch.pmScan.newValue);
  });
  chrome.storage.local.get(['bmScan', 'pmScan'], s => {
    if (s.bmScan && s.bmScan.running) onScanProgress(s.bmScan);
    if (s.pmScan && s.pmScan.running) onPmScanProgress(s.pmScan);
  });

  $('invoiceBtn').addEventListener('click', openInvoice);
  $('invClose').addEventListener('click', () => $('invoiceModal').hidden = true);
  $('invClose2').addEventListener('click', () => $('invoiceModal').hidden = true);
  $('invDownload').addEventListener('click', doDownloadInvoices);
  $('invFrom').addEventListener('change', () => { markInvPreset(null); renderInvoiceList(); });
  $('invTo').addEventListener('change', () => { markInvPreset(null); renderInvoiceList(); });
  $('invPresets').addEventListener('click', e => { const b = e.target.closest('[data-p]'); if (b) invPreset(b.dataset.p); });

  document.querySelectorAll('.tab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === t));
    $('panel-fb').hidden = t.dataset.tab !== 'fb';
    $('panel-gg').hidden = t.dataset.tab !== 'gg';
  }));
  document.querySelectorAll('.subtab').forEach(t => t.addEventListener('click', () => {
    document.querySelectorAll('.subtab').forEach(x => x.classList.toggle('active', x === t));
    SUB = t.dataset.sub;
    $('wrap-acc').hidden = SUB !== 'ca-nhan';
    $('wrap-bm').hidden = SUB !== 'bm';
    $('wrap-page').hidden = SUB !== 'page';
    $('foot-note').hidden = SUB !== 'ca-nhan';
    $('colBtn').style.display = SUB === 'ca-nhan' ? '' : 'none';
    $('scanBmBtn').style.display = SUB === 'bm' ? '' : 'none';
    $('bmDiagBtn').style.display = SUB === 'bm' ? '' : 'none';
    $('scanPmBtn').style.display = SUB === 'ca-nhan' ? '' : 'none';
    $('cardStatsBtn').style.display = SUB === 'ca-nhan' ? '' : 'none';
    if (SUB === 'bm' && !BM) loadBM();
    if (SUB === 'page' && !PAGES) loadPages();
    render();
  }));
}

// ==== Kéo giãn độ rộng cột ====
function startResize(e) {
  e.preventDefault(); e.stopPropagation();
  const key = e.target.dataset.key;
  const col = COLUMNS.find(c => c.key === key);
  RESIZING = { key, startX: e.clientX, startW: WIDTHS[key] || (col && col.w) || 120 };
  document.body.style.cursor = 'col-resize';
  document.body.style.userSelect = 'none';
}
function setupResize() {
  document.addEventListener('mousemove', e => {
    if (!RESIZING) return;
    const w = Math.max(60, RESIZING.startW + (e.clientX - RESIZING.startX));
    WIDTHS[RESIZING.key] = w;
    const colEl = $('colgroup').querySelector(`col[data-key="${RESIZING.key}"]`);
    if (colEl) colEl.style.width = w + 'px';
    const cols = visibleColumns();
    $('tbl').style.width = cols.reduce((s, c) => s + (WIDTHS[c.key] || c.w || 120), 0) + 'px';
  });
  document.addEventListener('mouseup', () => {
    if (!RESIZING) return;
    RESIZING = null;
    JUST_RESIZED_AT = Date.now();
    document.body.style.cursor = '';
    document.body.style.userSelect = '';
    chrome.storage.local.set({ colWidths: WIDTHS });
  });
}

// ==== Tích chọn + tải hóa đơn Facebook ====
function syncChkAll() { const chk = $('chkAll'); if (!chk) return; const rows = visibleAccounts(); chk.checked = rows.length > 0 && rows.every(a => SELECTED.has(a.id)); }
function updateInvoiceBtn() { const b = $('invoiceBtn'); if (!b) return; const n = SELECTED.size; b.textContent = `Tải hóa đơn (${n})`; b.disabled = n === 0; }
function selectedAccounts() { return currentAccounts().filter(a => SELECTED.has(a.id)); }
function renderInvoiceList() {
  const accs = selectedAccounts();
  $('invCount').textContent = accs.length;
  $('invList').innerHTML = accs.map(a => `<li><span>${esc(a.name)}</span><span class="fn">${esc(a.accountId)}.pdf</span></li>`).join('');
}
// Nút chọn nhanh khoảng ngày cho hóa đơn (không phụ thuộc vào icon lịch của trình duyệt).
function markInvPreset(p) {
  $('invPresets').querySelectorAll('[data-p]').forEach(b => b.classList.toggle('active', b.dataset.p === p));
}
function invPreset(p) {
  const t = new Date();
  let from = t, to = t;
  if (p === '7d') { from = new Date(t); from.setDate(t.getDate() - 6); }
  else if (p === '30d') { from = new Date(t); from.setDate(t.getDate() - 29); }
  else if (p === 'thismonth') { from = new Date(t.getFullYear(), t.getMonth(), 1); }
  else if (p === 'lastmonth') { from = new Date(t.getFullYear(), t.getMonth() - 1, 1); to = new Date(t.getFullYear(), t.getMonth(), 0); }
  $('invFrom').value = ymd(from);
  $('invTo').value = ymd(to);
  markInvPreset(p);
  renderInvoiceList();
}
function openInvoice() {
  if (!selectedAccounts().length) return;
  invPreset('thismonth');
  chrome.storage.local.get('invSpeed', d => { if (d.invSpeed && $('invSpeed').querySelector(`[value="${d.invSpeed}"]`)) $('invSpeed').value = d.invSpeed; });
  $('invoiceModal').hidden = false;
}
function sanitizeName(s) { return String(s || '').replace(/[\\/:*?"<>|\n\r\t]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'TKQC'; }
function doDownloadInvoices() {
  const accs = selectedAccounts();
  if (!accs.length) return;
  const from = $('invFrom').value, to = $('invTo').value;
  if (!from || !to || from > to) { showNotice('Chọn khoảng ngày hợp lệ.'); return; }
  const start = Math.floor(Date.parse(from + 'T12:00:00Z') / 1000);
  const end = Math.floor(Date.parse(to + 'T12:00:00Z') / 1000);
  const pages = accs.map(a => {
    const biz = a.businessId ? `&business_id=${a.businessId}` : '';
    return `https://adsmanager.facebook.com/adsmanager/billing_hub/payment_activity?asset_id=${a.accountId}&payment_account_id=${a.accountId}${biz}&placement=BILLING_HUB&date=${start}_${end}&g7auto=1`;
  });
  // Tốc độ: tải quá nhanh Facebook báo spam / bắt xác minh. Mặc định "chậm".
  const SPEED = {
    slow:   { parallel: 1, gapMin: 6000, gapMax: 10000, label: 'từng TK một, nghỉ 6–10s' },
    medium: { parallel: 2, gapMin: 4000, gapMax: 6000,  label: '2 TK cùng lúc, nghỉ 4–6s' },
    fast:   { parallel: 4, gapMin: 1000, gapMax: 2000,  label: '4 TK cùng lúc' }
  };
  const speedKey = SPEED[$('invSpeed').value] ? $('invSpeed').value : 'slow';
  const sp = SPEED[speedKey];
  chrome.storage.local.set({ invSpeed: speedKey });
  chrome.runtime.sendMessage({ type: 'openInvoicePages', pages, parallel: sp.parallel, gapMin: sp.gapMin, gapMax: sp.gapMax }, () => {});
  $('invoiceModal').hidden = true;
  showNotice(`Đang tự tải hóa đơn ${accs.length} TK (${sp.label}) ở cửa sổ nền nhỏ, không đổi tab, tải xong tự đóng. Lưu vào Downloads/G7-HoaDon theo "Tên TK - ID.pdf". Nếu Chrome hỏi cho phép tải nhiều tệp, chọn Cho phép.`);
}

// ==== Đặt giới hạn chi tiêu (spend cap) ====
let CAP_ACC = null;
function setupSpendCapMenu() {
  $('rows').addEventListener('click', e => {
    const btn = e.target.closest('.setlim');
    if (!btn) return;
    const acc = currentAccounts().find(a => a.id === btn.dataset.id);
    if (!acc) return;
    openCapModal(acc);
  });
  $('capClose').addEventListener('click', () => $('capModal').hidden = true);
  $('capCancel').addEventListener('click', () => $('capModal').hidden = true);
  $('capSave').addEventListener('click', () => {
    if (!CAP_ACC) return;
    const cur = CAP_ACC.currency;
    const val = capParse($('capInput').value);
    if (val <= 0) { doSpendCap(CAP_ACC, 'remove', 0); return; }
    doSpendCap(CAP_ACC, 'set', ZERO_DEC.has(cur) ? Math.round(val) : Math.round(val * 100));
  });
  $('capRemove').addEventListener('click', () => { if (CAP_ACC) doSpendCap(CAP_ACC, 'remove', 0); });
  $('capReset').addEventListener('click', () => {
    if (!CAP_ACC) return;
    if (!confirm(`Đặt lại số đã tiêu (tính vào giới hạn) của "${CAP_ACC.name}" về 0?\nMức giới hạn giữ nguyên, tài khoản được tiêu tiếp từ đầu.`)) return;
    doSpendCap(CAP_ACC, 'reset', 0);
  });
  $('capInput').addEventListener('keydown', e => { if (e.key === 'Enter') $('capSave').click(); });
  $('capInput').addEventListener('input', () => capFormatInput());
}
// Ô nhập tiền: tự chèn dấu chấm ngàn khi gõ (5000000 -> 5.000.000); tiền có lẻ (USD) cho phép dấu phẩy thập phân.
function capParse(str) {
  const t = String(str || '').replace(/\./g, '').replace(/\s/g, '').replace(',', '.');
  const n = Number(t.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? n : 0;
}
function capFormatInput() {
  const el = $('capInput'), cur = CAP_ACC ? CAP_ACC.currency : 'VND';
  const raw = el.value;
  const zero = ZERO_DEC.has(cur);
  let digits = raw.replace(/\./g, '').replace(/[^0-9,]/g, '');
  if (zero) digits = digits.replace(/,/g, '');
  let [int, dec] = digits.split(',');
  int = (int || '').replace(/^0+(?=\d)/, '');
  const grouped = int.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  el.value = dec !== undefined && !zero ? grouped + ',' + dec.slice(0, 2) : grouped;
  const n = capParse(el.value);
  $('capPreview').textContent = n > 0 ? `= ${fmtCur(n, cur)} ${cur}` + (zero ? '' : '') : '';
}
function openCapModal(acc) {
  CAP_ACC = acc;
  const cur = acc.currency;
  $('capName').textContent = `${acc.name} · ${acc.accountId}`;
  $('capInfo').innerHTML = `Giới hạn hiện tại: <b>${acc.spendCap != null ? fmtCur(acc.spendCap, cur) + ' ' + cur : 'chưa đặt'}</b>`
    + (acc.amountSpent != null ? ` · Đã tiêu tính vào giới hạn: <b>${fmtCur(acc.amountSpent, cur)} ${cur}</b>` : '')
    + (acc.dailyLimit ? ` · Meta cho tiêu tối đa <b>${fmtCur(acc.dailyLimit, cur)} ${cur}/ngày</b>` : '');
  $('capInput').value = acc.spendCap == null ? '' : String(acc.spendCap).replace('.', ',');
  $('capUnit').textContent = cur;
  capFormatInput();
  $('capRemove').disabled = acc.spendCap == null;
  $('capReset').disabled = acc.spendCap == null;
  $('capMsg').hidden = true;
  $('capModal').hidden = false;
  setTimeout(() => { $('capInput').focus(); $('capInput').select(); }, 50);
}
function doSpendCap(acc, action, capMinor) {
  const msg = $('capMsg'); msg.hidden = false; msg.className = 'cap-msg';
  msg.textContent = action === 'remove' ? 'Đang gỡ giới hạn…' : action === 'reset' ? 'Đang đặt lại số đã tiêu…' : 'Đang đặt giới hạn…';
  ['capSave', 'capRemove', 'capReset'].forEach(k => $(k).disabled = true);
  chrome.runtime.sendMessage({ type: 'setSpendCap', id: acc.id, capMinor, action }, res => {
    ['capSave', 'capRemove', 'capReset'].forEach(k => $(k).disabled = false);
    if (!res || !res.ok) {
      const err = (res && res.error) || 'Thao tác thất bại';
      msg.className = 'cap-msg error';
      msg.textContent = 'Facebook từ chối: ' + err
        + (action === 'set' ? ' — Nếu Facebook đòi giới hạn phải lớn hơn số đã tiêu, bấm "Đặt lại số đã tiêu" rồi đặt lại; hoặc bấm "Gỡ giới hạn" trước.' : '');
      return;
    }
    const d = res.data || {};
    if (action === 'remove') acc.spendCap = null;
    else if (action === 'set') acc.spendCap = d.spendCap != null ? d.spendCap : (ZERO_DEC.has(acc.currency) ? capMinor : capMinor / 100);
    else if (d.spendCap !== undefined && d.spendCap !== null) acc.spendCap = d.spendCap;
    if (d.amountSpent != null) acc.amountSpent = d.amountSpent;
    render();
    $('capModal').hidden = true;
    showNotice(action === 'remove' ? `Đã gỡ giới hạn chi tiêu của "${acc.name}".`
      : action === 'reset' ? `Đã đặt lại số đã tiêu của "${acc.name}" về 0 (giới hạn giữ nguyên).`
      : `Đã đặt giới hạn chi tiêu ${fmtCur(acc.spendCap, acc.currency)} ${acc.currency} cho "${acc.name}".`);
    setTimeout(hideNotice, 5000);
  });
}

// ==== Menu ⋯ đổi tên tài khoản ====
function setupRenameMenu() {
  const menu = document.createElement('div');
  menu.className = 'rowmenu'; menu.hidden = true;
  menu.innerHTML = '<button class="rowmenu-item" data-act="rename">✎ Đổi tên TKQC</button>';
  document.body.appendChild(menu);

  $('rows').addEventListener('click', e => {
    const dots = e.target.closest('.dots');
    if (!dots) return;
    e.preventDefault(); e.stopPropagation();
    menu.dataset.id = dots.dataset.id;
    const r = dots.getBoundingClientRect();
    menu.hidden = false;
    menu.style.top = (r.bottom + 4) + 'px';
    menu.style.left = Math.min(r.left, window.innerWidth - 180) + 'px';
  });
  document.addEventListener('click', e => { if (!menu.contains(e.target) && !e.target.closest('.dots')) menu.hidden = true; });

  menu.querySelector('[data-act="rename"]').addEventListener('click', () => {
    const id = menu.dataset.id;
    menu.hidden = true;
    const acc = currentAccounts().find(a => a.id === id);
    if (!acc) return;
    const name = prompt('Đổi tên tài khoản quảng cáo:', acc.name);
    if (name === null) return;
    const trimmed = name.trim();
    if (!trimmed || trimmed === acc.name) return;
    showNotice('Đang đổi tên…');
    chrome.runtime.sendMessage({ type: 'renameAccount', id, name: trimmed }, res => {
      if (!res || !res.ok) { showNotice((res && res.error) || 'Đổi tên thất bại', true); return; }
      acc.name = trimmed;
      hideNotice(); render();
    });
  });
}

function buildColPanel() {
  const p = $('colPanel');
  p.innerHTML = '<div class="colpanel-title">Chọn cột hiển thị</div>' +
    COLUMNS.filter(c => !c.fixed).map(c =>
      `<label><input type="checkbox" data-col="${c.key}" ${HIDDEN.has(c.key) ? '' : 'checked'}> ${c.label}</label>`).join('') +
    '<div class="colpanel-actions"><button id="colAll" class="btn">Hiện tất cả</button></div>';
  p.querySelectorAll('input[data-col]').forEach(cb => cb.addEventListener('change', async () => {
    if (cb.checked) HIDDEN.delete(cb.dataset.col); else HIDDEN.add(cb.dataset.col);
    await chrome.storage.local.set({ hiddenCols: [...HIDDEN] });
    render();
  }));
  p.querySelector('#colAll').addEventListener('click', async () => {
    HIDDEN.clear(); await chrome.storage.local.set({ hiddenCols: [] });
    buildColPanel(); $('colPanel').hidden = false; render();
  });
}

function visibleColumns() { return COLUMNS.filter(c => c.fixed || !HIDDEN.has(c.key)); }

function showLoading(on) { $('loading').hidden = !on; }

// ==== Tải dữ liệu ====
function load(forceToken) {
  const btn = $('reload'); btn.disabled = true; btn.textContent = 'Đang tải…';
  showLoading(true);
  chrome.runtime.sendMessage({ type: 'loadAccounts', forceToken }, res => {
    btn.disabled = false; btn.textContent = 'Tải lại dữ liệu'; showLoading(false);
    if (chrome.runtime.lastError) { showNotice(chrome.runtime.lastError.message, true); return; }
    if (!res.ok) { showNotice(res.error, true); return; }
    hideNotice(); DATA = res.data; render(); if (RANGE) loadSpend(); else showSupportNotice();
    // KHÔNG tự quét thẻ khi mở bảng — chỉ quét khi người dùng bấm "Quét thẻ".
  });
}
function loadBM(reprobe) {
  showLoading(true);
  showNotice('Đang tải Business Manager' + (reprobe ? ' và dò trường ẩn' : '') + '…');
  chrome.runtime.sendMessage({ type: 'loadBM', reprobe: !!reprobe }, res => {
    showLoading(false);
    if (!res || !res.ok) { showNotice((res && res.error) || 'Lỗi tải BM', true); return; }
    BM = res.data; if (SUB === 'bm') render();
    if (SCANNING) return; // đang quét: giữ thông báo tiến độ
    // KHÔNG tự quét giới hạn BM khi mở bảng — chỉ quét khi người dùng bấm "Quét giới hạn BM".
    // Báo rõ Facebook có trả trường ẩn (loại BM / hạn chế) hay không, để biết cột nào có dữ liệu thật.
    const bs = BM.businesses || [], n = bs.length;
    const ex = (BM.extraFields || []).filter(f => /limit|restrict|status|integrity|can_create/.test(f));
    const scanned = bs.filter(b => b.limitSource === 'scan').length;
    const why = {}; bs.forEach(b => { if (b.statusWhy) why[b.statusWhy] = (why[b.statusWhy] || 0) + 1; });
    const whyTxt = Object.entries(why).map(([k, c]) => `${c} BM "Hạn chế" do ${k}`).join('; ');
    const parts = [`Đã tải ${n} BM.`];
    parts.push(scanned ? `Đã có giới hạn tạo TKQC của ${scanned}/${n} BM (bấm "Quét giới hạn BM" để cập nhật số còn lại).`
      : 'Chưa có giới hạn tạo TKQC (loại BM) — bấm "Quét giới hạn BM" để đọc từ trang Cài đặt doanh nghiệp.');
    if (ex.length) parts.push(`Trường ẩn API trả về: ${ex.join(', ')}.` + (whyTxt ? ' ' + whyTxt + '.' : ''));
    showNotice(parts.join(' '));
  });
}

// ==== Quét giới hạn tạo TKQC của từng BM (mở ngầm trang Cài đặt doanh nghiệp) ====
let SCANNING = false;
function toggleScanBM() {
  if (SCANNING) { chrome.runtime.sendMessage({ type: 'stopScanBM' }); showNotice('Đang dừng quét…'); return; }
  const bs = (BM && BM.businesses) || [];
  if (!bs.length) { showNotice('Chưa có danh sách BM để quét.', true); return; }
  const missing = bs.filter(b => b.limitSource !== 'scan');
  const ids = (missing.length ? missing : bs).map(b => b.id);
  if (!confirm(`Quét ${ids.length} BM${missing.length && missing.length < bs.length ? ' (chưa có giới hạn)' : ''}?\n\nTiện ích tải ngầm mã nguồn trang Cài đặt doanh nghiệp của từng BM (2 BM cùng lúc, nghỉ 1–3 giây, không mở tab) để đọc "Giới hạn tạo tài khoản quảng cáo". Bảng cập nhật ngay khi đọc được.\n\nCó thể bấm nút lần nữa để dừng.`)) return;
  chrome.runtime.sendMessage({ type: 'scanBM', ids }, () => void chrome.runtime.lastError);
}
// Tự hỏi ngầm giới hạn cho các BM chưa có (khi đã học được request) — 1 lần mỗi lần mở bảng.
let AUTO_BM_DONE = false;
function autoScanBM() {
  if (AUTO_BM_DONE || SCANNING || !BM || !BM.hasReq) return;
  const ids = (BM.businesses || []).filter(b => b.limitSource !== 'scan').map(b => b.id);
  if (!ids.length) return;
  AUTO_BM_DONE = true;
  chrome.runtime.sendMessage({ type: 'scanBM', ids, apiOnly: true }, () => void chrome.runtime.lastError);
}
// Đổ ngay giới hạn vừa đọc được vào bảng (không chờ quét xong)
function applyBmLimitsLive() {
  if (!BM || !BM.businesses) return;
  chrome.storage.local.get('bmLimits', st => {
    const L = st.bmLimits || {}; let changed = false;
    BM.businesses.forEach(b => {
      const c = L[b.id];
      if (c && c.limit > 0 && (b.limit !== c.limit || b.limitSource !== 'scan')) { b.limit = c.limit; b.bmType = 'BM' + c.limit; b.limitSource = 'scan'; b.limitAt = c.at; changed = true; }
    });
    if (changed && SUB === 'bm') render();
  });
}
function runBmDiag() {
  const b = ((BM && BM.businesses) || [])[0];
  const pre = $('bmDiag'); $('bmDiagModal').hidden = false; pre.textContent = 'Đang đọc…';
  chrome.runtime.sendMessage({ type: 'diagBm', id: b ? b.id : null }, res => {
    if (!res || !res.ok) { pre.textContent = 'Lỗi: ' + ((res && res.error) || 'không phản hồi'); return; }
    const d = res.data, L = [];
    const bs = (BM && BM.businesses) || [];
    L.push(`Phiên bản ${chrome.runtime.getManifest().version} · ${bs.length} BM · đã có giới hạn: ${bs.filter(x => x.limit).length} (từ trang Cài đặt: ${bs.filter(x => x.limitSource === 'scan').length})`);
    L.push('1) Trường ẩn API trả về: ' + (d.fields.length ? d.fields.join(', ') : '(không có)'));
    L.push('2) Request đã học từ trang Cài đặt: ' + (d.learned ? `${d.learned.friendly || '?'} · khóa ${d.learned.key || '?'} · từ BM ${d.learned.from} · ${new Date(d.learned.at).toLocaleString('vi-VN')}` : 'CHƯA học được'));
    L.push('3) Khóa giới hạn đã nhận ra: GraphQL ' + (d.limitKey || '(mặc định)') + ' · mã nguồn trang ' + (d.inlineKey || 'CHƯA'));
    L.push(`4) Đã lưu giới hạn cho ${d.cached} BM` + (d.cache ? ` · BM đầu bảng: ${JSON.stringify(d.cache)}` : ''));
    L.push('5) Nhật ký khóa "*limit*" thấy trên trang Cài đặt (mới nhất):');
    if (!(d.log || []).length) L.push('   (chưa thấy — tiện ích chưa từng mở trang Cài đặt doanh nghiệp sau khi cài bản này; bấm "Quét giới hạn BM")');
    (d.log || []).forEach(x => L.push(`   - ${new Date(x.at).toLocaleTimeString('vi-VN')} BM ${x.bid || '?'} · ${x.friendly || '?'} · ${(x.keys || []).map(kv => kv[0] + '=' + kv[1]).join(', ')}`));
    pre.textContent = L.join('\n');
  });
}
function onScanProgress(s) {
  if (!s) return;
  SCANNING = !!s.running;
  if (!s.running && s.paused) { $('scanBmBtn').textContent = 'Quét giới hạn BM'; $('scanBmBtn').classList.remove('primary'); showNotice(`Facebook báo "thao tác quá nhanh" — tiện ích đã tạm dừng mọi quét ngầm ${s.pausedMin || 30} phút. Đã đọc được ${s.hit}/${s.done}.`, true); applyBmLimitsLive(); return; }
  $('scanBmBtn').textContent = SCANNING ? `Dừng quét (${s.done}/${s.total})` : 'Quét giới hạn BM';
  $('scanBmBtn').classList.toggle('primary', SCANNING);
  if (SCANNING) {
    const name = s.current && BM ? ((BM.businesses || []).find(b => b.id === s.current) || {}).name : null;
    const how = s.mode === 'html' ? 'tải ngầm mã nguồn trang, không mở tab' : s.mode === 'api' ? 'hỏi ngầm, không mở trang' : 'mở ngầm trang Cài đặt';
    showNotice(`${s.auto ? 'Đang tự cập nhật giới hạn BM ngầm' : 'Đang quét giới hạn BM'} (${how}): ${s.done}/${s.total} xong, đọc được ${s.hit}. Đang xử lý: ${name || s.current || '…'}`);
    applyBmLimitsLive();
    return;
  }
  if (s.hit > 0) { showNotice(`Quét xong: đọc được giới hạn tạo TKQC của ${s.hit}/${s.done} BM. Đang cập nhật bảng…`); loadBM(); return; }
  // Không đọc được: liệt kê các khóa "limit" đã thấy trên trang để đối chiếu / sửa tên khóa.
  chrome.storage.local.get('bmProbeLog', st => {
    const seen = new Set();
    (st.bmProbeLog || []).forEach(e => (e.keys || []).forEach(([k, v]) => { if (/limit/i.test(k)) seen.add(`${k}=${v}`); }));
    const list = [...seen].slice(0, 40).join(', ');
    showNotice(`Quét xong ${s.done} BM nhưng chưa đọc được giới hạn tạo TKQC. ` + (list
      ? `Các khóa "limit" thấy trên trang Cài đặt: ${list}` + (seen.size > 40 ? ' …' : '')
      : 'Trang Cài đặt doanh nghiệp không trả khóa nào chứa "limit" (có thể cần đăng nhập Facebook trong trình duyệt này hoặc BM không mở được).'), true);
  });
}
function loadPages() {
  showLoading(true);
  showNotice('Đang tải danh sách Page…');
  chrome.runtime.sendMessage({ type: 'loadPages' }, res => {
    showLoading(false);
    if (!res || !res.ok) { showNotice((res && res.error) || 'Lỗi tải Page', true); return; }
    hideNotice(); PAGES = res.data; if (SUB === 'page') render();
  });
}

// ==== Lọc theo ngày ====
// Mọi link ngoài (tên TK, số dư, ngưỡng, ID gốc, BM, Page) mở ở TAB NỀN: tab mới
// được tạo nhưng KHÔNG chuyển màn hình, người dùng vẫn ở lại tab tiện ích.
// Giữ nguyên hành vi khi bấm giữa / Ctrl / Shift.
function setupBackgroundLinks() {
  document.addEventListener('click', e => {
    if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
    const a = e.target.closest('a[target="_blank"]');
    if (!a || !a.href || !/^https?:/.test(a.href)) return;
    e.preventDefault();
    chrome.tabs.create({ url: a.href, active: false }, () => {
      if (chrome.runtime.lastError) window.open(a.href, '_blank', 'noopener');
    });
  });
}
function ymd(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
function dmy(s) { const [y, m, d] = s.split('-'); return `${d}/${m}/${y}`; }
function onPresetChange() {
  const v = $('datePreset').value;
  $('customRange').hidden = v !== 'custom';
  if (v === 'custom') return;
  const today = new Date();
  const day = n => { const d = new Date(today); d.setDate(d.getDate() + n); return d; };
  let since, until = ymd(today), label;
  // "Toàn bộ": hỏi báo cáo chi tiêu trọn đời của Facebook (date_preset=maximum). KHÔNG dùng
  // amount_spent vì trường đó bị về 0 mỗi lần "đặt lại" giới hạn chi tiêu -> không phải tổng thật.
  if (v === 'all') { setRange({ since: null, until: null, preset: 'all', label: 'toàn bộ từ trước đến nay' }); return; }
  if (v === 'today') { since = ymd(today); label = 'hôm nay'; }
  if (v === 'yesterday') { since = until = ymd(day(-1)); label = 'hôm qua'; }
  if (v === '7d') { since = ymd(day(-6)); label = '7 ngày qua'; }
  if (v === '30d') { since = ymd(day(-29)); label = '30 ngày qua'; }
  if (v === 'thismonth') { since = ymd(new Date(today.getFullYear(), today.getMonth(), 1)); label = 'tháng này'; }
  if (v === 'lastmonth') { since = ymd(new Date(today.getFullYear(), today.getMonth() - 1, 1)); until = ymd(new Date(today.getFullYear(), today.getMonth(), 0)); label = 'tháng trước'; }
  if (v.startsWith('m:')) { // tháng cụ thể: khoảng ngày cố định, không phụ thuộc múi giờ
    const [y, m] = v.slice(2).split('-').map(Number);
    since = ymd(new Date(y, m - 1, 1)); until = ymd(new Date(y, m, 0));
    setRange({ since, until, label: `tháng ${m}/${y} (${dmy(since)}–${dmy(until)})` }); return;
  }
  setRange({ since, until, preset: v, label: label + ` (${dmy(since)}–${dmy(until)})` });
}
function applyCustomRange() {
  const since = $('dateFrom').value, until = $('dateTo').value;
  if (!since || !until) { showNotice('Chọn đủ ngày bắt đầu và kết thúc.'); return; }
  if (since > until) { showNotice('Ngày bắt đầu phải trước ngày kết thúc.'); return; }
  hideNotice(); setRange({ since, until, label: `${dmy(since)}–${dmy(until)}` });
}
function setRange(range) { RANGE = range; SPEND = {}; SPEND_RANGES = {}; render(); if (range && DATA) loadSpend(); }
function loadSpend() {
  showNotice(`Đang tải chi tiêu ${RANGE.label}…`);
  const asked = RANGE;
  // preset (hôm nay/hôm qua/…) được background tính lại THEO MÚI GIỜ TỪNG TK, giống Ads Manager.
  chrome.runtime.sendMessage({ type: 'loadSpend', since: RANGE.since, until: RANGE.until, preset: RANGE.preset || null }, res => {
    if (RANGE !== asked) return;
    if (!res || !res.ok) { showNotice((res && res.error) || 'Lỗi tải chi tiêu', true); return; }
    hideNotice(); showSupportNotice();
    SPEND = res.data && res.data.spend ? res.data.spend : (res.data || {});
    SPEND_RANGES = res.data && res.data.ranges ? res.data.ranges : {};
    render();
  });
}
// Chẩn đoán: Facebook không cho token này đọc danh sách thẻ -> gợi ý Quét thẻ
function showSupportNotice() {
  if (PM_SCANNING) return;
  const sp = (DATA && DATA.support) || null;
  const scanned = currentAccounts().filter(a => a.paymentSource === 'page').length;
  if (sp && sp.pm === false && !scanned) showNotice('API Facebook chỉ trả thẻ mặc định. Khi cần đủ thẻ chính + thẻ phụ, tích chọn TK rồi bấm "Quét thẻ" (không tích = quét các TK đang hiển thị chưa có thẻ). Tiện ích không tự quét.');
}

// ==== Thống kê thẻ: mỗi thẻ gắn vào những TK nào ====
function accMethods(a) {
  const pms = a.paymentMethods || [];
  if (pms.length) return pms;
  return a.payment ? [{ kind: 'card', label: a.payment, sub: '', isDefault: true }] : [];
}
function cardText(a) { return accMethods(a).map(p => p.label.toLowerCase().replace(/[·•*\s]+/g, ' ')).join(' | ').replace(/\s+/g, ' '); }
function cardKey(p) { return p.label.replace(/[·•*\s]+/g, ' ').replace(/\s+/g, ' ').trim(); }
function buildCardStats() {
  const map = new Map();
  currentAccounts().forEach(a => accMethods(a).forEach(p => {
    const k = cardKey(p);
    if (!map.has(k)) map.set(k, { key: k, label: p.label, kind: p.kind, sub: p.sub, main: 0, sub2: 0, accs: [] });
    const r = map.get(k);
    if (p.isDefault) r.main++; else r.sub2++;
    if (p.sub && !r.sub) r.sub = p.sub;
    r.accs.push({ a, isDefault: p.isDefault });
  }));
  return [...map.values()].sort((x, y) => y.accs.length - x.accs.length || x.label.localeCompare(y.label, 'vi'));
}
function openCardStats() {
  if (!currentAccounts().length) { showNotice('Chưa có dữ liệu tài khoản.', true); return; }
  $('cardSearch').value = '';
  $('cardModal').hidden = false;
  renderCardStats();
}
function renderCardStats() {
  const stats = buildCardStats();
  const q = $('cardSearch').value.trim().toLowerCase().replace(/[·•*\s]+/g, ' ');
  const onlyMulti = $('cardOnlyMulti').checked;
  const all = currentAccounts();
  const noCard = all.filter(a => !accMethods(a).length).length;
  const unknownNum = stats.filter(r => !/\d{4}$/.test(r.key)).reduce((n, r) => n + r.accs.length, 0);
  const scanned = all.filter(a => a.paymentSource === 'page').length;
  $('cardSum').innerHTML = `<b>${stats.length}</b> thẻ / phương thức khác nhau · <b>${all.length}</b> tài khoản · <b>${noCard}</b> TK chưa có thẻ`
    + (unknownNum ? ` · <span class="low">${unknownNum} TK Facebook ẩn số thẻ</span>` : '')
    + ` · đã quét trang Thanh toán: <b>${scanned}/${all.length}</b> TK`;
  const rows = stats.filter(r => (!onlyMulti || r.accs.length >= 2)
    && (!q || r.key.toLowerCase().includes(q) || r.accs.some(x => (x.a.name || '').toLowerCase().includes(q))));
  $('cardRows').innerHTML = rows.map(r => {
    const { brand, num } = pmParts({ kind: r.kind, label: r.label });
    const accs = r.accs.slice().sort((x, y) => (y.isDefault ? 1 : 0) - (x.isDefault ? 1 : 0));
    const list = accs.map(x => `<span class="card-acc ${x.isDefault ? 'main' : ''}" title="${esc(x.a.accountId)} · ${x.isDefault ? 'thẻ chính' : 'thẻ phụ'}">${esc(x.a.name)}</span>`).join('');
    const last4 = (r.key.match(/(\d{4})$/) || [])[1] || r.key;
    return `<tr><td><button class="lnk card-filter" data-filter="${esc(last4)}" title="Lọc bảng chính theo thẻ này"><b>${esc(brand)}</b> ${esc(num)}</button>${r.sub ? `<div class="acc-id">${esc(r.sub)}</div>` : ''}</td>`
      + `<td>${esc({ card: 'Thẻ', paypal: 'PayPal', debit: 'Ghi nợ', token: 'Ví', balance: 'Số dư' }[r.kind] || r.kind)}</td>`
      + `<td class="num"><b>${r.accs.length}</b></td><td class="num">${r.main}</td><td class="num">${r.sub2}</td><td><div class="card-accs">${list}</div></td></tr>`;
  }).join('') || '<tr><td colspan="6" class="muted">Không có thẻ nào khớp.</td></tr>';
  $('cardNote').textContent = unknownNum || scanned < all.length
    ? 'Facebook API chỉ trả thẻ mặc định (có khi ẩn cả số thẻ). Bấm "Quét thẻ" ở bảng chính để đọc đủ thẻ chính + thẻ phụ cho các TK còn lại — thống kê sẽ tự cập nhật.'
    : 'Bấm vào một thẻ để lọc bảng chính theo thẻ đó.';
}
function runCardDiag() {
  const acc = (SELECTED.size ? currentAccounts().find(a => SELECTED.has(a.id)) : null) || visibleAccounts()[0];
  if (!acc) return;
  const pre = $('cardDiag'); pre.hidden = false; pre.textContent = `Đang hỏi Facebook cho "${acc.name}"…`;
  chrome.runtime.sendMessage({ type: 'diagPm', id: acc.id }, res => {
    if (!res || !res.ok) { pre.textContent = 'Lỗi: ' + ((res && res.error) || 'không phản hồi'); return; }
    const d = res.data, L = [];
    L.push(`TK: ${acc.name} (${acc.accountId}) · phiên bản ${chrome.runtime.getManifest().version}`);
    L.push(`Cột hiện tại: ${accMethods(acc).map(p => (p.isDefault ? '[Chính] ' : '[Phụ] ') + p.label).join(' | ') || '(trống)'} · nguồn: ${acc.paymentSource === 'page' ? 'trang Thanh toán' : 'API'}`);
    L.push('');
    L.push('1) API funding_source_details: ' + JSON.stringify(d.funding));
    L.push('2) API all_payment_methods:');
    (d.api || []).forEach(x => L.push(`   - ${x.field}: ${x.ok ? 'OK → ' + x.data : 'LỖI → ' + x.error}`));
    L.push('3) Request đã học từ trang Thanh toán: ' + (d.learned ? `${d.learned.friendly || '?'} · từ TK ${d.learned.from} · ${d.learned.cards} thẻ · ${new Date(d.learned.at).toLocaleString('vi-VN')}` : 'CHƯA học được'));
    L.push('4) Đã lưu cho TK này: ' + (d.cache ? `${d.cache.methods.length} thẻ (${d.cache.dom ? 'đọc giao diện' : 'GraphQL'}) lúc ${new Date(d.cache.at).toLocaleString('vi-VN')}: ` + d.cache.methods.map(p => p.label).join(' | ') : 'chưa có'));
    L.push('5) Phản hồi GraphQL thấy trên trang Thanh toán (mới nhất):');
    if (!(d.log || []).length) L.push('   (chưa thấy phản hồi nào — tiện ích chưa từng mở trang Thanh toán sau khi cài bản này)');
    (d.log || []).forEach(x => L.push(`   - ${new Date(x.at).toLocaleTimeString('vi-VN')} TK ${x.accountId} · ${x.friendly || '?'} · ${x.len} ký tự · bóc được ${x.cards} thẻ · khóa: ${x.keys.join(', ')}`));
    pre.textContent = L.join('\n');
  });
}
function exportCardStats() {
  const stats = buildCardStats();
  download(['Thẻ', 'Loại', 'Hạn / ghi chú', 'Số TK', 'Chính', 'Phụ', 'Tài khoản (Chính)', 'Tài khoản (Phụ)'],
    stats.map(r => [csv(r.label), r.kind, csv(r.sub || ''), r.accs.length, r.main, r.sub2,
      csv(r.accs.filter(x => x.isDefault).map(x => `${x.a.name} (${x.a.accountId})`).join(' | ')),
      csv(r.accs.filter(x => !x.isDefault).map(x => `${x.a.name} (${x.a.accountId})`).join(' | '))]), 'thong-ke-the');
}

// Tự hỏi ngầm thẻ cho các TK chưa có (khi đã học được request) — không mở trang, chạy 1 lần mỗi lần mở bảng.
let AUTO_PM_DONE = false;
function autoScanPM() {
  if (AUTO_PM_DONE || PM_SCANNING || !DATA || !DATA.support || !DATA.support.pmReq) return;
  const ids = currentAccounts().filter(a => a.paymentSource !== 'page').map(a => a.id);
  if (!ids.length) return;
  AUTO_PM_DONE = true;
  chrome.runtime.sendMessage({ type: 'scanPM', ids, apiOnly: true }, () => void chrome.runtime.lastError);
}

// ==== Quét thẻ: đọc mục "Phương thức thanh toán" trên trang Thanh toán của từng TK ====
let PM_SCANNING = false;
function toggleScanPM() {
  if (PM_SCANNING) { chrome.runtime.sendMessage({ type: 'stopScanPM' }); showNotice('Đang dừng quét thẻ…'); return; }
  let rows = SELECTED.size ? currentAccounts().filter(a => SELECTED.has(a.id)) : visibleAccounts();
  // Không tích chọn: ưu tiên các TK chưa đọc được thẻ; nếu tất cả đã có thì quét lại toàn bộ đang hiển thị
  if (!SELECTED.size) { const miss = rows.filter(a => a.paymentSource !== 'page'); if (miss.length) rows = miss; }
  if (!rows.length) { showNotice('Không có tài khoản nào để quét.', true); return; }
  const ids = rows.map(a => a.id);
  const mins = Math.ceil(ids.length * 10 / 60);
  if (!confirm(`Quét thẻ của ${ids.length} tài khoản${SELECTED.size ? ' đã tích chọn' : ' đang hiển thị'}?\n\nTiện ích tải ngầm mã nguồn trang Thanh toán của từng TK (2 TK cùng lúc, nghỉ 1–3 giây, không mở tab) để đọc đủ thẻ chính + thẻ phụ. Chỉ khi Facebook không trả, tiện ích mới mở ngầm trang (~10 giây/TK, tối đa ~${mins} phút).\n\nBấm nút lần nữa để dừng; kết quả đã đọc được giữ lại.`)) return;
  chrome.runtime.sendMessage({ type: 'scanPM', ids }, () => void chrome.runtime.lastError);
}
// Đổ ngay thẻ vừa đọc được vào bảng (không chờ quét xong)
let PM_LIVE_BUSY = false;
function applyPmLive() {
  if (PM_LIVE_BUSY || !DATA) return;
  PM_LIVE_BUSY = true;
  chrome.storage.local.get('pmCache', st => {
    PM_LIVE_BUSY = false;
    const C = st.pmCache || {}; let changed = false;
    currentAccounts().forEach(a => {
      const c = C[a.id];
      if (c && Array.isArray(c.methods) && c.methods.length && a.paymentAt !== c.at) { a.paymentMethods = c.methods; a.paymentSource = 'page'; a.paymentAt = c.at; changed = true; }
    });
    if (changed && SUB === 'ca-nhan') render();
  });
}
function onPmScanProgress(s) {
  if (!s) return;
  PM_SCANNING = !!s.running;
  if (!s.running && s.paused) { $('scanPmBtn').textContent = 'Quét thẻ'; $('scanPmBtn').classList.remove('primary'); showNotice(`Facebook báo "thao tác quá nhanh" — tiện ích đã tạm dừng mọi quét ngầm ${s.pausedMin || 30} phút để tránh bị hạn chế thêm. Đã đọc được ${s.hit}/${s.done}.`, true); applyPmLive(); return; }
  $('scanPmBtn').textContent = PM_SCANNING ? `Dừng quét thẻ (${s.done}/${s.total})` : 'Quét thẻ';
  $('scanPmBtn').classList.toggle('primary', PM_SCANNING);
  if (PM_SCANNING) {
    const a = s.current ? currentAccounts().find(x => x.id === s.current) : null;
    const how = s.mode === 'html' ? 'tải ngầm mã nguồn trang, không mở tab' : s.mode === 'api' ? 'hỏi ngầm, không mở trang' : 'mở ngầm trang Thanh toán';
    showNotice(`${s.auto ? 'Đang tự cập nhật thẻ ngầm' : 'Đang quét thẻ'} (${how}): ${s.done}/${s.total} xong, đọc được ${s.hit}. Đang xử lý: ${a ? a.name : (s.current || '…')}`);
    applyPmLive();
    return;
  }
  showNotice(`${s.auto ? 'Tự cập nhật thẻ' : 'Quét thẻ'} xong: đọc được ${s.hit}/${s.done} tài khoản. Đang cập nhật bảng…`);
  load(false);
}
function spent(a) { if (!RANGE) return a.amountSpent; return a.id in SPEND ? SPEND[a.id] : undefined; }
// Chú thích ô Tổng tiêu: ngày thực tế đã hỏi Facebook cho TK này + múi giờ TK.
function spentTip(a) {
  if (!RANGE) return 'Tổng tiêu trọn đời của tài khoản';
  if (RANGE.preset === 'all') return 'Tổng chi tiêu trọn đời theo báo cáo Facebook (date_preset=maximum, tối đa 37 tháng gần nhất — cùng cách tính với Ads Manager "Toàn thời gian")';
  const r = SPEND_RANGES[a.id];
  const d = r ? (r.since === r.until ? dmy(r.since) : `${dmy(r.since)}–${dmy(r.until)}`) : RANGE.label;
  return `Chi tiêu ${d} theo múi giờ TK${a.timezone ? ' (' + a.timezone + ')' : ''} — cùng cách tính với Ads Manager`;
}

// ==== Tiện ích hiển thị ====
function showNotice(msg, isError) { const n = $('notice'); n.textContent = msg; n.classList.toggle('error', !!isError); n.hidden = false; }
function hideNotice() { $('notice').hidden = true; }
function currentAccounts() { return (DATA && DATA.accounts) || []; }

function sortValue(a, key) {
  if (key === 'spent') return spent(a);
  if (key === 'capLeft') return a.spendCap > 0 ? Math.max(a.spendCap - (a.amountSpent || 0), 0) : null;
  if (key === 'note') return NOTES[a.id] || '';
  if (key === 'createdTime') return a.createdTime ? Date.parse(a.createdTime) : null;
  return a[key];
}
// Tách "Visa ···· 8010" -> { brand: 'Visa', num: '···· 8010' }; PayPal/ví -> loại + chi tiết
function pmParts(p) {
  const label = String(p.label || '').trim();
  if (p.kind === 'paypal') return { brand: 'PayPal', num: label.replace(/^PayPal\s*/i, '') };
  if (p.kind === 'debit') return { brand: 'Ghi nợ', num: label };
  if (p.kind === 'token') return { brand: 'Ví', num: label };
  if (p.kind === 'balance') return { brand: 'Số dư', num: label.replace(/^Số dư trả trước\s*·?\s*/, '') || 'trả trước' };
  const m = label.match(/^(.*?)[\s·•*xX]*?(\d{4})$/);
  if (m && m[1].trim()) return { brand: m[1].trim().replace(/[·•*]+$/, '').trim(), num: '···· ' + m[2] };
  return { brand: label, num: '' };
}
const TAX_STATUS_VI = { 0: 'Chưa rõ trạng thái', 1: 'Không yêu cầu MST', 2: 'Facebook yêu cầu bổ sung MST', 3: 'Đã gửi MST', 4: 'MST không xác thực được', 5: 'Tài khoản cá nhân' };
function taxTip(a) {
  const p = [];
  if (a.bizName) p.push('Doanh nghiệp: ' + a.bizName);
  if (a.taxType) p.push('Loại: ' + a.taxType);
  if (a.taxStatus != null && TAX_STATUS_VI[a.taxStatus]) p.push(TAX_STATUS_VI[a.taxStatus]);
  return p.join(' · ') || (a.taxId ? 'Đã khai mã số thuế' : 'Tài khoản chưa khai mã số thuế trong Thông tin doanh nghiệp');
}
function visibleAccounts() {
  const q = $('search').value.trim().toLowerCase();
  const st = $('statusFilter').value;
  const tf = $('taxFilter').value;
  let rows = currentAccounts().filter(a => {
    if (st && a.statusKind !== st) return false;
    if (tf === 'has' && !a.taxId) return false;
    if (tf === 'none' && (a.taxId || !a.taxKnown)) return false;
    if (!q) return true;
    return (a.name || '').toLowerCase().includes(q) || String(a.accountId || '').includes(q) || (NOTES[a.id] || '').toLowerCase().includes(q)
      || (a.taxId || '').includes(q) || cardText(a).includes(q);
  });
  if (SORT.key) rows = rows.slice().sort((x, y) => {
    const vx = sortValue(x, SORT.key), vy = sortValue(y, SORT.key);
    const nx = vx === null || vx === undefined, ny = vy === null || vy === undefined;
    if (nx && ny) return 0; if (nx) return 1; if (ny) return -1;
    const cmp = typeof vx === 'number' && typeof vy === 'number' ? vx - vy : String(vx).localeCompare(String(vy), 'vi');
    return cmp * SORT.dir;
  });
  return rows;
}

function render() {
  if (SUB === 'bm') return renderBM();
  if (SUB === 'page') return renderPages();
  const cols = visibleColumns();
  const rows = visibleAccounts();
  const src = DATA;
  $('who').textContent = DATA && DATA.user
    ? `Đăng nhập: ${DATA.user.name} · ${DATA.accounts.length} TKQC`
    : (DATA ? `${DATA.accounts.length} TKQC` : 'Chưa tải dữ liệu');

  // tiêu đề + colgroup (độ rộng cột)
  const widthOf = c => WIDTHS[c.key] || c.w || 120;
  $('colgroup').innerHTML = cols.map(c => `<col data-key="${c.key}" style="width:${widthOf(c)}px">`).join('');
  $('tbl').style.width = cols.reduce((s, c) => s + widthOf(c), 0) + 'px';
  $('head-row').innerHTML = cols.map(c => {
    if (c.key === 'check') return `<th class="col-check"><input type="checkbox" id="chkAll"></th>`;
    const label = c.label;
    const ind = SORT.key === c.sort ? `<span class="sort-ind">${SORT.dir === 1 ? '▲' : '▼'}</span>` : '';
    const grip = c.noresize ? '' : `<span class="resizer" data-key="${c.key}"></span>`;
    return `<th class="sortable ${c.cls || ''} ${c.num ? 'num' : ''}" data-sort="${c.sort}" title="${esc(label)}">${esc(label)}${ind}${grip}</th>`;
  }).join('');
  $('head-row').querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => {
    if (RESIZING || Date.now() - JUST_RESIZED_AT < 250) return;
    const key = th.dataset.sort;
    if (SORT.key === key) SORT.dir = -SORT.dir;
    else { SORT.key = key; SORT.dir = ['name', 'statusLabel', 'disableReason', 'payment', 'accountType', 'timezone', 'currency', 'role', 'taxId'].includes(key) ? 1 : -1; }
    render();
  }));
  $('head-row').querySelectorAll('.resizer').forEach(rz => rz.addEventListener('mousedown', startResize));

  // thân bảng
  $('rows').innerHTML = rows.map(a =>
    '<tr>' + cols.map(c => `<td class="${c.cls || ''} ${c.num ? 'num' : ''}">${c.cell(a)}</td>`).join('') + '</tr>'
  ).join('');
  $('rows').querySelectorAll('.note-input').forEach(inp => inp.addEventListener('change', async () => {
    NOTES[inp.dataset.id] = inp.value; await chrome.storage.local.set({ notes: NOTES });
  }));
  $('rows').querySelectorAll('.rowchk').forEach(cb => cb.addEventListener('change', () => {
    if (cb.checked) SELECTED.add(cb.dataset.id); else SELECTED.delete(cb.dataset.id);
    syncChkAll(); updateInvoiceBtn();
  }));
  const chkAll = $('chkAll');
  if (chkAll) {
    syncChkAll();
    chkAll.addEventListener('change', () => {
      visibleAccounts().forEach(a => { if (chkAll.checked) SELECTED.add(a.id); else SELECTED.delete(a.id); });
      render(); updateInvoiceBtn();
    });
  }
  updateInvoiceBtn();

  // tổng cộng — khi quy đổi thì cộng chung 1 tiền tệ, không thì gộp theo tiền gốc
  const sumFor = key => {
    if (TARGET) {
      let s = 0, has = false;
      rows.forEach(a => { const v = key === 'spent' ? spent(a) : a[key]; const c = convVal(v, a.currency); if (typeof c === 'number') { s += c; has = true; } });
      return has ? fmtCur(s, TARGET) : '';
    }
    const byCur = {};
    rows.forEach(a => { const v = key === 'spent' ? spent(a) : a[key]; if (typeof v === 'number') byCur[a.currency] = (byCur[a.currency] || 0) + v; });
    const curs = Object.keys(byCur);
    return curs.map(c => `${fmtCur(byCur[c], c)}${curs.length > 1 ? ' ' + c : ''}`).join(' + ');
  };
  $('foot-row').innerHTML = cols.map(c => {
    let html = '';
    if (c.foot) html = c.foot(rows);
    else if (c.sumSpent) html = sumFor('spent');
    else if (c.sumKey) html = sumFor(c.sumKey);
    return `<td class="${c.cls || ''} ${c.num ? 'num' : ''}">${html}</td>`;
  }).join('');

  const all = currentAccounts(), nHas = all.filter(a => a.taxId).length, nNone = all.filter(a => !a.taxId && a.taxKnown).length;
  const taxTxt = (nHas || nNone) ? ` · MST: ${nHas} đã có, ${nNone} chưa có` : '';
  $('foot-note').textContent = (RANGE ? `Chi tiêu: ${RANGE.label} · ` : '') + (src && src.fetchedAt ? 'Cập nhật: ' + new Date(src.fetchedAt).toLocaleString('vi-VN') : '') + taxTxt;
}

// ==== Bảng Business Manager & Page (có sắp xếp khi bấm tiêu đề) ====
let BMSORT = { key: null, dir: 1 };
const bmSettingsUrl = id => `https://business.facebook.com/latest/settings/business_overview/?nav_ref=bm_settings_redirect_migration&bm_redirect_migration=true&business_id=${id}`;
const dash = '<span class="muted">—</span>';

const BM_COLS = [
  { key: 'status', label: 'Trạng thái', w: 210, val: b => b.status || null,
    // Hiện kèm tên trường + giá trị thô FB trả về (để đối chiếu, vì FB không công bố ý nghĩa các trường ẩn).
    cell: b => {
      const raw = Object.entries(b.rawExtra || {}).map(([k, v]) => `${k}=${v}`).join('\n');
      if (!b.status) return raw ? `${dash}<div class="acc-id" title="${esc(raw)}">${esc(raw.split('\n')[0])}</div>` : dash;
      const pill = `<span class="status ${b.status === 'Restricted' ? 'disabled' : 'active'}" title="${esc(raw)}"><span class="dot"></span>${b.status === 'Restricted' ? 'Hạn chế' : 'Live'}</span>`;
      return pill + (b.statusWhy ? `<div class="acc-id trunc" title="${esc(raw)}">${esc(b.statusWhy)}</div>` : '');
    } },
  { key: 'name', label: 'Tên BM', w: 300, cell: b => `<a class="acc-name lnk" href="${bmSettingsUrl(esc(b.id))}" target="_blank" rel="noopener" title="Mở Cài đặt cho doanh nghiệp">${esc(b.name)}</a><div class="acc-id">${esc(b.id)}${b.primaryPage ? ' · ' + esc(b.primaryPage) : ''}</div>` },
  { key: 'bmType', label: 'Loại BM', w: 100, val: b => b.limit || null, cell: b => b.bmType ? `<b>${esc(b.bmType)}</b>` : dash },
  { key: 'role', label: 'Quyền sở hữu', w: 130, cell: b => esc(b.role) },
  { key: 'limit', label: 'TKQC / Giới hạn', w: 130, num: true, val: b => b.limit || null,
    cell: b => b.limit ? `<span title="${b.limitSource === 'scan' ? 'Đọc từ trang Cài đặt doanh nghiệp' + (b.limitAt ? ' lúc ' + new Date(b.limitAt).toLocaleString('vi-VN') : '') : 'Facebook API trả về'}">${b.slAdaccount == null ? '?' : b.slAdaccount} <span class="muted">/ ${b.limit}</span></span>`
      : (b.canCreate === false ? '<span class="muted" title="Facebook báo BM này hiện không tạo thêm được TKQC (đã hết hạn mức hoặc chưa đủ điều kiện)">Hết hạn mức</span>'
        : (b.canCreate === true ? '<span class="verified" title="BM này vẫn tạo thêm được TKQC">Còn tạo được</span>' : dash)) },
  { key: 'verified', label: 'Verified', w: 130, cell: b => `<span class="${b.verified === 'VERIFIED' ? 'verified' : (b.verified === 'REJECTED' ? 'low' : 'muted')}">${esc(b.verified)}</span>` },
  { key: 'created', label: 'Ngày tạo', w: 110, cell: b => shortDate(b.created), val: b => b.created ? Date.parse(b.created) : null },
  { key: 'slAdmin', label: 'SL Admin', w: 95, num: true, cell: b => b.slAdmin == null ? '' : b.slAdmin },
  { key: 'slAdaccount', label: 'SL TKQC', w: 95, num: true, cell: b => b.slAdaccount == null ? '' : b.slAdaccount }
];

const PAGE_COLS = [
  { key: 'stt', label: 'STT', w: 60, num: true, cell: p => p.stt },
  { key: 'name', label: 'Page', w: 300, cell: p => `<a class="acc-name lnk" href="${esc(p.link)}" target="_blank" rel="noopener" title="Mở Page">${esc(p.name)}</a><div class="acc-id">${esc(p.id)}</div>` },
  { key: 'verified', label: 'Xác thực', w: 130, cell: p => esc(p.verified) },
  { key: 'posts', label: 'SL Post', w: 90, num: true, cell: p => p.posts == null ? '' : p.posts },
  { key: 'created', label: 'Ngày tạo Page', w: 120, cell: p => p.created ? shortDate(p.created) : dash, val: p => p.created ? Date.parse(p.created) : null },
  { key: 'businessId', label: 'Thuộc BM', w: 170, cell: p => p.businessId ? esc(p.businessId) : dash },
  { key: 'currency', label: 'Tiền tệ', w: 80, cell: p => p.currency ? esc(p.currency) : dash },
  { key: 'canAdvertise', label: 'Có thể QC', w: 95, cell: p => p.canAdvertise == null ? dash : (p.canAdvertise ? '<span class="verified">✓</span>' : '✕') },
  { key: 'banReason', label: 'Lý do ban QC', w: 180, cell: p => p.banReason ? esc(p.banReason) : dash }
];

function renderTable(cols, rows, headId, bodyId, footId, sortState, footText) {
  // Độ rộng cố định theo cols[].w (table-layout: fixed lấy theo hàng tiêu đề)
  const tbl = $(headId).closest('table');
  if (tbl) tbl.style.width = Math.max(cols.reduce((s, c) => s + (c.w || 120), 0), tbl.parentElement.clientWidth - 2) + 'px';
  $(headId).innerHTML = cols.map(c => {
    const ind = sortState.key === c.key ? `<span class="sort-ind">${sortState.dir === 1 ? '▲' : '▼'}</span>` : '';
    return `<th class="sortable ${c.num ? 'num' : ''}" data-k="${c.key}" style="width:${c.w || 120}px">${esc(c.label)}${ind}</th>`;
  }).join('');
  $(headId).querySelectorAll('th.sortable').forEach(th => th.addEventListener('click', () => {
    const k = th.dataset.k;
    if (sortState.key === k) sortState.dir = -sortState.dir; else { sortState.key = k; sortState.dir = 1; }
    render();
  }));
  let rs = rows.slice();
  if (sortState.key) {
    const c = cols.find(x => x.key === sortState.key);
    rs.sort((a, b) => {
      const va = c.val ? c.val(a) : a[sortState.key], vb = c.val ? c.val(b) : b[sortState.key];
      const na = va == null, nb = vb == null;
      if (na && nb) return 0; if (na) return 1; if (nb) return -1;
      const cmp = typeof va === 'number' && typeof vb === 'number' ? va - vb : String(va).localeCompare(String(vb), 'vi');
      return cmp * sortState.dir;
    });
  }
  $(bodyId).innerHTML = rs.map(r => '<tr>' + cols.map(c => `<td class="${c.num ? 'num' : ''}">${c.cell(r)}</td>`).join('') + '</tr>').join('');
  $(footId).innerHTML = `<td colspan="${cols.length}" class="muted">${footText(rs.length)}</td>`;
}

function renderBM() {
  const q = $('search').value.trim().toLowerCase();
  const rows = ((BM && BM.businesses) || []).filter(b => !q || (b.name || '').toLowerCase().includes(q) || String(b.id).includes(q));
  renderTable(BM_COLS, rows, 'head-bm', 'rows-bm', 'foot-bm', BMSORT,
    n => `${n} Business Manager` + (BM && BM.fetchedAt ? ' · Cập nhật: ' + new Date(BM.fetchedAt).toLocaleString('vi-VN') : ''));
  $('who').textContent = BM ? `${(BM.businesses || []).length} Business Manager` : 'Đang tải BM…';
}

function renderPages() {
  const q = $('search').value.trim().toLowerCase();
  const rows = ((PAGES && PAGES.pages) || []).filter(p => !q || (p.name || '').toLowerCase().includes(q) || String(p.id).includes(q));
  renderTable(PAGE_COLS, rows, 'head-page', 'rows-page', 'foot-page', PSORT,
    n => `${n} Page` + (PAGES && PAGES.fetchedAt ? ' · Cập nhật: ' + new Date(PAGES.fetchedAt).toLocaleString('vi-VN') : ''));
  $('who').textContent = PAGES ? `${(PAGES.pages || []).length} Page` : 'Đang tải Page…';
}

function exportCsv() {
  if (SUB === 'bm') {
    const rows = (BM && BM.businesses) || [];
    download(['Trạng thái', 'Tên BM', 'ID', 'Loại BM', 'Quyền', 'Giới hạn TKQC', 'Verified', 'Ngày tạo', 'SL Admin', 'SL TKQC'],
      rows.map(b => [b.status || '', csv(b.name), `="${b.id}"`, b.bmType || '', b.role, b.limit ?? '', b.verified, shortDate(b.created), b.slAdmin ?? '', b.slAdaccount ?? '']), 'bm');
    return;
  }
  if (SUB === 'page') {
    const rows = (PAGES && PAGES.pages) || [];
    download(['STT', 'Page', 'ID', 'Xác thực', 'SL Post', 'Ngày tạo', 'Thuộc BM', 'Tiền tệ', 'Có thể QC', 'Lý do ban'],
      rows.map(p => [p.stt, csv(p.name), `="${p.id}"`, p.verified, p.posts ?? '', p.created ? shortDate(p.created) : '', p.businessId || '', p.currency || '', p.canAdvertise == null ? '' : (p.canAdvertise ? 'Có' : 'Không'), p.banReason || '']), 'pages');
    return;
  }
  const cols = visibleColumns();
  const rows = visibleAccounts();
  const head = cols.map(c => c.label).concat('ID');
  const body = rows.map(a => cols.map(c => csvCell(c, a)).concat(`="${a.accountId}"`));
  download(head, body, SUB === 'bm' ? 'tkqc-bm' : 'tkqc');
}
function csvCell(c, a) {
  switch (c.key) {
    case 'status': return a.statusLabel;
    case 'account': return csv(a.name);
    case 'rootId': return csv((a.rootId || '') + (a.rootType ? ' ' + a.rootType : ''));
    case 'balance': return a.balance ?? '';
    case 'threshold': return a.threshold ?? '';
    case 'thresholdLeft': return a.thresholdLeft ?? '';
    case 'spendCap': return a.spendCap ?? (a.dailyLimit ? a.dailyLimit + '/ngày (Meta)' : '');
    case 'setLimit': return a.spendCap > 0 ? Math.max(a.spendCap - (a.amountSpent || 0), 0) : '';
    case 'spent': return spent(a) ?? '';
    case 'accountType': return csv(a.accountType || '');
    case 'payment': return csv((a.paymentMethods || []).length ? a.paymentMethods.map(p => (p.isDefault ? '[Mặc định] ' : '') + p.label + (p.sub ? ' (' + p.sub + ')' : '')).join(' | ') : (a.payment || ''));
    case 'taxId': return a.taxId ? `="${a.taxId}"` : (a.taxKnown ? 'Chưa có MST' : '');
    case 'nextBill': return a.nextBill ? shortDate(a.nextBill) : '';
    case 'hiddenAdmins': return a.hiddenAdmins ?? '';
    case 'timezone': return csv(a.timezone || '');
    case 'disableReason': return csv(a.disableReason || '');
    case 'createdTime': return shortDate(a.createdTime);
    case 'note': return csv(NOTES[a.id] || '');
    case 'currency': return a.currency;
    case 'role': return a.role;
    default: return '';
  }
}
function download(head, rows, name) {
  const lines = [head.join(',')].concat(rows.map(r => r.join(',')));
  const blob = new Blob(['﻿' + lines.join('\n')], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = `${name}-${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  URL.revokeObjectURL(a.href);
}
