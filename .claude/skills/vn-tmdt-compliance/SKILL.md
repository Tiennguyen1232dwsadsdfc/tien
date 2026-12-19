---
name: vn-tmdt-compliance
description: >-
  Chuẩn hóa pháp lý và kỹ thuật cho website thương mại điện tử Việt Nam theo
  Luật Thương mại điện tử 2025, Nghị định 248/2026/NĐ-CP và thể thức hành chính
  Nghị định 30/2020/NĐ-CP để nộp hồ sơ Thông báo (Mẫu số 01, Tích xanh) hoặc
  Đăng ký (Mẫu số 02 & Đề án Mẫu số 05, Tích đỏ) trên online.gov.vn. Dùng khi
  kiểm tra website TMĐT, bổ sung 09 trang chính sách, chuẩn hóa chân trang Điều 4,
  thêm checkbox rà soát đơn hàng Điều 12, hoặc xuất bộ PDF hồ sơ chuẩn NĐ 30/2020.
---

# VN TMĐT Compliance Skill (v1.0.0)

Quy trình chuẩn 06 giai đoạn giúp đưa một website thương mại điện tử Việt Nam đạt điều kiện thẩm định của **Sở Công Thương** (Thông báo Tích xanh) hoặc **Cục TMĐT&KTS** (Đăng ký Tích đỏ).

## Thành phần đi kèm
- **Hướng dẫn chuyên môn (`guides/`):**
  - [phan-loai-thu-tuc-nd248.md](./guides/phan-loai-thu-tuc-nd248.md) - Phân loại Miễn trừ / Thông báo (Mẫu 01) / Đăng ký (Mẫu 02 & Đề án 05) và lưu ý chuyển đổi mô hình.
  - [the-thuc-van-ban-nd30.md](./guides/the-thuc-van-ban-nd30.md) - Quy tắc thể thức PDF chuẩn Nghị định 30/2020/NĐ-CP và nguyên tắc ký số.
  - [checklist-tham-dinh-so-cong-thuong.md](./guides/checklist-tham-dinh-so-cong-thuong.md) - Danh mục kiểm tra thực tế cho hồ sơ Thông báo (Tích xanh).
  - [ho-so-san-trung-gian-mau02-05.md](./guides/ho-so-san-trung-gian-mau02-05.md) - Hướng dẫn hồ sơ Đăng ký Sàn trung gian (Tích đỏ).
- **Biểu mẫu & Thành phần giao diện (`templates/`):**
  - `tmdt-profile.sample.json`, `00-quyet-dinh-ban-hanh.html`, `00-to-khai-mau-so-01.html`, `01`..`09-*.html`, `tom-tat-7-muc-ke-khai.txt`, `TmdtLegalComponents.tsx`.
- **Công cụ (`tools/`):**
  - `build-dossier-pdfs.cjs` - Xuất trọn bộ PDF chuẩn NĐ 30/2020 + HTML đăng web + gộp PDF 1-file/dòng.
  - `audit-live-site.cjs` - Kiểm tra HTTP 200 cho 9 trang chính sách, chân trang Điều 4 và checkbox đặt hàng Điều 12.

## Quy trình thực hiện 06 bước

### Giai đoạn 1 - Phân loại mô hình TMĐT
Xác định website thuộc nhóm nào theo [phan-loai-thu-tuc-nd248.md](./guides/phan-loai-thu-tuc-nd248.md):
- Chỉ giới thiệu, không đặt hàng online → Miễn trừ.
- Tự bán hàng hóa/dịch vụ của chính mình, có đặt hàng online → **Thông báo (Mẫu số 01)** gửi Sở Công Thương.
- Cho bên thứ ba mở gian hàng / bán hàng → **Đăng ký (Mẫu số 02 + Đề án Mẫu số 05)** gửi Cục TMĐT&KTS.

### Giai đoạn 2 - Thu thập hồ sơ pháp nhân → `tmdt-profile.json`
Đọc trực tiếp Giấy chứng nhận ĐKDN/ĐKHKD (không tự suy đoán):
- Tên tổ chức (tiếng Việt & tiếng Anh nếu có), MST/MSDN, **ngày đăng ký lần đầu**, lần thay đổi gần nhất (nếu có), **nơi cấp**, địa chỉ trụ sở chính xác từng chữ, người đại diện + chức danh + CCCD, SĐT/Email trên ĐKKD, đơn vị lưu trữ (`ispName`).
- Xác nhận với chủ sở hữu: số & ngày ban hành Quyết định (`issueNo`, `issueDate`), hotline/email hỗ trợ, giờ làm việc, tài khoản ngân hàng nhận thanh toán, **giá niêm yết đã gồm hay chưa gồm VAT**, chính sách hoàn tiền/SLA.

