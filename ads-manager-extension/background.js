// Service worker: quản lý token (ưu tiên token bắt từ hook), gọi Graph API
// cho TK cá nhân / BM / Page, chi tiêu theo ngày, và cảnh báo tự động.

const GRAPH = 'https://graph.facebook.com/v19.0';

const TOKEN_SOURCES = [
  'https://adsmanager.facebook.com/adsmanager/manage/campaigns',
  'https://business.facebook.com/adsmanager/manage/campaigns',
  'https://www.facebook.com/adsmanager/manage/campaigns'
];

const ACC_FIELDS_BASE = [
  'name', 'account_id', 'account_status', 'disable_reason',
  'balance', 'amount_spent', 'spend_cap', 'currency',
  'adspaymentcycle{threshold_amount}', 'min_daily_budget',
  'funding_source_details{id,display_string,type}', 'timezone_name', 'adtrust_dsl', 'tasks', 'created_time'
];
// Trường có thể không tồn tại tùy version/tài khoản — dò trước khi dùng để không vỡ cả request.
// tax_id* / business_name: thông tin doanh nghiệp + mã số thuế (MST) khai trên trang Thanh toán.
// all_payment_methods: TẤT CẢ phương thức thanh toán của TK (thẻ chính + thẻ phụ, PayPal, ghi nợ, ví) — trường
// nội bộ, token Ads Manager thường đọc được; funding_source_details chỉ cho thẻ mặc định.
// Thử từ đầy đủ -> gọn dần: bản nào Facebook chấp nhận thì dùng (một trường con lạ cũng làm hỏng cả request).
const ALL_PM_VARIANTS = [
  'all_payment_methods{pm_credit_card{data{display_string,exp_month,exp_year,is_verified,credential_id}},payment_method_paypal{data{email_address,credential_id}},payment_method_direct_debits{data{display_string,status,credential_id}},payment_method_tokens{data{current_balance,type,credential_id}},payment_method_stored_balances{data{balance,credential_id}}}',
  'all_payment_methods{pm_credit_card{data{display_string,exp_month,exp_year,is_verified,credential_id}},payment_method_paypal{data{email_address}}}',
  'all_payment_methods{pm_credit_card{data{display_string,exp_month,exp_year}}}',
  'all_payment_methods'
];
const ACC_FIELDS_RISKY = ['is_prepay_account', 'users.summary(true)', 'business{id,name}', 'owner', 'tax_id', 'tax_id_status', 'tax_id_type', 'business_name'].concat(ALL_PM_VARIANTS);
const FIELD_SUPPORT_V = 4; // tăng khi thêm trường vào ACC_FIELDS_RISKY để dò lại trên máy đã cài

async function supportedFields(token) {
  const { fieldSupport, fieldSupportV } = await chrome.storage.local.get(['fieldSupport', 'fieldSupportV']);
  if (fieldSupport && fieldSupportV === FIELD_SUPPORT_V) return fieldSupport;
  const ok = [], errors = {};
  let pmDone = false;
  // 1 request batch cho tất cả trường thay vì 12 request nối tiếp
  const urls = ACC_FIELDS_RISKY.map(f => `me/adaccounts?fields=${encodeURIComponent(f)}&limit=1`);
  let res = null;
  try {
    const body = new URLSearchParams({ access_token: token, include_headers: 'false', batch: JSON.stringify(urls.map(u => ({ method: 'GET', relative_url: u }))) });
    const r = await fetch(`${GRAPH}/`, { method: 'POST', body }); const j = await r.json(); if (Array.isArray(j)) res = j;
  } catch (_) {}
  ACC_FIELDS_RISKY.forEach((f, i) => {
    const isPm = f.startsWith('all_payment_methods');
    if (isPm && pmDone) return;
    const r = res && res[i];
    if (r && r.code === 200) { ok.push(f); if (isPm) pmDone = true; }
    else { let msg = 'lỗi'; try { msg = JSON.parse(r.body).error.message; } catch (_) {} errors[f.split('{')[0]] = msg; }
  });
  if (!res) for (const f of ACC_FIELDS_RISKY) {
    const isPm = f.startsWith('all_payment_methods');
    if (isPm && pmDone) continue;
    try { await graphGet(`me/adaccounts?fields=${encodeURIComponent(f)}&limit=1`, token); ok.push(f); if (isPm) pmDone = true; }
    catch (e) { errors[f.split('{')[0]] = e.message; }
  }
  await chrome.storage.local.set({ fieldSupport: ok, fieldSupportV: FIELD_SUPPORT_V, fieldErrors: errors });
  return ok;
}

chrome.runtime.onInstalled.addListener(setupAlarm);
chrome.runtime.onStartup.addListener(setupAlarm);

chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('dashboard.html') });
});

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  switch (msg.type) {
    case 'capturedToken':
      if (msg.token) chrome.storage.local.set({ fbToken: msg.token, fbTokenAt: Date.now() });
      return;
    case 'invoiceDone':
      if (_sender && _sender.tab && PENDING[_sender.tab.id]) PENDING[_sender.tab.id]();
      return;
    case 'bmProbe':
      onBmProbe(msg.probe, _sender && _sender.tab ? _sender.tab.id : null);
      return;
    case 'pmProbe':
      onPmProbe(msg, _sender && _sender.tab ? _sender.tab.id : null);
      return;
    case 'diagPm':
      diagPm(msg.id).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'pmGraph':
      onPmGraph(msg.probe, _sender && _sender.tab ? _sender.tab.id : null);
      return;
    case 'scanPM':
      scanPM(msg.ids || [], { apiOnly: !!msg.apiOnly }).catch(() => {});
      sendResponse({ ok: true });
      return;
    case 'stopScanPM':
      PMSCAN.stop = true;
      sendResponse({ ok: true });
      return;
    case 'diagBm':
      diagBm(msg.id).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'scanBM':
      scanBM(msg.ids || [], { apiOnly: !!msg.apiOnly }).catch(() => {});
      sendResponse({ ok: true });
      return;
    case 'stopScanBM':
      SCAN.stop = true;
      sendResponse({ ok: true });
      return;
    case 'loadAccounts':
      loadAccounts(!!msg.forceToken).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'loadBM':
      loadBM(!!msg.reprobe).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'loadPages':
      loadPages().then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'loadSpend':
      loadSpend(msg.since, msg.until, msg.preset).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'renameAccount':
      renameAccount(msg.id, msg.name).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'setSpendCap':
      setSpendCap(msg.id, msg.capMinor, msg.action).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'downloadInvoices':
      downloadInvoices(msg.items, msg.start, msg.end, msg.report).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'openInvoicePages':
      openInvoicePages(msg.pages, { parallel: msg.parallel, gapMin: msg.gapMin, gapMax: msg.gapMax }).then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'getRates':
      getRates().then(d => sendResponse({ ok: true, data: d })).catch(e => sendResponse({ ok: false, error: e.message }));
      return true;
    case 'setAlerts':
      chrome.storage.local.set({ alertsEnabled: !!msg.enabled });
      setupAlarm();
      return;
  }
});

// ==== Token ====
async function getToken(force) {
  if (!force) {
    const { fbToken } = await chrome.storage.local.get('fbToken');
    if (fbToken) return fbToken;
  }
  for (const url of TOKEN_SOURCES) {
    try {
      const res = await fetch(url, { credentials: 'include' });
      const html = await res.text();
      const m = html.match(/EAA[A-Za-z0-9]{60,}/);
      if (m) { await chrome.storage.local.set({ fbToken: m[0], fbTokenAt: Date.now() }); return m[0]; }
    } catch (_) { /* thử nguồn kế tiếp */ }
  }
  throw new Error('Không lấy được access token. Hãy mở & đăng nhập facebook.com (có TKQC), lướt qua Trình quản lý quảng cáo một lần, rồi bấm "Tải lại dữ liệu".');
}

async function graphGet(path, token) {
  const sep = path.includes('?') ? '&' : '?';
  const res = await fetch(`${GRAPH}/${path}${sep}access_token=${token}`);
  const json = await res.json();
  if (json.error) {
    const e = new Error(json.error.message || 'Lỗi Graph API'); e.code = json.error.code;
    if ([4, 17, 32, 613, 80000, 80004].includes(e.code)) { e.message = 'Facebook giới hạn tần suất (' + e.code + '): ' + e.message; pauseScans(30); }
    throw e;
  }
  return json;
}

// Gộp nhiều GET thành 1 request (Graph API batch, tối đa 50/lần); các lô chạy song song.
async function graphBatch(token, relUrls, parallel) {
  const out = new Array(relUrls.length).fill(null);
  const chunks = [];
  for (let i = 0; i < relUrls.length; i += 50) chunks.push({ start: i, urls: relUrls.slice(i, i + 50) });
  const runChunk = async c => {
    const body = new URLSearchParams({ access_token: token, include_headers: 'false', batch: JSON.stringify(c.urls.map(u => ({ method: 'GET', relative_url: u }))) });
    const res = await fetch(`${GRAPH}/`, { method: 'POST', body });
    const json = await res.json();
    if (!Array.isArray(json)) { const e = new Error((json && json.error && json.error.message) || 'Lỗi batch'); e.code = json && json.error && json.error.code; throw e; }
    json.forEach((r, k) => { try { out[c.start + k] = r && r.code === 200 ? JSON.parse(r.body) : null; } catch (_) { out[c.start + k] = null; } });
  };
  const P = Math.max(1, Math.min(parallel || 2, 6)); // số lô chạy song song (Graph API chịu được tốt hơn tải trang web)
  for (let i = 0; i < chunks.length; i += P) await Promise.all(chunks.slice(i, i + P).map(runChunk));
  return out;
}

async function graphPost(path, params, token) {
  const body = new URLSearchParams(Object.assign({ access_token: token }, params));
  const res = await fetch(`${GRAPH}/${path}`, { method: 'POST', body });
  const json = await res.json();
  if (json.error) {
    // error_user_msg: câu giải thích của Facebook (vd. lý do không đặt được giới hạn) — ưu tiên hiện cho người dùng
    const e = new Error(json.error.error_user_msg || json.error.message || 'Lỗi Graph API');
    e.code = json.error.code; e.detail = json.error.message; throw e;
  }
  return json;
}

