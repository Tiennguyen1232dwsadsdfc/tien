#!/usr/bin/env node
/**
 * Kiểm tra tự động website TMĐT trên môi trường thật:
 *  - HTTP 200 cho đủ 09 trang chính sách bắt buộc (bao gồm /quyen-va-nghia-vu-cua-cac-ben)
 *  - Thông tin pháp nhân tại chân trang (Điều 4 NĐ 248/2026)
 *  - Sự tồn tại của ô checkbox đồng ý điều khoản tại trang đặt mua/thanh toán (Điều 12 Luật TMĐT 2025)
 *
 * Usage:
 *   node skills/vn-tmdt-compliance/tools/audit-live-site.cjs --base https://example.vn --checkout /dat-mua/1
 */
const args = Object.fromEntries(
  process.argv.slice(2).reduce(
    (acc, v, i, a) => (v.startsWith("--") ? [...acc, [v.slice(2), a[i + 1] && !a[i + 1].startsWith("--") ? a[i + 1] : true]] : acc),
    []
  )
);
const { chromium } = require(require.resolve("playwright", { paths: [process.cwd()] }));

const base = String(args.base || "").replace(/\/$/, "");
if (!base) { console.error("Cần truyền --base https://tenmien.vn"); process.exit(1); }

const ROUTES = [
  "/chinh-sach-bao-mat",
  "/co-che-giai-quyet-khieu-nai",
  "/chinh-sach-gia",
  "/chinh-sach-thanh-toan",
  "/dieu-kien-cung-cap-dich-vu",
  "/chinh-sach-hoan-tien-cham-dut-dich-vu",
  "/ho-tro-truc-tuyen",
  "/dieu-khoan",
  "/quyen-va-nghia-vu-cua-cac-ben",
];

(async () => {
  let errors = 0;
  for (const r of ROUTES) {
    const res = await fetch(base + r, { redirect: "follow" }).catch(() => null);
    const ok = res && res.status === 200;
    if (!ok) errors++;
    console.log(`${ok ? "OK" : "FAIL"} [${res ? res.status : "ERR"}] ${r}`);
  }

  let browser;
  for (const ch of args.channel ? [args.channel] : [undefined, "msedge", "chrome"]) {
    try { browser = await chromium.launch(ch ? { channel: ch } : {}); break; } catch {}
  }
  if (!browser) throw new Error("Không khởi chạy được trình duyệt Playwright.");
  const page = await browser.newPage({ viewport: { width: 1366, height: 900 } });

  await page.goto(base + "/", { waitUntil: "networkidle", timeout: 45000 });
  const footerCheck = await page.evaluate(() => {
    const f = document.querySelector("footer");
    const txt = f ? f.innerText : "";
    const links = f ? [...f.querySelectorAll("a")].map((a) => a.getAttribute("href") || "") : [];
    return {
      hasFooter: !!f,
      hasMst: /\b\d{10}(-\d{3})?\b/.test(txt),
      hasIssueInfo: /ngày cấp|đăng ký lần đầu|cấp ngày/i.test(txt),
      hasRightsLink: links.some((h) => h.includes("quyen-va-nghia-vu")),
      policyLinkCount: links.filter((h) => /chinh-sach|khieu-nai|dieu-kien|ho-tro|dieu-khoan|quyen-va-nghia-vu/.test(h)).length,
    };
  });
  console.log("FOOTER:", JSON.stringify(footerCheck));
  if (!footerCheck.hasFooter || !footerCheck.hasMst || !footerCheck.hasIssueInfo || !footerCheck.hasRightsLink) errors++;

  if (args.checkout) {
    await page.goto(base + args.checkout, { waitUntil: "networkidle", timeout: 45000 });
    const cbCount = await page.locator("input[type='checkbox']").count();
    console.log(`CHECKOUT (${args.checkout}): checkboxes=${cbCount}`);
    if (cbCount === 0) errors++;
  }

  await browser.close();
  process.exit(errors > 0 ? 1 : 0);
})();
