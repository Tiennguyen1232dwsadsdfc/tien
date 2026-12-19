# Hướng dẫn chuẩn hóa landing page Cao phục khớp (www.caophuckhopctys99.com)

Mở `00-xem-truoc-tat-ca.html` để xem toàn bộ nội dung. Phần **tô vàng `[CẦN ĐIỀN: ...]`** phải thay bằng thông tin thật trước khi đăng.

Thông tin công ty (ĐKDN, người đại diện, địa chỉ trụ sở mới) lấy theo Giấy CN ĐKDN và giấy xác nhận thay đổi ngày 22/10/2026, giống bộ Kaimen. Các điều khoản giao hàng, thanh toán, đổi trả, giờ làm việc, xác nhận đơn, phần mềm Foxia **đang giả định giống Kaimen**: Viettel Post, chỉ thanh toán khi nhận hàng, đổi trả trong 3 ngày, hoàn tiền trong 7 ngày, 08:00 - 17:00 Thứ Hai - Thứ Bảy. Sửa lại nếu Cao phục khớp khác.

## Bước 1. Điền thông tin còn thiếu

Thông tin sản phẩm đã lấy theo Giấy tiếp nhận số **4697/2023/ĐKSP** (Cục ATTP, 31/05/2023). Giá 780.000 đ/hộp; giá gói tính theo số hộp phải trả (Mua 2 Tặng 1 = 1.560.000 đ; Mua 3 Tặng 2 = 2.340.000 đ; Mua 4 Tặng 3 = 3.120.000 đ). Còn cần xác nhận:

- Dung tích lọ đang bán (80, 100 hay 120ml) - file 03, 05.
- Giá đã gồm VAT chưa - file 03.

Đang dùng hotline **0879.419.711** (cũng là số Zalo) và email **duocminhduy2@gmail.com**. Trang chủ hiện ghi email manhtt.pa@gmail.com; nên dùng một email thống nhất của công ty.

## Bước 2. Tạo 9 trang chính sách trên LadiPage

Với mỗi file `01` → `09`: tạo trang trắng, thêm phần tử **HTML**, dán nội dung file, dán thêm `10-chan-trang.html` ở cuối, xuất bản trên **cùng tên miền** với đường dẫn:

| File | Đường dẫn |
|---|---|
| 01 | `/chinh-sach-bao-mat` |
| 02 | `/co-che-giai-quyet-khieu-nai` |
| 03 | `/chinh-sach-gia` |
| 04 | `/chinh-sach-thanh-toan` |
| 05 | `/dieu-kien-cung-cap-dich-vu` |
| 06 | `/chinh-sach-hoan-tien-cham-dut-dich-vu` |
| 07 | `/ho-tro-truc-tuyen` |
| 08 | `/dieu-khoan` |
| 09 | `/quyen-va-nghia-vu-cua-cac-ben` |

**5 trang cũ** (`/baomat-adigi`, `/dieukhoan-adigi`, `/doitra-adigi`, `/vanchuyen-adigi`, `/gioithieu-adigi`) có nội dung sai hoặc mâu thuẫn với bộ mới (chép từ sản phẩm khác, sai tên miền `caophuckhopvn.click`, giải quyết tranh chấp tại TP Hồ Chí Minh, tiêu đề "ADSDIGI"). Gỡ xuất bản các trang này, hoặc sửa để chuyển hướng sang trang mới tương ứng.

## Bước 3. Thay chân trang landing page chính

Xóa khối thông tin công ty và "CHÍNH SÁCH KHÁCH HÀNG" cũ (địa chỉ Lương Khánh Thiện, link trang -adigi), thay bằng phần tử HTML chứa `10-chan-trang.html`. Có thể giữ dòng "Marketing Agency" nếu muốn.

## Bước 4. Thêm ô đồng ý điều khoản vào **từng** form (khoảng 6 form)

1. Thêm trường **Checkbox** một lựa chọn: `Tôi đã đọc và đồng ý với các điều khoản, chính sách bên dưới`, bật **Bắt buộc**, không chọn sẵn.
2. Ngay dưới (trên nút gửi), thêm phần tử HTML chứa `11-dong-y-dieu-khoan.html`.

## Bước 5. Sửa nội dung quảng cáo (rủi ro cao nhất)

Thực phẩm bảo vệ sức khỏe chỉ được nói **đúng công dụng trong bản công bố** và không được nói như thuốc chữa bệnh. Xóa hoặc viết lại các câu:
- "SẢN PHẨM XƯƠNG KHỚP HIỆU QUẢ 2026"
- "Hỗ trợ tái tạo và phục hồi sụn khớp"
- "Giảm đau nhức… làm dịu nhanh các cơn đau do thoái hóa, thoát vị, viêm khớp, gai cột sống"
- "Ngăn ngừa biến chứng… teo cơ, biến dạng khớp, hẹp ống sống, liệt chi, tàn phế"
- "Hết đau nhức xương khớp", "Ngăn ngừa thoái hóa"
- Ảnh "TRƯỚC & SAU KHI DÙNG"
- "Bệnh nhân Phì tuyến tiền liệt, Tiểu buốt…" (không liên quan xương khớp)

Công dụng **duy nhất được phép ghi** (theo bản công bố 4697/2023/ĐKSP): "Hỗ trợ mạnh gân cốt. Hỗ trợ giảm các triệu chứng đau lưng, mỏi gối, đau nhức xương khớp."

Thêm:
- Giá cụ thể từng gói (thay "ƯU TIÊN NHẬN BÁO GIÁ").
- Thành phần (Dây đau xương, Thổ phục linh, Cốt toái bổ, Thiên niên kiện, Hy thiêm, Lá lốt, Hoạt huyết đằng, Thành ngạnh, Bình vôi, Ráy, Thủy ngưu giác), cách dùng "Người lớn uống 10ml/lần x 2 lần/ngày" và lưu ý theo nhãn.
- Bản công bố ghi sản phẩm **dạng lỏng**, uống 10ml/lần. Nếu trang mô tả "cao cô đặc hòa nước" thì cách dùng phải khớp nhãn đã công bố.
- Trụ sở đã chuyển về KĐT Louis Hoàng Mai nhưng bản công bố và nhãn vẫn ghi địa chỉ Lương Khánh Thiện; hỏi đơn vị làm hồ sơ công bố xem có cần cập nhật không.

Đồng hồ "ƯU ĐÃI KẾT THÚC SAU" và "TẶNG 99 CÔ CHÚ ĐẦU TIÊN" chỉ giữ nếu là chương trình có thật, có thời hạn thật. Kiểm tra đã có giấy xác nhận nội dung quảng cáo thực phẩm bảo vệ sức khỏe chưa. Không gắn logo "Đã thông báo Bộ Công Thương" trước khi hồ sơ được duyệt.

## Bước 6. Kiểm tra lại

Gửi lại link cho Claude: 9 trang mở được (không ra 404), chân trang đủ thông tin, form có ô đồng ý bắt buộc.