// Đổi tên tài khoản quảng cáo qua Graph API và cập nhật cache.
async function renameAccount(id, name) {
  return withToken(async token => {
    await graphPost(id, { name }, token);
    const { lastData } = await chrome.storage.local.get('lastData');
    if (lastData && lastData.accounts) {
      const a = lastData.accounts.find(x => x.id === id);
      if (a) { a.name = name; await chrome.storage.local.set({ lastData }); }
    }
    return { id, name };
  });
}

// Đặt giới hạn chi tiêu (spend_cap) cho tài khoản. capMinor tính theo đơn vị nhỏ
// nhất của tiền tệ TK (VND: đồng; USD: cent).
//   action = 'set'    : đặt giới hạn mới = capMinor
//   action = 'remove' : gỡ giới hạn (thử lần lượt các cách Facebook chấp nhận)
//   action = 'reset'  : đặt lại số đã tiêu tính vào giới hạn về 0, giữ nguyên mức giới hạn
async function setSpendCap(id, capMinor, action) {
  return withToken(async token => {
    action = action || (capMinor > 0 ? 'set' : 'remove');
    let how = action;
    if (action === 'reset') {
      await graphPost(id, { spend_cap_action: 'reset' }, token);
    } else if (action === 'remove') {
      const tries = [{ spend_cap_action: 'delete' }, { spend_cap: '0' }, { spend_cap_action: 'reset', spend_cap: '0' }];
      let lastErr = null;
      for (const prm of tries) {
        try { await graphPost(id, prm, token); how = 'remove:' + JSON.stringify(prm); lastErr = null; break; } catch (e) { lastErr = e; }
      }
      if (lastErr) throw lastErr;
    } else {
      await graphPost(id, { spend_cap: String(capMinor) }, token);
    }
    // Đọc lại từ Facebook để chắc chắn giá trị thật sau khi đổi
    let capNow = null, spentNow = null;
    try {
      const j = await graphGet(`${id}?fields=spend_cap,amount_spent,currency`, token);
      const cur = j.currency || 'VND';
      capNow = money(j.spend_cap, cur); spentNow = money(j.amount_spent, cur);
      if (!(capNow > 0)) capNow = null;
    } catch (_) {}
    const { lastData } = await chrome.storage.local.get('lastData');
    if (lastData && lastData.accounts) {
      const a = lastData.accounts.find(x => x.id === id);
      if (a) {
        const cur = a.currency;
        if (capNow !== null || action === 'remove') a.spendCap = capNow;
        else if (action === 'set') a.spendCap = ZERO_DECIMAL.has(cur) ? capMinor : capMinor / 100;
        if (spentNow !== null) a.amountSpent = spentNow;
        await chrome.storage.local.set({ lastData });
      }
    }
    return { id, action, how, spendCap: capNow, amountSpent: spentNow };
  });
}

