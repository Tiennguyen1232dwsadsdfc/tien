# Cách lấy danh sách thẻ thanh toán của tài khoản quảng cáo Facebook

Tài liệu kỹ thuật cho dự án "app chi phí": mô tả cách tiện ích G7 Ads Check lấy **đủ** thẻ chính + thẻ phụ + PayPal của từng tài khoản quảng cáo (TKQC), để đội app làm lại tính năng thống kê thẻ. Mọi kết luận dưới đây đã được kiểm chứng trên dữ liệu thật (tháng 12/2026) bằng khung "Chẩn đoán thẻ" của tiện ích.

---

## 1. Kết luận quan trọng trước khi làm

| Nguồn | Trả về gì | Dùng được không |
|---|---|---|
| Graph API `act_<id>?fields=funding_source_details` | **Chỉ 1 thẻ mặc định** (`display_string: "VISA *8010"`, `type`) | Chỉ để biết thẻ mặc định |
| Graph API `act_<id>?fields=all_payment_methods{...}` | Request được chấp nhận (HTTP 200) nhưng **trường không bao giờ xuất hiện trong phản hồi** | **Không** |
| Trang Thanh toán (Billing hub) của TKQC | Mã nguồn HTML **nhúng sẵn** toàn bộ phương thức thanh toán | **Có – đây là cách chính** |
| GraphQL nội bộ trang Thanh toán (`doc_id` thay đổi theo thời gian) | Cùng dữ liệu như trên | Dự phòng (phải "học" request từ trình duyệt) |
| Giao diện trang Thanh toán (DOM) | Mục "Phương thức thanh toán" hiển thị cho người dùng | Dự phòng cuối (phải mở tab) |

Facebook **không có API công khai** liệt kê thẻ. Các tool trên thị trường (SMIT Ads Check…) đều lấy từ trang Thanh toán theo cách tương tự.

---

## 2. Cách chính: tải mã nguồn trang Thanh toán bằng request ngầm

### 2.1 URL

```
https://business.facebook.com/latest/billing_hub/accounts/details/?asset_id=<ACCOUNT_ID>&placement=campaign_manager
```

- `ACCOUNT_ID` là ID tài khoản quảng cáo **không có** tiền tố `act_` (ví dụ `1438655897620964`).
- Tham số `business_id` không bắt buộc. `payment_account_id` cũng không bắt buộc (trên giao diện nó bằng `asset_id`).

### 2.2 Điều kiện request

- Phương thức `GET`, kèm **cookie đăng nhập Facebook** của người dùng (`c_user`, `xs`, `datr`…). Trong extension Chrome: `fetch(url, { credentials: 'include' })` với `host_permissions` cho `https://*.facebook.com/*`. Trong app desktop/server: phải có cookie phiên hợp lệ của tài khoản Facebook đang quản lý TKQC đó.
- Header `Accept: text/html`. Không cần token, không cần `fb_dtsg`.
- Người dùng phải có quyền xem tài chính của TKQC (admin TKQC hoặc vai trò tài chính trong BM sở hữu). Nếu không, trang không chứa dữ liệu thẻ.
- Nếu phản hồi là trang đăng nhập/checkpoint (chứa `login.php`, `"login_form"`, `checkpoint` và không chứa `ACCOUNT_ID`) → phiên hết hạn, dừng và báo người dùng đăng nhập lại.

### 2.3 Dữ liệu trong HTML

Facebook nhúng dữ liệu khởi tạo trang trong các thẻ `<script>` (JSON thuần, không mã hoá). Các khóa cần quan tâm:

```json
{
  "billing_payment_methods": [
    {
      "credential": {
        "credential_id": "27633792206305719",
        "card_association": "VISA",
        "card_association_name": "Visa",
        "last_four_digits": "8010",
        "expiry_month": 7,
        "expiry_year": 2030,
        "is_expired": false,
        "can_retry_verify_card": false
      }
    },
    {
      "credential": {
        "credential_id": "27633792206305720",
        "card_association": "VISA",
        "last_four_digits": "1877",
        "expiry_month": 3,
        "expiry_year": 2031,
        "is_expired": false
      }
    }
  ],
  "primary_funding_source": {
    "credential": {
      "credential_id": "27633792206305719",
      "card_association_name": "Visa",
      "last_four_digits": "8010",
      "expires": "7/2030",
      "payment_method_label": "Visa ···· 8010"
    }
  }
}
```

Ý nghĩa:

| Khóa | Ý nghĩa |
|---|---|
| `billing_payment_methods[].credential` | Mỗi phần tử là một phương thức thanh toán (thẻ chính + thẻ phụ) |
| `card_association` / `card_association_name` | Loại thẻ: `VISA`, `MASTERCARD`, `JCB`, `AMEX`… |
| `last_four_digits` | 4 số cuối. **Đây là khóa nhận dạng thẻ** (Facebook không trả số đầy đủ) |
| `expiry_month`, `expiry_year` (hoặc `expires: "7/2030"`) | Hạn thẻ |
| `is_expired` | Thẻ đã hết hạn |
| `credential_id` | ID nội bộ của thẻ, giống nhau khi cùng 1 thẻ gắn vào nhiều TKQC |
| `primary_funding_source.credential.last_four_digits` | **Thẻ chính (mặc định)** của TKQC |
| `email_address` | Xuất hiện khi phương thức là PayPal |
| `display_string` (`"Visa ···· 8010"` / `"VISA *8010"`) | Dạng cũ, vẫn gặp ở một số phản hồi; tương đương loại + 4 số cuối |

Lưu ý: **không nên parse toàn bộ HTML thành cây JSON** (nhiều đoạn JS, kích thước lớn, cấu trúc đổi thường xuyên). Cách bền là **quét theo khóa bằng regex** rồi chỉ phân tích đúng object JSON bao quanh khóa đó (xem mục 3).

---

## 3. Thuật toán bóc thẻ (đã chạy ổn định)

Đầu vào: chuỗi `text` (HTML trang hoặc body GraphQL), `defaultDisplayString` tuỳ chọn (từ API `funding_source_details.display_string`, dùng khi không có `primary_funding_source`).

Đầu ra: mảng `[{ kind, label, sub, isDefault }]` — thẻ chính đứng đầu.

Các bước:

1. **Thẻ dạng `display_string`**: với mỗi `"display_string":"…<4 số>"` → lấy object bao quanh, đọc `exp_month`/`exp_year`, cờ `is_default|is_primary`, `is_verified:false`.
2. **Thẻ dạng `last_four_digits`** (dạng hiện tại): với mỗi `"last_four_digits":"NNNN"` → lấy object bao quanh, đọc loại thẻ (`card_association_name` ưu tiên, rồi `card_association`, `card_type`…), hạn (`expiry_month/expiry_year` hoặc `expires`), `is_expired`, cờ mặc định (`is_primary_funding_source`…).
3. **Gộp trùng theo 4 số cuối**: một thẻ có thể được nhắc ở nhiều chỗ trong cùng trang (danh sách + khối thẻ chính). Cùng 4 số cuối = cùng thẻ; giữ nhãn có loại thẻ, giữ hạn nếu thiếu, gộp cờ mặc định.
4. **PayPal**: mỗi `"email_address":"x@y"` → một phương thức `kind: 'paypal'`.
5. **Xác định thẻ chính** nếu chưa có cờ nào: lấy `last_four_digits` trong object `"primary_funding_source":{…}`; không có thì so với 4 số cuối của `defaultDisplayString`; vẫn không có thì lấy thẻ đầu tiên.
6. Sắp xếp: thẻ chính lên đầu.

Điểm mấu chốt kỹ thuật: hàm **`objectAround(text, idx)`** lùi về dấu `{` mở của object chứa vị trí `idx` và tiến tới dấu `}` đóng tương ứng (có bỏ qua nội dung trong chuỗi), để hạn/cờ mặc định **không lẫn sang thẻ bên cạnh**. Dùng cửa sổ ±N ký tự thay cho cách này sẽ sai (đã gặp: thẻ phụ bị gán nhầm hạn/cờ của thẻ chính).

### 3.1 Mã tham chiếu (JavaScript, không phụ thuộc thư viện)

