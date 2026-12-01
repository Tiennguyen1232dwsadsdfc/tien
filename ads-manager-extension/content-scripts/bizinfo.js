// Chạy trên trang Cài đặt doanh nghiệp (business.facebook.com/latest/settings/...).
// Đọc thẳng số "Giới hạn tạo tài khoản quảng cáo" từ giao diện (theo NHÃN, không dựa vào
// class vì Facebook đổi class liên tục) rồi báo về service worker. Đây là phương án dự phòng
// khi không bóc được số từ GraphQL (hook.js).
(function () {
  if (!/settings/.test(location.pathname)) return;
  var LABEL = /giới hạn tạo tài khoản quảng cáo|ad account creation limit|ad accounts? limit/i;
  var bid = null;
  try { bid = new URLSearchParams(location.search).get('business_id'); } catch (e) {}
  if (!bid) return;
  var sent = false, tries = 0;

  function numberNear(el) {
    // Lên tối đa 4 cấp cha: bỏ phần nhãn, phần còn lại có số nguyên thì lấy số đó
    var node = el;
    for (var i = 0; i < 4 && node; i++, node = node.parentElement) {
      var t = (node.textContent || '').replace(LABEL, ' ');
      var m = t.match(/(?:^|[^\d.,])(\d{1,6})(?![\d.,])/);
      if (m && t.replace(/\s+/g, '').length < 120) return Number(m[1]);
    }
    return null;
  }
  function report(n) {
    sent = true;
    try { chrome.runtime.sendMessage({ type: 'bmProbe', probe: { bid: bid, friendly: 'dom', page: location.pathname, keys: [['dom_ad_account_creation_limit', String(n)]] } }); } catch (e) {}
    // Tìm trong mã nguồn trang (script nhúng) các khóa "*limit*" có đúng giá trị n -> service worker
    // học tên khóa để lần sau chỉ cần tải HTML trang bằng request ngầm, không mở tab.
    try {
      var keys = [], seen = {}, re = /"([A-Za-z_]*limit[A-Za-z_]*)"\s*:\s*"?(\d{1,6})"?/gi, m, scripts = document.scripts;
      for (var i = 0; i < scripts.length && keys.length < 40; i++) {
        var t = scripts[i].textContent || ''; if (!/limit/i.test(t)) continue;
        re.lastIndex = 0;
        while ((m = re.exec(t)) && keys.length < 40) { var sig = m[1] + '=' + m[2]; if (seen[sig]) continue; seen[sig] = 1; keys.push([m[1], m[2]]); }
      }
      if (keys.length) chrome.runtime.sendMessage({ type: 'bmProbe', probe: { bid: bid, friendly: 'inline', page: location.pathname, keys: keys } });
    } catch (e) {}
  }
  function find() {
    tries++;
    // 1) Khối Facebook đặt tên rõ: data-surface="...bizkit_settings_business_info_ad_account"
    var box = document.querySelector('[data-surface*="business_info_ad_account"]');
    if (box) {
      var heading = box.querySelector('[role="heading"]');
      var rest = (box.textContent || '').replace(heading ? heading.textContent : LABEL, ' ');
      var mm = rest.match(/(?:^|[^\d.,])(\d{1,6})(?![\d.,])/);
      if (mm) { report(Number(mm[1])); return; }
    }
    // 2) XPath của ô số trên trang business_info (ghi nhận 11/2026) — dễ đổi khi FB sửa giao diện
    try {
      var XP = '/html/body/div[1]/div/div[1]/div/div[2]/div/div/div[1]/span/div/div/div[2]/div[1]/div/div/div[2]/div/span/div/div/div/div/div/div/div[2]/div[2]/div/span/div/span/div/div/div/div[1]/div[2]/span/div[8]/span/div/div/div[2]';
      var xe = document.evaluate(XP, document, null, XPathResult.FIRST_ORDERED_NODE_TYPE, null).singleNodeValue;
      var xt = xe ? (xe.textContent || '').trim() : '';
      var xp = xe && xe.parentElement ? (xe.parentElement.textContent || '') : '';
      if (/^\d{1,6}$/.test(xt) && LABEL.test(xp)) { report(Number(xt)); return; }
    } catch (e) {}
    // 3) Dự phòng: tìm theo nhãn
    var all = document.querySelectorAll('span,div,dt,label,h1,h2,h3,h4,p');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.children.length > 1) continue;
      var txt = (el.textContent || '').trim();
      if (txt.length > 80 || !LABEL.test(txt)) continue;
      var n = numberNear(el);
      if (n != null) { report(n); return; }
    }
    if (!sent && tries < 25) setTimeout(find, 1000); // trang React dựng dần, thử lại tới ~25s
  }
  setTimeout(find, 800);
})();