// Tải hóa đơn/báo cáo PDF chính chủ của Facebook cho từng TK, lưu vào thư mục
// theo tên "Tên TK - ID.pdf". Dùng phiên đăng nhập FB hiện tại của trình duyệt.
function sanitizeName(s) {
  return String(s || '').replace(/[\\/:*?"<>|\n\r\t]/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) || 'TKQC';
}
async function downloadInvoices(items, start, end, report) {
  let ok = 0, fail = 0;
  for (const it of items) {
    const upl = `upl_${Date.now()}_${(crypto.randomUUID ? crypto.randomUUID() : Math.random().toString(36).slice(2))}`;
    const url = `https://adsmanager.facebook.com/ads/manage/invoices_generator/?act=${it.accountId}`
      + `&time_end=${end}&ts=${start}&upl_session_id=${upl}&format=pdf&report=${report ? 'true' : 'false'}`;
    const filename = `G7-HoaDon/${sanitizeName(it.name)} - ${it.accountId}.pdf`;
    try {
      await new Promise((res, rej) => {
        chrome.downloads.download({ url, filename, conflictAction: 'uniquify' }, id => {
          if (chrome.runtime.lastError || id === undefined) rej(new Error(chrome.runtime.lastError ? chrome.runtime.lastError.message : 'download failed'));
          else res(id);
        });
      });
      ok++;
    } catch (_) { fail++; }
    await new Promise(r => setTimeout(r, 500)); // giãn cách để FB không chặn
  }
  return { total: items.length, ok, fail };
}

// Mở NGẦM lần lượt từng trang hóa đơn trong cửa sổ thu nhỏ (không focus, ẩn khỏi
// màn hình), tự bấm tải, rồi tự đóng — không xen vào tab của người dùng.
var PENDING = {};
function downloadOneTab(url) {
  return new Promise(function (resolve) {
    // KHÔNG minimize: cửa sổ minimized bị Chrome ngừng render nên Facebook không
    // dựng menu "Tải xuống" -> không tạo được link PDF. Dùng cửa sổ nhỏ, KHÔNG focus
    // (không cướp màn hình / không đổi tab), đặt lệch ra góc; tải xong tự đóng.
    chrome.windows.create({ url: url, focused: false, type: 'popup', width: 360, height: 300, top: 0, left: 0 }, function (win) {
      if (!win || !win.tabs || !win.tabs[0]) { resolve(); return; }
      var wid = win.id, tid = win.tabs[0].id, done = false;
      var finish = function () {
        if (done) return; done = true; delete PENDING[tid];
        setTimeout(function () { try { chrome.windows.remove(wid); } catch (e) {} resolve(); }, 4000);
      };
      PENDING[tid] = finish;        // content script bấm tải xong -> chờ 4s rồi đóng cửa sổ
      setTimeout(finish, 45000);    // timeout nếu không tự bấm được (đủ thời gian FB tải + render)
    });
  });
}
// Tải nhiều TK: chạy tối đa `parallel` cửa sổ nền song song, xong cái nào lấy TK
// kế tiếp. Giữa các TK nghỉ ngẫu nhiên gapMin..gapMax ms (giống người thật) — tải
// dồn dập quá Facebook báo spam / bắt xác minh. Mặc định: từng TK, nghỉ 6–10s.
function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }
function rnd(min, max) { return Math.floor(min + Math.random() * (max - min + 1)); }
async function openInvoicePages(pages, opts) {
  opts = opts || {};
  var parallel = Math.max(1, Math.min(opts.parallel || 1, 4));
  var gapMin = opts.gapMin >= 0 ? opts.gapMin : 6000;
  var gapMax = opts.gapMax >= gapMin ? opts.gapMax : Math.max(gapMin, 10000);
  var next = 0;
  async function worker(idx) {
    // lệch pha các worker để không mở nhiều cửa sổ cùng một nhịp
    if (idx > 0) await sleep(idx * rnd(2000, 3500));
    while (next < pages.length) {
      var url = pages[next++];
      await downloadOneTab(url);
      if (next < pages.length) await sleep(rnd(gapMin, gapMax));
    }
  }
  var workers = [];
  for (var w = 0; w < Math.min(parallel, pages.length); w++) workers.push(worker(w));
  await Promise.all(workers);
  return { opened: pages.length };
}

// Lưu bản đồ ID tài khoản -> tên, để đặt tên file hóa đơn khi tải từ Facebook.
async function updateAcctNames(accounts) {
  const { acctNames } = await chrome.storage.local.get('acctNames');
  const map = acctNames || {};
  accounts.forEach(a => { if (a.accountId) map[a.accountId] = a.name; });
  await chrome.storage.local.set({ acctNames: map });
}

// Tự đổi tên & xếp file hóa đơn PDF tải từ Facebook vào Downloads/G7-HoaDon
// theo "Tên TK - ID.pdf" (đọc act=<ID> trong URL tải).
chrome.downloads.onDeterminingFilename.addListener((item, suggest) => {
  const url = item.finalUrl || item.url || '';
  if (!/facebook\.com/.test(url) || !/invoices_generator|invoice|\bact=\d+/.test(url)) return;
  const m = /[?&]act=(\d+)/.exec(url);
  if (!m) return;
  const act = m[1];
  chrome.storage.local.get('acctNames', data => {
    const name = (data.acctNames || {})[act] || 'TKQC';
    suggest({ filename: `G7-HoaDon/${sanitizeName(name)} - ${act}.pdf`, conflictAction: 'uniquify' });
  });
  return true;
});

const STATIC_RATES = { USD: 1, VND: 25400, EUR: 0.92, GBP: 0.78, THB: 36, SGD: 1.35, JPY: 150, CNY: 7.2, KRW: 1350, AUD: 1.5, MYR: 4.7, PHP: 57, INR: 83 };
async function getRates() {
  const { rates, ratesAt } = await chrome.storage.local.get(['rates', 'ratesAt']);
  if (rates && ratesAt && Date.now() - ratesAt < 12 * 3600 * 1000) return rates;
  try {
    const res = await fetch('https://open.er-api.com/v6/latest/USD');
    const j = await res.json();
    if (j && j.rates && j.rates.VND) { await chrome.storage.local.set({ rates: j.rates, ratesAt: Date.now() }); return j.rates; }
  } catch (_) {}
  return rates || STATIC_RATES;
}

// Tự lấy token mới nếu hết hạn (code 190) rồi thử lại một lần.
async function withToken(fn, force) {
  let token = await getToken(force);
  try { return await fn(token); }
  catch (e) {
    if (e.code === 190 && !force) { token = await getToken(true); return await fn(token); }
    throw e;
  }
}

// ==== Lấy tài khoản ====
async function fetchPaged(node, token, tag, fields) {
  const out = [];
  let after = null;
  for (let page = 0; page < 25; page++) {
    const q = `${node}?fields=${fields}&limit=100${after ? '&after=' + after : ''}`;
    const json = await graphGet(q, token);
    (json.data || []).forEach(a => out.push(tag ? Object.assign({ __bm: tag }, a) : a));
    after = json.paging && json.paging.next && json.paging.cursors ? json.paging.cursors.after : null;
    if (!after) break;
  }
  return out;
}

async function accFields(token) {
  const extra = await supportedFields(token);
  return ACC_FIELDS_BASE.concat(extra).join(',');
}

async function loadAccounts(forceToken) {
  const data = await withToken(async token => {
    const fields = await accFields(token);
    const raw = await fetchPaged('me/adaccounts', token, null, fields);
    const me = await graphGet('me?fields=name,id', token).catch(() => null);
    // Facebook BỎ HẲN trường khi giá trị rỗng (vd. TK không có MST) -> "có hỗ trợ trường" phải lấy từ kết quả dò
    const { fieldSupport = [], fieldErrors = {} } = await chrome.storage.local.get(['fieldSupport', 'fieldErrors']);
    SUPPORT = { tax: fieldSupport.includes('tax_id'), pm: fieldSupport.some(f => f.startsWith('all_payment_methods')), pmError: fieldErrors.all_payment_methods || null };
    const { pmCache = {}, pmGraphReq } = await chrome.storage.local.get(['pmCache', 'pmGraphReq']);
    SUPPORT.pmReq = true; // luôn có đường tải ngầm HTML; pmGraphReq chỉ là đường dự phòng
    const accounts = raw.map(a => {
      const n = normalize(a), c = pmCache[n.id];
      // Thẻ đọc từ trang Thanh toán là chính xác nhất -> ưu tiên (API thường chỉ có thẻ mặc định)
      if (c && Array.isArray(c.methods) && (c.methods.length || !n.paymentMethods.length)) { n.paymentMethods = c.methods; n.paymentSource = 'page'; n.paymentAt = c.at; }
      return n;
    });
    return { fetchedAt: Date.now(), user: me, accounts, support: SUPPORT };
  }, forceToken);
  await chrome.storage.local.set({ lastData: data });
  await updateAcctNames(data.accounts);
  return data;
}

function verifyLabel(v) {
  v = (v || '').toLowerCase();
  if (v === 'verified' || v === 'business_verified') return 'VERIFIED';
  if (v === 'rejected' || v === 'failed') return 'REJECTED';
  return 'NOT VERIFIED';
}

// Danh sách Business Manager với các cột: verified, ngày tạo, số admin, số TKQC.
// API công khai KHÔNG có trường "loại BM / giới hạn tạo TKQC / bị hạn chế". Token lấy từ
// Ads Manager là token nội bộ nên đôi khi đọc được trường ẩn: dò thử trên 1 BM, trường
// nào trả về thì dùng cho tất cả (kết quả dò được cache, "Tải lại dữ liệu" sẽ dò lại).
const BM_PROBE = [
  'ad_account_creation_limit', 'adaccount_creation_limit', 'ad_account_limit', 'ad_accounts_limit',
  'adaccount_limit', 'max_ad_accounts', 'max_num_ad_accounts', 'num_ad_accounts_limit', 'ad_account_quota',
  'ad_accounts_creation_limit', 'ad_account_creation_count_limit', 'ad_account_creation_request_limit', 'business_ad_account_limit', 'creation_limit',
  'is_disabled_for_integrity_reasons', 'is_restricted', 'restriction_status', 'business_status', 'status',
  'can_create_ad_account', 'sharing_eligibility_status', 'two_factor_type', 'primary_page{id,name}',
  'timezone_id', 'vertical', 'payment_account_id', 'is_hidden', 'link'
];
async function bmExtraFields(token, sampleId, reprobe) {
  const BM_PROBE_V = 2; // tăng khi thêm tên trường vào BM_PROBE
  const { bmFieldSupport, bmFieldSupportAt = 0, bmProbeV } = await chrome.storage.local.get(['bmFieldSupport', 'bmFieldSupportAt', 'bmProbeV']);
  // Dò lại chỉ khi chưa có / danh sách trường đổi, hoặc "Tải lại dữ liệu" mà kết quả dò đã cũ hơn 1 ngày
  if (bmFieldSupport && bmProbeV === BM_PROBE_V && (!reprobe || Date.now() - bmFieldSupportAt < 86400000)) return bmFieldSupport;
  const ok = [];
  // dò song song bằng batch (1 request thay vì 18)
  const res = await graphBatch(token, BM_PROBE.map(f => `${sampleId}?fields=${encodeURIComponent(f)}`), 1).catch(() => null);
  if (res) BM_PROBE.forEach((f, i) => { const key = f.split('{')[0]; if (res[i] && key in res[i]) ok.push(f); });
  else for (const f of BM_PROBE) { const key = f.split('{')[0]; try { const j = await graphGet(`${sampleId}?fields=${encodeURIComponent(f)}`, token); if (j && key in j) ok.push(f); } catch (_) {} }
  await chrome.storage.local.set({ bmFieldSupport: ok, bmFieldSupportAt: Date.now(), bmProbeV: BM_PROBE_V });
  return ok;
}
// ---- Giới hạn tạo TKQC của BM (BM3 / BM5 / BM10 / BM350) ----
// Số này chỉ hiện trên trang Cài đặt doanh nghiệp ("Giới hạn tạo tài khoản quảng cáo"), do
// GraphQL nội bộ trả về. hook.js đọc các phản hồi GraphQL trên trang đó và gửi về đây mọi
// khóa "*limit*"; khóa nào trông giống giới hạn tạo TKQC thì lưu vào bmLimits[business_id].
// Request trả về số đó được lưu lại (bmGraphReq) để hỏi thẳng cho các BM khác mà không cần
// mở trang. Toàn bộ khóa thô được ghi vào bmProbeLog để đối chiếu khi chưa đoán đúng tên khóa.
const LIMIT_KEY = /(ad_?account|adaccount).*limit|limit.*(ad_?account|adaccount)|creation_limit/i;
const PROBE_KEY_RE = /"([A-Za-z_]*(?:limit|restrict|integrity|is_disabled)[A-Za-z_]*)"\s*:\s*(-?\d+(?:\.\d+)?|"(?:[^"\\]|\\.){0,80}"|true|false|null)/g;
function extractKeys(text) {
  const keys = [], seen = {}; let m, n = 0;
  PROBE_KEY_RE.lastIndex = 0;
  while ((m = PROBE_KEY_RE.exec(String(text || ''))) && n++ < 400) {
    let v = m[2]; if (v[0] === '"') v = v.slice(1, -1);
    const sig = m[1] + '=' + v; if (seen[sig]) continue; seen[sig] = 1; keys.push([m[1], v]);
    if (keys.length >= 80) break;
  }
  return keys;
}
const SCAN = { stop: false, waiting: {} };
let PROBE_CHAIN = Promise.resolve();
function onBmProbe(p, tabId) {
  // tuần tự hoá: nhiều phản hồi GraphQL về cùng lúc -> tránh ghi đè storage lẫn nhau
  PROBE_CHAIN = PROBE_CHAIN.then(() => onBmProbeNow(p, tabId)).catch(() => {});
  return PROBE_CHAIN;
}
// Ứng viên request theo BM (trong bộ nhớ): mọi phản hồi có khóa "*limit*" trên trang Cài đặt,
// để khi giao diện cho biết số thật thì đối chiếu -> học đúng khóa + request.
const BM_CANDS = {};
// ---- Thận trọng với Facebook: phát hiện "thao tác quá nhanh" -> tạm dừng mọi quét ngầm 30 phút ----
const RATE_RE = /thao tác quá nhanh|too fast|tạm thời bị chặn|temporarily blocked|rate limit|try again later|thử lại sau|đang bị hạn chế/i;
class RateLimited extends Error {}
function checkRateLimited(text) {
  if (RATE_RE.test(String(text || '').slice(0, 60000))) throw new RateLimited('ratelimit');
}
async function pauseScans(min) {
  await chrome.storage.local.set({ scanPausedUntil: Date.now() + (min || 30) * 60000 });
}
async function scansPaused() {
  const { scanPausedUntil = 0 } = await chrome.storage.local.get('scanPausedUntil');
  return scanPausedUntil > Date.now() ? scanPausedUntil : 0;
}
// Tự quét ngầm tối đa 1 lần / 6 giờ (lần mở bảng tiếp theo không quét lại)
async function autoAllowed(key) {
  const st = await chrome.storage.local.get(key);
  if ((st[key] || 0) > Date.now() - 6 * 3600000) return false;
  await chrome.storage.local.set({ [key]: Date.now() });
  return true;
}
const BM_INLINE_KEY_DEFAULT = 'ad_account_creation_limit';
async function onBmProbeNow(p, tabId) {
  if (!p || !Array.isArray(p.keys)) return null;
  const bid = p.bid || p.vbid || null;
  const { bmLimits = {}, bmProbeLog = [], bmGraphReq, bmLimitKey, bmInlineKey } = await chrome.storage.local.get(['bmLimits', 'bmProbeLog', 'bmGraphReq', 'bmLimitKey', 'bmInlineKey']);
  const isLimitKey = k => LIMIT_KEY.test(k) || (bmLimitKey && k === bmLimitKey) || (p.friendly === 'html' && (k === bmInlineKey || k === BM_INLINE_KEY_DEFAULT));
  // Khóa trong mã nguồn trang (bizinfo.js gửi friendly='inline'): khóa nào = số đã đọc trên giao diện thì học
  if (p.friendly === 'inline') {
    const known = bid && bmLimits[bid] && bmLimits[bid].dom ? bmLimits[bid].limit : null;
    if (known != null) {
      const cands = p.keys.filter(([k, v]) => Number(v) === known).map(([k]) => k);
      const pick = cands.find(k => !/^limit$/i.test(k)) || cands[0] || null;
      if (pick && pick !== bmInlineKey) await chrome.storage.local.set({ bmInlineKey: pick });
    }
    return null;
  }
  let found = null, restricted = null;
  for (const [k, v] of p.keys) {
    const n = Number(v);
    if (found == null && isLimitKey(k) && Number.isInteger(n) && n >= 0 && n <= 100000) found = { key: k, limit: n };
    if (/^(is_)?restricted$|is_disabled_for_integrity/i.test(k) && (v === 'true' || v === 'false')) restricted = v === 'true';
  }
  const isDom = p.friendly === 'dom';
  bmProbeLog.push({ at: Date.now(), bid, friendly: p.friendly || null, docId: p.docId || null, page: p.page || null, keys: p.keys.slice(0, 40) });
  const upd = { bmProbeLog: bmProbeLog.slice(-60) };
  if (bid && p.req && p.req.body && !isDom) {
    (BM_CANDS[bid] = (BM_CANDS[bid] || []).slice(-9)).push({ keys: p.keys, req: p.req, friendly: p.friendly || null });
  }
  if (bid && (found || restricted != null)) {
    const cur = bmLimits[bid] || {};
    // Số đọc từ giao diện là chắc nhất -> ghi đè; GraphQL chỉ ghi khi chưa có bản giao diện
    if (found && (isDom || !cur.dom)) { cur.limit = found.limit; cur.key = found.key; cur.dom = isDom || !!cur.dom; }
    if (restricted != null) cur.restricted = restricted;
    cur.at = Date.now();
    bmLimits[bid] = cur; upd.bmLimits = bmLimits;
  }
  const learn = (req, key, friendly) => {
    try {
      const vars = new URLSearchParams(req.body).get('variables') || '';
      if (vars.includes(bid)) { upd.bmGraphReq = { url: req.url || null, body: req.body, bid, key, friendly: friendly || null, at: Date.now() }; if (key && !LIMIT_KEY.test(key)) upd.bmLimitKey = key; return true; }
    } catch (_) {}
    return false;
  };
  // Học request: (a) phản hồi có khóa giống giới hạn; (b) giao diện cho số N -> tìm ứng viên có khóa *limit* = N
  if (bid && found && !isDom && p.req && p.req.body) learn(p.req, found.key, p.friendly);
  else if (bid && isDom && found && (!bmGraphReq || bmGraphReq.bid === bid)) {
    const n = found.limit;
    // ưu tiên khóa có tên cụ thể; "limit" chung chung chỉ khi không còn gì khác
    outer: for (const generic of [false, true]) for (const c of (BM_CANDS[bid] || [])) {
      for (const [k, v] of c.keys) if (/limit/i.test(k) && Number(v) === n && !/^dispatch_limit$/i.test(k) && (/^limit$/i.test(k) === generic)) { if (learn(c.req, k, c.friendly)) break outer; }
    }
  }
  await chrome.storage.local.set(upd);
  if (bid && found && SCAN.waiting[bid]) SCAN.waiting[bid]();
  else if (tabId != null && found && SCAN.waiting['tab:' + tabId]) SCAN.waiting['tab:' + tabId]();
  return found;
}