### Giai đoạn 3 - Công bố đủ 09 văn bản quy định trên website (HTTP 200)
1. `/chinh-sach-bao-mat` (Điều 5 NĐ 248 - bắt buộc có quy trình **04 bước** hạn chế xử lý, xóa, hủy dữ liệu cá nhân).
2. `/co-che-giai-quyet-khieu-nai` (Điều 7 NĐ 248 - bắt buộc có bảng **SLA thời hạn phản hồi ban đầu & giải quyết** theo từng loại sự cố).
3. `/chinh-sach-gia` (Điều 8 NĐ 248 - nêu rõ đã/chưa gồm VAT 10% và hiển thị tách bạch ở checkout).
4. `/chinh-sach-thanh-toan` (Điều 10 NĐ 248).
5. `/dieu-kien-cung-cap-dich-vu` (Điều 9 & 15 NĐ 248 - nêu rõ thời hạn sử dụng, thông số kỹ thuật, gia hạn và giới hạn kỹ thuật nếu bán dịch vụ số/hạ tầng).
6. `/chinh-sach-hoan-tien-cham-dut-dich-vu` (Điều 13, 14, 16 NĐ 248 - phương thức bàn giao/vận chuyển, chấm dứt dịch vụ, đổi gói và bồi hoàn SLA).
7. `/ho-tro-truc-tuyen` (kênh tiếp nhận & giờ làm việc).
8. `/dieu-khoan` (Điều khoản sử dụng & trình tự rà soát đơn hàng 04 bước theo Điều 12 Luật TMĐT 2025).
9. `/quyen-va-nghia-vu-cua-cac-ben` (**bắt buộc công khai riêng** theo Điều 6 NĐ 248 & Khoản 1 Điều 11 Luật TMĐT 2025).

### Giai đoạn 4 - Chuẩn hóa Chân trang (Điều 4) & Checkbox Đặt hàng (Điều 12)
- Chân trang mọi màn hình phải hiển thị đủ: Tên tổ chức, MST, ngày cấp + nơi cấp, địa chỉ, người đại diện, hotline, email và **đủ 09 đường dẫn chính sách** (xem `templates/TmdtLegalComponents.tsx`). Không gắn logo "Đã thông báo/đăng ký BCT" khi chưa có kết quả duyệt.
- Trang đặt mua/thanh toán **bắt buộc** có `<input type="checkbox">` mặc định **chưa tích**, khóa nút Đặt hàng/Thanh toán cho đến khi người mua tích chọn đồng ý (kèm link mở tab mới). Không dùng dòng chữ ngầm định *"Bấm Đặt hàng là đồng ý..."*.

### Giai đoạn 5 - Xuất & gộp PDF chuẩn Nghị định 30/2020/NĐ-CP
- Chạy `tools/build-dossier-pdfs.cjs` để tạo `00-To-khai-Mau-so-01-ND248-2026.pdf`, `00-Quyet-dinh-...pdf`, các Quy định `01..09`, và bản gộp cho các dòng 1-file trên cổng (Dòng 5 gộp `05+08+09`; Dòng 8 gộp `Tờ khai + Quyết định + 08 + 09`).
- Tạo `tom-tat-7-muc-ke-khai.txt` khớp 100% số/ngày Quyết định và URL thực tế trên web.
- Chạy `tools/audit-live-site.cjs` để xác nhận toàn bộ link HTTP 200, chân trang đạt chuẩn và checkout có checkbox. (Không vượt chặn WAF/CAPTCHA nếu gặp).

### Giai đoạn 6 - Ký số & Nộp hồ sơ trên `online.gov.vn`
- Hồ sơ **Thông báo (Tích xanh):** có thể lưu nháp (`Lưu`) trước để kiểm tra, sau đó ký số USB Token (hoặc ký đóng dấu scan) rồi bấm `Gửi duyệt hồ sơ`.
- Hồ sơ **Đăng ký (Tích đỏ):** hệ thống bắt buộc file PDF **đã ký số** ngay lúc tải lên (lỗi `[100103]`). Sau khi ký số, tuyệt đối không chỉnh sửa hay ghép lại file PDF.