```js
// Trả về đoạn JSON của đúng object bao quanh vị trí idx (idx = dấu " mở của khóa)
function objectAround(text, idx) {
  let depth = 0, start = -1;
  for (let i = idx - 1; i >= 0; i--) {
    const c = text[i];
    if (c === '"') { let j = i - 1; while (j >= 0 && !(text[j] === '"' && text[j - 1] !== '\\')) j--; i = j; continue; }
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

function parsePaymentMethods(text, defaultDisplayString) {
  const out = [], seen = new Set(); let m;

  // 1) dạng display_string
  const re = /"display_string"\s*:\s*"((?:[^"\\]|\\.)*)"/g;
  while ((m = re.exec(text))) {
    let label; try { label = JSON.parse('"' + m[1] + '"'); } catch (_) { continue; }
    label = label.trim();
    if (!/\d{4}$/.test(label) || seen.has(label)) continue;
    seen.add(label);
    const obj = objectAround(text, m.index);
    const em = obj.match(/"exp_month"\s*:\s*"?(\d{1,2})"?/), ey = obj.match(/"exp_year"\s*:\s*"?(\d{2,4})"?/);
    out.push({ kind: 'card', label: label.replace(/\s*[*•·x]+\s*/i, ' ···· ').replace(/\s+/g, ' '),
      sub: em && ey ? 'HH ' + em[1] + '/' + String(ey[1]).slice(-2) : '',
      isDefault: /"(is_default|is_primary|isDefault|is_primary_payment_method)"\s*:\s*true/.test(obj) });
  }

  // 2) dạng last_four_digits (dạng hiện tại của trang Thanh toán)
  const re2 = /"(?:last_four_digits|last4|last_four|lastFour|last_4|card_last_four)"\s*:\s*"?(\d{4})"?/g;
  while ((m = re2.exec(text))) {
    const obj = objectAround(text, m.index);
    const br = obj.match(/"(?:card_association_name|card_association|credit_card_type|card_type|card_brand|association|brand)"\s*:\s*"([^"]+)"/);
    const brandRaw = br ? br[1] : '';
    const brand = brandRaw ? brandRaw.replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, c => c.toUpperCase())
      .replace(/^Jcb$/i, 'JCB').replace(/^Amex$|^American Express$/i, 'American Express') : 'Thẻ';
    const label = brand + ' ···· ' + m[1];
    const em = obj.match(/"(?:exp_month|expiry_month|expiration_month|expMonth)"\s*:\s*"?(\d{1,2})"?/);
    const ey = obj.match(/"(?:exp_year|expiry_year|expiration_year|expYear)"\s*:\s*"?(\d{2,4})"?/);
    const ex2 = !em && obj.match(/"expires"\s*:\s*"(\d{1,2})\/(\d{2,4})"/);
    const isDefault = /"(is_default|is_primary|isDefault|is_primary_payment_method|is_primary_funding_source)"\s*:\s*true/.test(obj);
    const expired = /"is_expired"\s*:\s*true/.test(obj);
    const sub = [em && ey ? 'HH ' + em[1] + '/' + String(ey[1]).slice(-2) : (ex2 ? 'HH ' + ex2[1] + '/' + String(ex2[2]).slice(-2) : ''),
      expired ? 'hết hạn' : ''].filter(Boolean).join(' · ');
    const dup = out.find(x => x.kind === 'card' && x.label.endsWith('···· ' + m[1]));   // 3) gộp trùng
    if (dup) { if (dup.label.startsWith('Thẻ ') && brandRaw) dup.label = label; if (!dup.sub) dup.sub = sub; if (isDefault) dup.isDefault = true; continue; }
    if ([...seen].some(k => k.endsWith(m[1]))) continue;
    seen.add(label);
    out.push({ kind: 'card', label, sub, isDefault });
  }

  // 4) PayPal
  const pre = /"email_address"\s*:\s*"([^"]+@[^"]+)"/g;
  while ((m = pre.exec(text))) {
    const key = 'pp:' + m[1]; if (seen.has(key)) continue; seen.add(key);
    out.push({ kind: 'paypal', label: 'PayPal ' + m[1], sub: '', isDefault: /"(is_default|is_primary)"\s*:\s*true/.test(objectAround(text, m.index)) });
  }

  // 5) thẻ chính
  if (out.length && !out.some(x => x.isDefault)) {
    let last4 = null;
    const pf = text.match(/"primary_funding_source"\s*:\s*\{/);
    if (pf) { const l4 = objectAround(text, pf.index + pf[0].length).match(/"(?:last_four_digits|last4|last_four)"\s*:\s*"?(\d{4})"?/); if (l4) last4 = l4[1]; }
    if (!last4 && defaultDisplayString) { const l4 = String(defaultDisplayString).match(/(\d{4})\s*$/); if (l4) last4 = l4[1]; }
    const d = last4 ? out.find(x => x.kind === 'card' && x.label.endsWith(last4)) : null;
    (d || out[0]).isDefault = true;
  }
  out.sort((a, b) => (b.isDefault ? 1 : 0) - (a.isDefault ? 1 : 0));   // 6)
  return out;
}

async function fetchCardsOfAccount(accountId) {   // accountId không có "act_"
  const url = `https://business.facebook.com/latest/billing_hub/accounts/details/?asset_id=${accountId}&placement=campaign_manager`;
  const html = await (await fetch(url, { credentials: 'include', headers: { accept: 'text/html' } })).text();
  if (/login\.php|"login_form"|checkpoint/i.test(html.slice(0, 20000)) && !html.includes(accountId)) throw new Error('Chưa đăng nhập Facebook');
  if (!/billing_payment_methods|last_four_digits|"display_string"/.test(html)) return [];   // trang không có dữ liệu thẻ
  return parsePaymentMethods(html, null);
}
```

Kết quả mẫu cho TKQC `1438655897620964`:

```json
[
  { "kind": "card", "label": "Visa ···· 8010", "sub": "HH 7/30", "isDefault": true },
  { "kind": "card", "label": "Visa ···· 1877", "sub": "HH 3/31", "isDefault": false }
]
```

---

## 4. Tốc độ, giới hạn và bộ nhớ đệm

- Mỗi TKQC = 1 request HTML (~0,5–2 MB). Chạy **6 request song song**, nghỉ 100–300 ms giữa các lượt. 331 TKQC mất khoảng 2–4 phút. Không thấy Facebook chặn ở mức này; tránh mở quá nhiều luồng hoặc lặp liên tục.
- Lưu kết quả theo `act_<id>` kèm thời điểm đọc (`at`). Chỉ hỏi lại tài khoản chưa có dữ liệu, hoặc khi người dùng chủ động "quét lại". Thẻ ít thay đổi, cache 1–7 ngày là hợp lý.
- Nếu 6 request liên tiếp không có dữ liệu thẻ → ngừng đường HTML (phiên hết hạn hoặc Facebook đổi cấu trúc), chuyển sang đường dự phòng (mục 5) và báo người dùng.
- Không ghi log/lưu cookie, `fb_dtsg`, token vào bất cứ đâu ngoài phiên trình duyệt của người dùng.

---

## 5. Các đường dự phòng (khi Facebook đổi cấu trúc trang)

1. **Học request GraphQL**: khi người dùng mở trang Thanh toán, bắt (hook `fetch`/`XMLHttpRequest`) phản hồi GraphQL có chứa `billing_payment_methods`/`last_four_digits`, lưu lại `url` + `body` của request (body chứa `fb_dtsg`, `doc_id`, `variables` có `paymentAccountID` = ID TKQC). Với TKQC khác chỉ cần thay ID trong `variables` và gửi lại **từ trong một tab facebook.com** (cùng origin, có cookie), rồi bóc bằng cùng thuật toán mục 3. `doc_id` đổi theo thời gian nên phải học lại khi thất bại.
2. **Đọc giao diện (DOM)**: mở trang Thanh toán, lấy toàn bộ text node theo thứ tự, tìm tiêu đề `Phương thức thanh toán` / `Payment methods` (chú ý menu trái cũng có chữ này — lấy khối nào có thẻ theo sau), rồi đọc lần lượt: dòng `Visa ···· 8010` → thẻ mới; `Mặc định`/`Default` → thẻ chính; `Hết hạn vào 7/30`/`Expires 7/30` → hạn; `PayPal` + email. Dừng khi gặp tiêu đề kế tiếp (`Giới hạn chi tiêu cho tài khoản`, `Thông tin doanh nghiệp`…). Không dựa vào class CSS (đổi liên tục), chỉ dựa vào nhãn chữ. Nên `normalize('NFC')` chuỗi trước khi so sánh tiếng Việt.

---

## 6. Thống kê thẻ trên app

Khoá gộp thẻ: **loại thẻ + 4 số cuối** (ví dụ `Visa ···· 8010`). Có thể dùng thêm `credential_id` nếu lấy được để phân biệt hai thẻ Visa trùng 4 số cuối (hiếm). Với mỗi thẻ tính:

| Chỉ số | Cách tính |
|---|---|
| Số TKQC đang gắn | đếm TKQC có thẻ này trong danh sách |
| Số TKQC dùng làm thẻ chính | đếm `isDefault = true` |
| Số TKQC dùng làm thẻ phụ | phần còn lại |
| Hạn / hết hạn | lấy từ `sub` (`HH 7/30`, `hết hạn`) |
| Danh sách TKQC | tên + ID, đánh dấu chính/phụ |

Nên cho phép lọc "chỉ thẻ gắn ≥ 2 TKQC", tìm theo 4 số cuối, và xuất CSV với cột: Thẻ, Loại, Hạn, Số TK, Chính, Phụ, TK (chính), TK (phụ).

---

## 7. Vị trí mã trong tiện ích G7 Ads Check (để đối chiếu)

| File | Nội dung |
|---|---|
| `background.js` → `fetchPmHtml`, `parsePmText`, `objectAround`, `savePm`, `scanPM` | Đường chính (HTML), bóc thẻ, cache, chạy song song |
| `background.js` → `onPmGraph`, `replayPm` | Dự phòng 1: học và gửi lại GraphQL |
| `content-scripts/hook.js` (world MAIN) + `content-scripts/relay.js` | Bắt phản hồi GraphQL trên trang Thanh toán, gửi request thay mặt service worker |
| `content-scripts/billing.js` | Dự phòng 2: đọc giao diện trang Thanh toán |
| `dashboard.js` → `buildCardStats`, `renderCardStats`, `exportCardStats` | Thống kê thẻ, lọc, xuất CSV |