// Chẩn đoán BM: những gì đã học/đọc được + nhật ký các khóa "*limit*" thấy trên trang Cài đặt.
async function diagBm(id) {
  const st = await chrome.storage.local.get(['bmFieldSupport', 'bmGraphReq', 'bmLimitKey', 'bmLimits', 'bmProbeLog']);
  const limits = st.bmLimits || {};
  return {
    id, fields: st.bmFieldSupport || [],
    learned: st.bmGraphReq ? { friendly: st.bmGraphReq.friendly, key: st.bmGraphReq.key || null, from: st.bmGraphReq.bid, at: st.bmGraphReq.at } : null,
    limitKey: st.bmLimitKey || null, inlineKey: (await chrome.storage.local.get('bmInlineKey')).bmInlineKey || BM_INLINE_KEY_DEFAULT + ' (mặc định)',
    cached: Object.keys(limits).length, cache: id ? limits[id] || null : null,
    log: (st.bmProbeLog || []).slice(-12)
  };
}
// Mở ngầm trang Cài đặt doanh nghiệp của 1 BM (tab nền), chờ hook.js bắt được giới hạn
// (hoặc hết giờ). keep=true: giữ tab lại (dùng làm "cầu" gửi request cho BM khác).
function openBmTab(id, keep) {
  const url = `https://business.facebook.com/latest/settings/business_info?business_id=${encodeURIComponent(id)}`;
  return new Promise(resolve => {
    chrome.tabs.create({ url, active: false }, tab => {
      const tid = tab && tab.id; let fin = false;
      const finish = () => {
        if (fin) return; fin = true;
        delete SCAN.waiting[id]; if (tid != null) delete SCAN.waiting['tab:' + tid];
        setTimeout(() => {
          if (!keep && tid != null) chrome.tabs.remove(tid, () => void chrome.runtime.lastError);
          resolve(tid);
        }, 1500);
      };
      SCAN.waiting[id] = finish; if (tid != null) SCAN.waiting['tab:' + tid] = finish;
      setTimeout(finish, 30000);
    });
  });
}
// Lấy giới hạn của 1 BM bằng cách tải HTML trang Cài đặt qua request ngầm (có cookie), không mở tab.
async function fetchBmHtml(id, key) {
  const url = `https://business.facebook.com/latest/settings/business_info?business_id=${encodeURIComponent(id)}`;
  const res = await fetch(url, { credentials: 'include', headers: { accept: 'text/html' } });
  const html = await res.text();
  checkRateLimited(html);
  if (/login\.php|"login_form"|checkpoint/i.test(html.slice(0, 20000)) && !html.includes(id)) throw new Error('login');
  const re = new RegExp('"' + key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '"\\s*:\\s*"?(\\d{1,6})"?', 'i');
  const m = html.match(re);
  if (!m) return false;
  await onBmProbe({ bid: id, keys: [[key, m[1]]], friendly: 'html', page: 'html' });
  return true;
}
// Hỏi giới hạn của 1 BM bằng cách gửi lại request đã học qua tab Facebook `tid`.
async function replayBm(tid, req, id) {
  const p = new URLSearchParams(req.body);
  const vars = p.get('variables') || '';
  p.set('variables', vars.split(req.bid).join(id));
  const res = await new Promise(r => chrome.tabs.sendMessage(tid, { type: 'bmFetch', url: req.url, body: p.toString() }, x => { void chrome.runtime.lastError; r(x || null); }));
  if (!res || !res.ok) throw new Error(res && res.error || 'no response');
  if (/"error"\s*:\s*\d|login_required|"errorSummary"/.test(res.text.slice(0, 400)) && !/limit/.test(res.text)) throw new Error('facebook error');
  // Phản hồi phải nói về đúng BM được hỏi (chứa ID mới), tránh gán nhầm số của BM mẫu cho BM khác
  if (id !== req.bid && !res.text.includes(id) && res.text.includes(req.bid)) throw new Error('wrong business');
  const keys = extractKeys(res.text);
  const found = await onBmProbe({ bid: id, keys, friendly: 'replay:' + (req.friendly || ''), page: 'replay' });
  return found;
}
// Quét giới hạn tạo TKQC: lần đầu mở ngầm 1 trang để học request; các BM còn lại hỏi thẳng
// qua request ngầm (nhanh, không mở trang). Nếu không học được thì mở từng trang như cũ.
async function scanBM(ids, opts) {
  opts = opts || {};
  if (SCAN.running) return;
  SCAN.running = true; SCAN.stop = false;
  const total = ids.length; let done = 0, hit = 0, mode = 'tab', bridge = null, bridgeFor = null, fails = 0, htmlFails = 0;
  const auto = !!opts.apiOnly;
  const report = (current, finished) => chrome.storage.local.set({ bmScan: { running: !finished, total, done, hit, mode, auto, current: current || null, at: Date.now() } });
  const getReq = async () => (await chrome.storage.local.get('bmGraphReq')).bmGraphReq || null;
  // Khóa trong mã nguồn trang Cài đặt đã xác định được: "ad_account_creation_limit" (có thể học lại nếu FB đổi)
  const getKey = async () => (await chrome.storage.local.get('bmInlineKey')).bmInlineKey || BM_INLINE_KEY_DEFAULT;
  const limitOf = async id => ((await chrome.storage.local.get('bmLimits')).bmLimits || {})[id];
  let req = await getReq(), key = await getKey();
  let paused = false;
  if (await scansPaused() || (auto && !(await autoAllowed('bmAutoAt')))) { SCAN.running = false; return; }
  const report2 = (current, finished) => chrome.storage.local.set({ bmScan: { running: !finished, total, done, hit, mode, auto, paused, pausedMin: 30, current: current || null, at: Date.now() } });
  await report2(null, false);
  try {
    const queue = ids.slice();
    const one = async id => {
      const before = await limitOf(id);
      let ok = false;
      // 1) HTML ngầm (nhanh, không tab) khi đã biết tên khóa trong mã nguồn trang
      if (key && htmlFails < 6) {
        mode = 'html';
        try { ok = await fetchBmHtml(id, key); htmlFails = ok ? 0 : htmlFails + 1; }
        catch (e) { if (e instanceof RateLimited) { paused = true; SCAN.stop = true; await pauseScans(30); return; } htmlFails++; }
      }
      // 2) Request GraphQL đã học, gửi qua tab Facebook
      if (!ok && req && fails < 3) {
        if (!bridge) {
          const tabs = await new Promise(r => chrome.tabs.query({ url: 'https://business.facebook.com/*' }, r));
          if (tabs && tabs.length) bridge = tabs[0].id; else { bridge = await openBmTab(id, true); bridgeFor = id; }
        }
        const c0 = await limitOf(id);
        if (bridgeFor === id && c0 && (!before || before.at !== c0.at)) ok = true;
        if (!ok) { mode = 'api'; try { ok = !!(await replayBm(bridge, req, id)); fails = ok ? 0 : fails + 1; } catch (_) { fails++; } }
      }
      // 3) Mở ngầm trang (chậm) — không dùng khi tự quét
      if (!ok && !auto) {
        mode = 'tab';
        await openBmTab(id, false);
        if (!req) req = await getReq();
        if (!key) key = await getKey();
      }
      const after = await limitOf(id);
      if (after && after.limit != null && (!before || before.at !== after.at)) hit++;
      done++;
      await report2(id, false);
    };
    // Thận trọng: 2 luồng, nghỉ 1–3 giây giữa các lượt (mở trang: 3–6 giây)
    const workers = Math.min(2, queue.length);
    await Promise.all(Array.from({ length: workers }, async (_, w) => {
      if (w) await sleep(w * rnd(1000, 2000));
      while (queue.length && !SCAN.stop) {
        const id = queue.shift();
        await report2(id, false);
        await one(id);
        if (queue.length && !SCAN.stop) await sleep(mode === 'tab' ? rnd(3000, 6000) : rnd(1000, 3000));
      }
    }));
  } finally {
    if (bridgeFor != null && bridge != null) chrome.tabs.remove(bridge, () => void chrome.runtime.lastError);
    SCAN.running = false;
    await report2(null, true);
  }
}
// ---- Danh sách thẻ đọc từ trang Thanh toán (pmCache[act_id]) ----
// API thường chỉ trả thẻ mặc định; trang Thanh toán hiện đủ thẻ chính + phụ. billing.js đọc
// mục "Phương thức thanh toán" trên trang đó và gửi về đây; loadAccounts ưu tiên dữ liệu này.
const PMSCAN = { stop: false, running: false, waiting: {} };
let PM_CHAIN = Promise.resolve();
// Lưu danh sách thẻ của 1 TK. dom=true: đọc từ giao diện (chắc nhất, ghi đè kết quả GraphQL).
async function savePm(id, methods, dom) {
  const { pmCache = {}, lastData } = await chrome.storage.local.get(['pmCache', 'lastData']);
  const cur = pmCache[id];
  if (cur && cur.dom && !dom) return false; // đã có bản đọc từ giao diện -> giữ
  pmCache[id] = { methods, at: Date.now(), dom: !!dom };
  const upd = { pmCache };
  if (lastData && lastData.accounts) {
    const a = lastData.accounts.find(x => x.id === id);
    if (a) { a.paymentMethods = methods; a.paymentSource = 'page'; a.paymentAt = pmCache[id].at; upd.lastData = lastData; }
  }
  await chrome.storage.local.set(upd);
  return true;
}
function wakePm(id, tabId) {
  if (PMSCAN.waiting[id]) PMSCAN.waiting[id]();
  else if (tabId != null && PMSCAN.waiting['tab:' + tabId]) PMSCAN.waiting['tab:' + tabId]();
}
function onPmProbe(msg, tabId) {
  PM_CHAIN = PM_CHAIN.then(async () => {
    if (!msg || !msg.accountId || !Array.isArray(msg.methods)) return;
    const id = 'act_' + String(msg.accountId).replace(/^act_/, '');
    await savePm(id, msg.methods, true);
    wakePm(id, tabId);
  }).catch(() => {});
}
// Bóc danh sách thẻ từ nội dung phản hồi GraphQL (không cần biết cấu trúc chính xác):
// mỗi "display_string":"Visa ···· 1234" là 1 thẻ; hạn/mặc định/xác minh lấy trong đoạn lân cận.
// Đoạn JSON của đúng object bao quanh vị trí idx (để hạn/mặc định không lẫn sang thẻ bên cạnh)
function objectAround(text, idx) {
  let depth = 0, start = -1;
  for (let i = idx - 1; i >= 0; i--) { // idx là dấu " mở của khóa -> bắt đầu lùi từ ngay trước nó
    const c = text[i];
    if (c === '"') { // nhảy qua chuỗi (lùi)
      let j = i - 1; while (j >= 0 && !(text[j] === '"' && text[j - 1] !== '\\')) j--; i = j; continue;
    }
    if (c === '}') depth++;
    else if (c === '{') { if (depth === 0) { start = i; break; } depth--; }
  }
  if (start < 0) return text.slice(Math.max(0, idx - 300), idx + 300);
  depth = 0;
  for (let i = start; i < text.length; i++) {
    const c = text[i];
    if (c === '"') { let j = i + 1; while (j < text.length && !(text[j] === '"' && text[j - 1] !== '\\')) j++; i = j; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (depth === 0) return text.slice(start, i + 1); }
  }
  return text.slice(start, start + 600);
}
function parsePmText(text, defStr) {
  const out = [], seen = new Set(); let m;
  const re = /"display_string"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = re.exec(text))) {
    let label; try { label = JSON.parse('"' + m[1] + '"'); } catch (_) { continue; }
    label = label.trim();
    if (!/\d{4}$/.test(label) || seen.has(label)) continue;
    seen.add(label);
    const obj = objectAround(text, m.index);
    const em = obj.match(/"exp_month"\s*:\s*"?(\d{1,2})"?/), ey = obj.match(/"exp_year"\s*:\s*"?(\d{2,4})"?/);
    const isDefault = /"(is_default|is_primary|isDefault|is_primary_payment_method)"\s*:\s*true/.test(obj);
    const unverified = /"is_verified"\s*:\s*false/.test(obj);
    out.push({ kind: 'card', label: label.replace(/\s*[*•·x]+\s*/i, ' ···· ').replace(/\s+/g, ' '),
      sub: [em && ey ? 'HH ' + em[1] + '/' + String(ey[1]).slice(-2) : '', unverified ? 'chưa xác minh' : ''].filter(Boolean).join(' · '), isDefault });
  }
  // Dạng 2: {"last_four_digits":"8010","card_association":"VISA","expiry_month":7,...}
  const re2 = /"(?:last_four_digits|last4|last_four|lastFour|last_4|card_last_four)"\s*:\s*"?(\d{4})"?/g;
  while ((m = re2.exec(text))) {
    const obj = objectAround(text, m.index);
    const br = obj.match(/"(?:card_association_name|card_association|credit_card_type|card_type|card_brand|association|brand)"\s*:\s*"([^"]+)"/);
    const brandRaw = br ? br[1] : '';
    const brand = brandRaw ? brandRaw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase()).replace(/^Jcb$/i, 'JCB').replace(/^Amex$|^American Express$/i, 'American Express') : 'Thẻ';
    const label = brand + ' ···· ' + m[1];
    const em = obj.match(/"(?:exp_month|expiry_month|expiration_month|expMonth)"\s*:\s*"?(\d{1,2})"?/), ey = obj.match(/"(?:exp_year|expiry_year|expiration_year|expYear)"\s*:\s*"?(\d{2,4})"?/);
    const ex2 = !em && obj.match(/"expires"\s*:\s*"(\d{1,2})\/(\d{2,4})"/);
    const isDefault = /"(is_default|is_primary|isDefault|is_primary_payment_method|is_primary_funding_source)"\s*:\s*true/.test(obj);
    const unverified = /"is_verified"\s*:\s*false/.test(obj);
    const expired = /"is_expired"\s*:\s*true/.test(obj);
    const sub = [em && ey ? 'HH ' + em[1] + '/' + String(ey[1]).slice(-2) : (ex2 ? 'HH ' + ex2[1] + '/' + String(ex2[2]).slice(-2) : ''), expired ? 'hết hạn' : '', unverified ? 'chưa xác minh' : ''].filter(Boolean).join(' · ');
    // Cùng 4 số đuôi = cùng thẻ (một phản hồi có thể nhắc 1 thẻ ở nhiều chỗ) -> gộp
    const dup = out.find(x => x.kind === 'card' && x.label.endsWith('···· ' + m[1]));
    if (dup) { if (dup.label.startsWith('Thẻ ') && brandRaw) dup.label = label; if (!dup.sub) dup.sub = sub; if (isDefault) dup.isDefault = true; continue; }
    const seenDs = [...seen].find(k => k.endsWith('···· ' + m[1]) || /\d{4}$/.test(k) && k.endsWith(m[1]));
    if (seenDs) continue; // đã có từ display_string
    seen.add(label);
    out.push({ kind: 'card', label, sub, isDefault });
  }
  const pre = /"email_address"\s*:\s*"([^"]+@[^"]+)"/g;
  while ((m = pre.exec(text))) {
    const key = 'pp:' + m[1]; if (seen.has(key)) continue; seen.add(key);
    out.push({ kind: 'paypal', label: 'PayPal ' + m[1], sub: '', isDefault: /"(is_default|is_primary)"\s*:\s*true/.test(objectAround(text, m.index)) });
  }
  // Thẻ chính: object "primary_funding_source":{...last_four_digits...} trong phản hồi, hoặc trùng thẻ mặc định API
  if (out.length && !out.some(x => x.isDefault)) {
    let last4 = null;
    const pf = text.match(/"primary_funding_source"\s*:\s*\{/);
    if (pf) { const obj = objectAround(text, pf.index + pf[0].length); const l4 = obj.match(/"(?:last_four_digits|last4|last_four)"\s*:\s*"?(\d{4})"?/); if (l4) last4 = l4[1]; }
    if (!last4 && defStr) { const l4 = String(defStr).match(/(\d{4})\s*$/); if (l4) last4 = l4[1]; }
    const d = last4 ? out.find(x => x.kind === 'card' && x.label.endsWith(last4)) : null;
    (d || out[0]).isDefault = true;
  }
  out.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));
  return out;
}
// Phản hồi GraphQL chứa thẻ (từ hook.js trên trang Thanh toán): bóc thẻ + học request để hỏi lại cho TK khác.
function onPmGraph(p, tabId) {
  PM_CHAIN = PM_CHAIN.then(async () => {
    if (!p || !p.text) return;
    const accId = p.accountId ? String(p.accountId).replace(/^act_/, '') : null;
    const id = accId ? 'act_' + accId : null;
    const { lastData, pmGraphReq } = await chrome.storage.local.get(['lastData', 'pmGraphReq']);
    const a = id && lastData && lastData.accounts ? lastData.accounts.find(x => x.id === id) : null;
    const methods = parsePmText(p.text, a ? a.payment : null);
    // Nhật ký chẩn đoán: tên request + các khóa liên quan tới thẻ thấy trong phản hồi
    try {
      const { pmGraphLog = [] } = await chrome.storage.local.get('pmGraphLog');
      const friendly = p.req && p.req.body ? (new URLSearchParams(p.req.body).get('fb_api_req_friendly_name') || null) : null;
      const keys = new Set(); let km; const kre = /"([A-Za-z_]*(?:card|last|display|credential|payment_method|funding|paypal|exp)[A-Za-z_]*)"\s*:/g;
      while ((km = kre.exec(p.text)) && keys.size < 40) keys.add(km[1]);
      pmGraphLog.push({ at: Date.now(), accountId: accId, friendly, len: p.text.length, cards: methods.length, keys: [...keys] });
      await chrome.storage.local.set({ pmGraphLog: pmGraphLog.slice(-30) });
    } catch (_) {}
    if (!methods.length || !id) return;
    await savePm(id, methods, false);
    // Học request: body phải chứa ID TK (để thay cho TK khác); giữ bản bóc được nhiều thẻ nhất
    if (p.req && p.req.body) {
      try {
        const vars = new URLSearchParams(p.req.body).get('variables') || '';
        if (vars.includes(accId) && (!pmGraphReq || (pmGraphReq.n || 0) <= methods.length || Date.now() - (pmGraphReq.at || 0) > 86400000)) {
          const friendly = new URLSearchParams(p.req.body).get('fb_api_req_friendly_name') || null;
          await chrome.storage.local.set({ pmGraphReq: { url: p.req.url || null, body: p.req.body, accId, n: methods.length, friendly, at: Date.now() } });
        }
      } catch (_) {}
    }
    wakePm(id, tabId);
  }).catch(() => {});
}
// Chẩn đoán thẻ cho 1 TK: hỏi thẳng API từng biến thể + tóm tắt những gì đã học/đọc được.
async function diagPm(id) {
  return withToken(async token => {
    const out = { id, api: [], funding: null, learned: null, cache: null, log: [] };
    try { const j = await graphGet(`${id}?fields=funding_source,funding_source_details,is_prepay_account`, token); out.funding = j; } catch (e) { out.funding = { error: e.message }; }
    for (const f of ALL_PM_VARIANTS) {
      try { const j = await graphGet(`${id}?fields=${encodeURIComponent(f)}`, token); out.api.push({ field: f.split('{')[0] + (f.includes('{') ? '{…' + f.length + ' ký tự}' : ''), ok: true, data: j.all_payment_methods === undefined ? '(không có trường trong phản hồi)' : JSON.stringify(j.all_payment_methods).slice(0, 1500) }); }
      catch (e) { out.api.push({ field: f.split('{')[0] + (f.includes('{') ? '{…' + f.length + ' ký tự}' : ''), ok: false, error: e.message }); }
    }
    const st = await chrome.storage.local.get(['pmGraphReq', 'pmCache', 'pmGraphLog']);
    if (st.pmGraphReq) out.learned = { friendly: st.pmGraphReq.friendly, from: st.pmGraphReq.accId, cards: st.pmGraphReq.n, at: st.pmGraphReq.at };
    out.cache = st.pmCache && st.pmCache[id] ? st.pmCache[id] : null;
    out.log = (st.pmGraphLog || []).slice(-12);
    return out;
  });
}
function openBillingTab(id, keep) {
  const accId = String(id).replace(/^act_/, '');
  const url = `https://business.facebook.com/latest/billing_hub/accounts/details/?asset_id=${accId}&placement=campaign_manager`;
  return new Promise(resolve => {
    chrome.tabs.create({ url, active: false }, tab => {
      const tid = tab && tab.id; let fin = false;
      const finish = () => {
        if (fin) return; fin = true;
        delete PMSCAN.waiting[id]; if (tid != null) delete PMSCAN.waiting['tab:' + tid];
        // chờ thêm vài giây để billing.js (đọc giao diện) kịp gửi bản chính xác hơn
        setTimeout(() => { if (!keep && tid != null) chrome.tabs.remove(tid, () => void chrome.runtime.lastError); resolve(tid); }, keep ? 6000 : 4000);
      };
      PMSCAN.waiting[id] = finish; if (tid != null) PMSCAN.waiting['tab:' + tid] = finish;
      setTimeout(finish, 45000); // tab nền bị Chrome giảm tốc nên cho rộng thời gian
    });
  });
}
// Hỏi thẻ của 1 TK bằng request đã học, gửi qua tab Facebook `tid` (cùng origin + cookie).
async function replayPm(tid, req, id) {
  const accId = String(id).replace(/^act_/, '');
  const p = new URLSearchParams(req.body);
  p.set('variables', (p.get('variables') || '').split(req.accId).join(accId));
  const res = await new Promise(r => chrome.tabs.sendMessage(tid, { type: 'bmFetch', url: req.url, body: p.toString() }, x => { void chrome.runtime.lastError; r(x || null); }));
  if (!res || !res.ok) throw new Error(res && res.error || 'no response');
  const t = res.text || '';
  if (/login_required|"errorSummary"/.test(t.slice(0, 500))) throw new Error('facebook error');
  if (accId !== req.accId && t.includes(req.accId) && !t.includes(accId)) throw new Error('wrong account');
  const { lastData } = await chrome.storage.local.get('lastData');
  const a = lastData && lastData.accounts ? lastData.accounts.find(x => x.id === id) : null;
  const methods = parsePmText(t, a ? a.payment : null);
  if (!methods.length) { if (/"errors"/.test(t.slice(0, 300))) throw new Error('facebook error'); return false; }
  await savePm(id, methods, false);
  return true;
}
// Lấy thẻ của 1 TK bằng cách tải HTML trang Thanh toán qua request ngầm (có cookie), không mở tab:
// Facebook nhúng sẵn dữ liệu trang (billing_payment_methods…) trong mã nguồn.
async function fetchPmHtml(id) {
  const accId = String(id).replace(/^act_/, '');
  const url = `https://business.facebook.com/latest/billing_hub/accounts/details/?asset_id=${accId}&placement=campaign_manager`;
  const res = await fetch(url, { credentials: 'include', headers: { accept: 'text/html' } });
  const html = await res.text();
  checkRateLimited(html);
  if (/login\.php|"login_form"|checkpoint/i.test(html.slice(0, 20000)) && !html.includes(accId)) throw new Error('login');
  if (!html.includes(accId)) throw new Error('wrong page');
  if (!/billing_payment_methods|last_four_digits|"display_string"/.test(html)) return false;
  const { lastData } = await chrome.storage.local.get('lastData');
  const a = lastData && lastData.accounts ? lastData.accounts.find(x => x.id === id) : null;
  const methods = parsePmText(html, a ? a.payment : null);
  if (!methods.length) return false;
  await savePm(id, methods, false);
  return true;
}
// Quét thẻ, theo thứ tự nhanh -> chậm cho từng TK:
//   1) tải ngầm HTML trang Thanh toán (không tab, 6 TK cùng lúc)
//   2) gửi lại request GraphQL đã học qua 1 tab Facebook
//   3) mở ngầm trang Thanh toán (chỉ khi quét thủ công)
async function scanPM(ids, opts) {
  opts = opts || {};
  if (PMSCAN.running) return;
  PMSCAN.running = true; PMSCAN.stop = false;
  const total = ids.length; let done = 0, hit = 0, mode = 'html', bridge = null, bridgeFor = null, fails = 0, htmlFails = 0;
  const auto = !!opts.apiOnly;
  const report = (current, finished) => chrome.storage.local.set({ pmScan: { running: !finished, total, done, hit, mode, auto, current: current || null, at: Date.now() } });
  const getReq = async () => (await chrome.storage.local.get('pmGraphReq')).pmGraphReq || null;
  const cacheOf = async id => ((await chrome.storage.local.get('pmCache')).pmCache || {})[id];
  let req = await getReq();
  let paused = false;
  if (await scansPaused() || (auto && !(await autoAllowed('pmAutoAt')))) { PMSCAN.running = false; return; }
  const report2 = (current, finished) => chrome.storage.local.set({ pmScan: { running: !finished, total, done, hit, mode, auto, paused, pausedMin: 30, current: current || null, at: Date.now() } });
  await report2(null, false);
  try {
    const queue = ids.slice();
    const one = async id => {
      const before = await cacheOf(id);
      let ok = false;
      if (htmlFails < 6) {
        mode = 'html';
        try { ok = await fetchPmHtml(id); htmlFails = ok ? 0 : htmlFails + 1; }
        catch (e) { if (e instanceof RateLimited) { paused = true; PMSCAN.stop = true; await pauseScans(30); return; } htmlFails++; }
      }
      if (!ok && req && fails < 3) {
        if (!bridge) {
          const tabs = await new Promise(r => chrome.tabs.query({ url: 'https://business.facebook.com/*' }, r));
          if (tabs && tabs.length) bridge = tabs[0].id; else { bridge = await openBillingTab(id, true); bridgeFor = id; }
        }
        const c0 = await cacheOf(id);
        if (bridgeFor === id && c0 && (!before || before.at !== c0.at)) ok = true;
        if (!ok) { mode = 'api'; try { ok = await replayPm(bridge, req, id); fails = ok ? 0 : fails + 1; } catch (_) { fails++; } }
      }
      if (!ok && !auto) {
        mode = 'tab';
        await openBillingTab(id, false);
        if (!req) req = await getReq();
      }
      const after = await cacheOf(id);
      if (after && (!before || before.at !== after.at)) hit++;
      done++;
      await report2(id, false);
    };
    // Thận trọng: 2 luồng, nghỉ 1–3 giây giữa các lượt (mở trang: 3–6 giây); tự quét tối đa 60 TK/lần
    if (auto && queue.length > 60) queue.length = 60;
    const workers = Math.min(2, queue.length);
    await Promise.all(Array.from({ length: workers }, async (_, w) => {
      if (w) await sleep(w * rnd(1000, 2000));
      while (queue.length && !PMSCAN.stop) {
        if (auto && htmlFails >= 6 && (!req || fails >= 3)) break; // hết đường nhanh -> tự quét dừng, không mở trang
        const id = queue.shift();
        await report2(id, false);
        await one(id);
        if (queue.length && !PMSCAN.stop) await sleep(mode === 'tab' ? rnd(3000, 6000) : rnd(1000, 3000));
      }
    }));
  } finally {
    if (bridgeFor != null && bridge != null) chrome.tabs.remove(bridge, () => void chrome.runtime.lastError);
    PMSCAN.running = false;
    await report2(null, true);
  }
}
const ROLE_VI = { ADMIN: 'Quản trị viên', EMPLOYEE: 'Nhân viên', FINANCE_EDITOR: 'Tài chính (sửa)', FINANCE_ANALYST: 'Tài chính (xem)', DEVELOPER: 'Nhà phát triển', PARTNER_CENTER_ADMIN: 'Admin đối tác' };
async function loadBM(reprobe) {
  return withToken(async token => {
    const base = 'id,name,verification_status,created_time';
    const summary = ',owned_ad_accounts.summary(true).limit(1),business_users.summary(true).limit(1)';
    async function fetchAll(fields) {
      const out = []; let after = null;
      for (let page = 0; page < 15; page++) {
        const j = await graphGet(`me/businesses?fields=${encodeURIComponent(fields)}&limit=100${after ? '&after=' + after : ''}`, token);
        out.push(...(j.data || []));
        after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : null;
        if (!after) break;
      }
      return out;
    }
    // 1) danh sách gọn để có 1 ID mẫu -> dò trường ẩn
    let raw = await fetchAll(base);
    let extra = [];
    if (raw.length) { try { extra = await bmExtraFields(token, raw[0].id, !!reprobe); } catch (_) {} }
    // 2) tải đầy đủ: base + tổng hợp + trường ẩn dò được; lùi dần nếu thiếu quyền
    const attempts = [base + summary + (extra.length ? ',' + extra.join(',') : ''), base + summary, base + (extra.length ? ',' + extra.join(',') : '')];
    for (const f of attempts) { if (f === base) break; try { raw = await fetchAll(f); break; } catch (_) {} }
    // 3) quyền thật của tôi trong từng BM
    const roles = {};
    try {
      let after = null;
      for (let page = 0; page < 10; page++) {
        const j = await graphGet(`me/business_users?fields=business{id},role&limit=100${after ? '&after=' + after : ''}`, token);
        (j.data || []).forEach(u => { if (u.business && u.business.id) roles[u.business.id] = u.role; });
        after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : null;
        if (!after) break;
      }
    } catch (_) {}

    const num = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
    const { bmLimits = {} } = await chrome.storage.local.get('bmLimits');
    const businesses = raw.map(b => {
      const scanned = bmLimits[b.id] || null;
      const apiLimit = ['ad_account_creation_limit', 'adaccount_creation_limit', 'ad_account_limit', 'ad_accounts_limit', 'adaccount_limit', 'max_ad_accounts', 'max_num_ad_accounts', 'num_ad_accounts_limit', 'ad_account_quota', 'ad_accounts_creation_limit', 'ad_account_creation_count_limit', 'ad_account_creation_request_limit', 'business_ad_account_limit', 'creation_limit']
        .map(k => num(typeof b[k] === 'object' && b[k] ? (b[k].limit ?? b[k].max ?? b[k].value) : b[k])).find(v => v != null) ?? null;
      const limit = (scanned && num(scanned.limit)) ?? apiLimit;
      // "Hạn chế" CHỈ khi Facebook nói rõ BM bị hạn chế/vô hiệu. can_create_ad_account=false
      // không phải hạn chế: thường chỉ là đã dùng hết hạn mức tạo TKQC.
      let status = null;
      if (b.is_disabled_for_integrity_reasons === true || b.is_restricted === true
        || (b.restriction_status && !/^(none|unrestricted|ok|active)$/i.test(String(b.restriction_status)))) status = 'Restricted';
      else if ('is_disabled_for_integrity_reasons' in b || 'is_restricted' in b || 'restriction_status' in b || 'business_status' in b || 'status' in b) status = 'Live';
      const rawStatus = b.restriction_status || b.business_status || b.status || null;
      const canCreate = typeof b.can_create_ad_account === 'boolean' ? b.can_create_ad_account : null;
      // Giá trị thô của mọi trường ẩn dò được — hiển thị để đối chiếu vì FB không công bố ý nghĩa.
      const rawExtra = {};
      extra.forEach(f => { const k = f.split('{')[0]; if (k in b && k !== 'primary_page') rawExtra[k] = typeof b[k] === 'object' ? JSON.stringify(b[k]) : String(b[k]); });
      const statusWhy = status === 'Restricted'
        ? (b.is_disabled_for_integrity_reasons === true ? 'is_disabled_for_integrity_reasons=true' : b.is_restricted === true ? 'is_restricted=true' : 'restriction_status=' + b.restriction_status)
        : null;
      const role = roles[b.id] || null;
      return {
        id: b.id,
        name: b.name,
        verified: verifyLabel(b.verification_status),
        created: b.created_time || null,
        slAdmin: b.business_users && b.business_users.summary ? b.business_users.summary.total_count : null,
        slAdaccount: b.owned_ad_accounts && b.owned_ad_accounts.summary ? b.owned_ad_accounts.summary.total_count : null,
        role: role ? (ROLE_VI[role] || role) : 'Quản trị viên',
        limit, bmType: limit ? 'BM' + limit : null, limitSource: scanned && scanned.limit != null ? 'scan' : (limit ? 'api' : null),
        limitAt: scanned && scanned.limit != null ? scanned.at : null,
        status, rawStatus, canCreate, rawExtra, statusWhy,
        primaryPage: b.primary_page && b.primary_page.name ? b.primary_page.name : null,
        twoFactor: b.two_factor_type || null,
        link: b.link || null
      };
    });
    return { fetchedAt: Date.now(), businesses, extraFields: extra, hasReq: true };
  });
}

async function loadPages() {
  return withToken(async token => {
    // trường mở rộng (post, BM sở hữu) có thể cần quyền — thử rich rồi lùi về base
    const rich = 'id,name,category,fan_count,followers_count,link,verification_status,is_published,tasks,published_posts.summary(true).limit(1),business{id}';
    const base = 'id,name,category,fan_count,followers_count,link,verification_status,tasks';
    async function fetchAll(fields) {
      const out = []; let after = null;
      for (let page = 0; page < 15; page++) {
        const j = await graphGet(`me/accounts?fields=${fields}&limit=100${after ? '&after=' + after : ''}`, token);
        out.push(...(j.data || []));
        after = j.paging && j.paging.next && j.paging.cursors ? j.paging.cursors.after : null;
        if (!after) break;
      }
      return out;
    }
    let raw;
    try { raw = await fetchAll(rich); } catch (_) { raw = await fetchAll(base); }
    const pages = raw.map((p, i) => ({
      stt: i + 1,
      id: p.id,
      name: p.name,
      category: p.category || '',
      fans: p.fan_count ?? p.followers_count ?? null,
      link: p.link || `https://facebook.com/${p.id}`,
      verified: verifyLabel(p.verification_status),
      posts: p.published_posts && p.published_posts.summary ? p.published_posts.summary.total_count : null,
      businessId: p.business && p.business.id ? p.business.id : null,
      canAdvertise: p.is_published === undefined ? null : !!p.is_published,
      role: (p.tasks || []).includes('MANAGE') ? 'Quản trị viên' : 'Thành viên'
    }));
    return { fetchedAt: Date.now(), pages };
  });
}

// ==== Chi tiêu theo ngày (Insights: trả theo đơn vị tiền tệ tài khoản) ====
// Facebook tính "ngày" theo MÚI GIỜ CỦA TỪNG TKQC (nhiều TK để giờ Mỹ). Với preset
// (hôm nay/hôm qua/7 ngày/…) ta tính lại since/until theo múi giờ của chính TK đó —
// đúng như Ads Manager hiển thị. Khoảng ngày tùy chọn thì gửi nguyên (FB tự quy về giờ TK).
function ymdInTz(date, tz) {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date); }
  catch (_) { return null; }
}
function addDays(ymd, n) {
  const [y, m, d] = ymd.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
function rangeForTz(preset, tz, now) {
  const today = ymdInTz(now, tz);
  if (!today) return null;
  const [y, m] = today.split('-').map(Number);
  const first = (yy, mm) => `${yy}-${String(mm).padStart(2, '0')}-01`;
  switch (preset) {
    case 'today': return { since: today, until: today };
    case 'yesterday': { const d = addDays(today, -1); return { since: d, until: d }; }
    case '7d': return { since: addDays(today, -6), until: today };
    case '30d': return { since: addDays(today, -29), until: today };
    case 'thismonth': return { since: first(y, m), until: today };
    case 'lastmonth': { const pm = m === 1 ? 12 : m - 1, py = m === 1 ? y - 1 : y; return { since: first(py, pm), until: addDays(first(y, m), -1) }; }
    default: return null;
  }
}
async function loadSpend(since, until, preset) {
  return withToken(async token => {
    const { lastData } = await chrome.storage.local.get('lastData');
    const accs = (lastData && lastData.accounts) || [];
    const now = new Date();
    const spend = {}, ranges = {};
    // Gộp 50 TK / 1 request (batch) thay vì hỏi từng TK -> 331 TK chỉ ~7 request, chạy song song
    const urls = accs.map(a => {
      let q;
      if (preset === 'all') {
        // Trọn đời: Facebook chỉ cho tối đa 37 tháng gần nhất (date_preset=maximum)
        ranges[a.id] = { since: 'maximum', until: 'maximum' };
        q = 'date_preset=maximum';
      } else {
        const r = (preset && a.timezone && rangeForTz(preset, a.timezone, now)) || { since, until };
        ranges[a.id] = r;
        q = 'time_range=' + encodeURIComponent(JSON.stringify(r));
      }
      return `${a.id}/insights?fields=spend&level=account&${q}`;
    });
    let results;
    // Chi tiêu đi qua Graph API (token) nên chạy 4 lô x 50 TK song song: 331 TK = 7 lô -> 2 lượt.
    // Nếu Facebook báo giới hạn tần suất (mã 4/17/32/613) thì hạ xuống 1 lô và hỏi lại.
    try { results = await graphBatch(token, urls, 4); }
    catch (e) {
      results = new Array(urls.length).fill(null);
      if ([4, 17, 32, 613, 80000, 80004].includes(e.code)) {
        await sleep(3000);
        try { results = await graphBatch(token, urls, 1); } catch (_) {}
      } else {
        // batch bị từ chối -> hỏi từng TK (song song 8)
        for (let i = 0; i < urls.length; i += 8) await Promise.all(urls.slice(i, i + 8).map(async (u, k) => { try { results[i + k] = await graphGet(u, token); } catch (_) { results[i + k] = null; } }));
      }
    }
    accs.forEach((a, i) => {
      const j = results[i];
      spend[a.id] = j ? (j.data && j.data[0] && j.data[0].spend !== undefined ? Number(j.data[0].spend) : 0) : null;
    });
    return { spend, ranges };
  });
}

// ==== Chuẩn hóa ====
const ZERO_DECIMAL = new Set(['VND', 'JPY', 'KRW', 'TWD', 'CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'PYG']);
function money(v, currency) {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v); if (Number.isNaN(n)) return null;
  return ZERO_DECIMAL.has(currency) ? n : n / 100;
}

const STATUS = {
  1: { label: 'Hoạt động', kind: 'active' },
  2: { label: 'Vô hiệu hóa', kind: 'disabled' },
  3: { label: 'Cần thanh toán', kind: 'unpaid' },        // unsettled: nợ chưa trả
  7: { label: 'Chờ xét duyệt rủi ro', kind: 'warn' },
  8: { label: 'Cần thanh toán (chờ)', kind: 'unpaid' },  // pending settlement
  9: { label: 'Cần thanh toán (gia hạn)', kind: 'unpaid' }, // in grace period
  100: { label: 'Chờ đóng', kind: 'disabled' },
  101: { label: 'Đã đóng', kind: 'disabled' }
};

const DISABLE_REASON = {
  0: '', 1: 'Vi phạm chính sách quảng cáo', 2: 'Đang xem xét IP', 3: 'Rủi ro thanh toán',
  4: 'Tài khoản xám bị đóng', 5: 'Đang xem xét AFC', 6: 'Toàn vẹn doanh nghiệp',
  7: 'Đóng vĩnh viễn', 8: 'TK đại lý không dùng', 9: 'Tài khoản không hoạt động'
};

// Loại phương thức thanh toán (funding_source_details.type) khi Facebook không trả tên thẻ.
const FUND_TYPE = {
  1: 'Thẻ tín dụng / ghi nợ', 2: 'Số dư Facebook', 3: 'Tín dụng trả trước', 4: 'Hạn mức tín dụng (Invoice)',
  5: 'Đơn hàng', 6: 'Hóa đơn hàng tháng', 7: 'Token', 8: 'Thanh toán ngoài', 12: 'PayPal', 13: 'PayPal',
  15: 'Nạp tiền ngoài', 17: 'Ghi nợ trực tiếp', 19: 'Ví điện tử / khác', 20: 'Số dư trả trước'
};
// Gom mọi phương thức thanh toán thành danh sách {label, sub, isDefault, kind}
function paymentMethods(a) {
  const pm = a.all_payment_methods, out = [];
  if (!pm) return out;
  const f = a.funding_source_details || {};
  const defId = f.id ? String(f.id) : null, defStr = f.display_string || '';
  const rows = (x) => (x && x.data) || [];
  rows(pm.pm_credit_card).forEach(c => {
    const label = c.display_string || 'Thẻ';
    const exp = c.exp_month && c.exp_year ? `${c.exp_month}/${String(c.exp_year).slice(-2)}` : '';
    out.push({ kind: 'card', label, sub: [exp ? 'HH ' + exp : '', c.is_verified === false ? 'chưa xác minh' : ''].filter(Boolean).join(' · '),
      isDefault: (defId && String(c.credential_id) === defId) || (!!defStr && defStr === label) });
  });
  rows(pm.payment_method_paypal).forEach(p => out.push({ kind: 'paypal', label: 'PayPal ' + (p.email_address || ''), sub: '', isDefault: defId && String(p.credential_id) === defId }));
  rows(pm.payment_method_direct_debits).forEach(d => out.push({ kind: 'debit', label: d.display_string || 'Ghi nợ trực tiếp', sub: d.status || '', isDefault: defId && String(d.credential_id) === defId }));
  rows(pm.payment_method_tokens).forEach(t => out.push({ kind: 'token', label: (t.type || 'Ví') + (t.current_balance ? ' · ' + t.current_balance : ''), sub: '', isDefault: defId && String(t.credential_id) === defId }));
  rows(pm.payment_method_stored_balances).forEach(b => out.push({ kind: 'balance', label: 'Số dư trả trước' + (b.balance ? ' · ' + b.balance : ''), sub: '', isDefault: defId && String(b.credential_id) === defId }));
  if (out.length && !out.some(x => x.isDefault) && defStr) { const m = out.find(x => x.label === defStr); if (m) m.isDefault = true; }
  // thẻ mặc định lên đầu
  out.sort((x, y) => (y.isDefault ? 1 : 0) - (x.isDefault ? 1 : 0));
  return out.map(x => ({ ...x, isDefault: !!x.isDefault }));
}
function paymentLabel(a) {
  const f = a.funding_source_details;
  if (f && f.display_string) return f.display_string;
  if (f && FUND_TYPE[f.type]) return FUND_TYPE[f.type];
  if (a.is_prepay_account) return 'Trả trước – chưa có thẻ';
  return '';
}

let SUPPORT = { tax: false, pm: false, pmError: null };
function normalize(a) {
  const cur = a.currency || 'VND';
  const threshold = a.adspaymentcycle && a.adspaymentcycle.data && a.adspaymentcycle.data[0]
    ? money(a.adspaymentcycle.data[0].threshold_amount, cur) : null;
  const balance = money(a.balance, cur);
  const spendCap = money(a.spend_cap, cur);
  const status = STATUS[a.account_status] || { label: 'Không rõ (' + a.account_status + ')', kind: 'warn' };
  const tasks = a.tasks || [];
  const funding = a.funding_source_details;
  const biz = a.business;
  const rootId = biz && biz.id ? biz.id : (a.owner || '');
  const rootType = biz && biz.id ? 'BM' : (a.owner ? 'VIA' : '');
  return {
    id: a.id,
    accountId: a.account_id,
    name: a.name,
    business: a.__bm || (biz && biz.name) || null,
    businessId: biz && biz.id ? biz.id : null,
    rootId,
    rootType,
    statusCode: a.account_status,
    statusLabel: status.label,
    statusKind: status.kind,
    disableReason: DISABLE_REASON[a.disable_reason] || '',
    balance,
    threshold,
    thresholdLeft: threshold !== null && balance !== null ? Math.max(threshold - balance, 0) : null,
    spendCap: spendCap && spendCap > 0 ? spendCap : null,
    // Giới hạn chi tiêu HÀNG NGÀY do Meta đặt cho TK (adtrust_dsl), tính theo đơn vị
    // tiền tệ của TK. Không phải TK nào cũng "no limit": mỗi TK có mức riêng.
    dailyLimit: a.adtrust_dsl !== undefined && a.adtrust_dsl !== null && Number(a.adtrust_dsl) > 0 ? Number(a.adtrust_dsl) : null,
    amountSpent: money(a.amount_spent, cur),
    minDaily: money(a.min_daily_budget, cur),
    payment: paymentLabel(a),
    paymentKnown: !!(funding && (funding.display_string || FUND_TYPE[funding.type])),
    paymentMethods: paymentMethods(a),
    accountType: a.is_prepay_account === undefined ? '' : (a.is_prepay_account ? 'Trả trước' : 'Trả sau'),
    hiddenAdmins: a.users && a.users.summary ? a.users.summary.total_count : null,
    nextBill: null,
    timezone: a.timezone_name || '',
    // Mã số thuế khai trong "Thông tin doanh nghiệp" (trang Thanh toán). taxKnown=false: FB không trả trường.
    taxId: a.tax_id ? String(a.tax_id).trim() : '',
    taxKnown: SUPPORT.tax || 'tax_id' in a,
    taxStatus: a.tax_id_status === undefined || a.tax_id_status === null ? null : Number(a.tax_id_status),
    taxType: a.tax_id_type || '',
    bizName: a.business_name || '',
    currency: cur,
    role: tasks.includes('MANAGE') ? 'Quản trị viên' : (tasks.length ? 'Nhà quảng cáo' : '—'),
    createdTime: a.created_time || null
  };
}

// ==== Cảnh báo tự động ====
async function setupAlarm() {
  const { alertsEnabled } = await chrome.storage.local.get('alertsEnabled');
  await chrome.alarms.clear('adsCheck');
  if (alertsEnabled) chrome.alarms.create('adsCheck', { periodInMinutes: 30 });
}

chrome.alarms.onAlarm.addListener(a => { if (a.name === 'adsCheck') runAlertCheck(); });

async function runAlertCheck() {
  const { alertsEnabled, alertSnapshot } = await chrome.storage.local.get(['alertsEnabled', 'alertSnapshot']);
  if (!alertsEnabled) return;
  let data;
  try { data = await loadAccounts(false); } catch (_) { return; }
  const prev = alertSnapshot || {};
  const snap = {};
  const alerts = [];
  for (const a of data.accounts) {
    snap[a.id] = a.statusCode;
    // vừa chuyển sang vô hiệu hóa
    if (a.statusKind === 'disabled' && prev[a.id] !== undefined && prev[a.id] !== a.statusCode && STATUS[prev[a.id]] && STATUS[prev[a.id]].kind !== 'disabled') {
      alerts.push(`⛔ ${a.name} vừa bị ${a.statusLabel}${a.disableReason ? ' — ' + a.disableReason : ''}`);
    }
    // ngưỡng còn lại thấp (sắp bị charge)
    if (a.statusKind === 'active' && a.thresholdLeft !== null && a.threshold && a.thresholdLeft <= a.threshold * 0.15) {
      alerts.push(`⚠️ ${a.name} sắp chạm ngưỡng (còn ${new Intl.NumberFormat('vi-VN').format(a.thresholdLeft)} ${a.currency})`);
    }
  }
  await chrome.storage.local.set({ alertSnapshot: snap });
  if (alerts.length) {
    chrome.notifications.create('adsmgr-' + Date.now(), {
      type: 'list',
      iconUrl: 'icons/icon128.png',
      title: `Cảnh báo TKQC (${alerts.length})`,
      message: alerts.slice(0, 5).join('\n'),
      items: alerts.slice(0, 8).map(a => ({ title: '', message: a })),
      priority: 2
    });
  }
}
