# Hướng dẫn đưa bộ chính sách lên LadiPage (www.kaimens99.com)

Mở `00-xem-truoc-tat-ca.html` để xem toàn bộ nội dung. Phần **tô vàng `[CẦN ĐIỀN: ...]`** phải thay bằng thông tin thật (lấy từ Giấy CN đăng ký doanh nghiệp, nhãn sản phẩm, bản công bố) trước khi đăng.

## Bước 1. Điền thông tin còn thiếu

| Thông tin | Lấy từ đâu | Có trong file |
|---|---|---|
| Ngày cấp lần đầu, nơi cấp | Giấy CN ĐKDN | 09, chân trang |
| Họ tên, chức danh người đại diện | Giấy CN ĐKDN | 09, chân trang |
| Địa chỉ trụ sở (kiểm tra đúng từng chữ, có phường) | Giấy CN ĐKDN | tất cả |
| Giá từng gói, giá 1 lọ, đã/chưa gồm VAT | Chủ doanh nghiệp | 03 |
| Số giấy tiếp nhận bản công bố, nhà sản xuất, hạn dùng, đối tượng dùng, chống chỉ định | Nhãn và hồ sơ công bố sản phẩm | 05 |
| Đơn vị vận chuyển, thời gian giao | Chủ doanh nghiệp | 01, 06 |
| Số ngày đổi trả, thời gian hoàn tiền | Chủ doanh nghiệp | 06 |
| Tài khoản ngân hàng (nếu nhận chuyển khoản) | Chủ doanh nghiệp | 04 |
| Giờ làm việc, số Zalo | Chủ doanh nghiệp | 01, 02, 07 |
| Ngày hiệu lực | Chủ doanh nghiệp | tất cả |

Các mức thời gian trong bảng khiếu nại (file 02) và điều kiện đổi trả (file 06) là **mức tôi đề xuất**, bạn sửa lại cho đúng cách công ty đang làm.

## Bước 2. Tạo 9 trang chính sách trên LadiPage

Với mỗi file `01` → `09`:
1. Tạo landing page mới (trang trắng).
2. Thêm phần tử **HTML** (mục *Thêm mới → HTML/Mã nhúng*), dán toàn bộ nội dung file vào.
3. Dán thêm nội dung `10-chan-trang.html` vào một phần tử HTML ở cuối trang.
4. Xuất bản lên **cùng tên miền `www.kaimens99.com`** với đường dẫn đúng như tên file:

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

## Bước 3. Sửa chân trang landing page chính

Xóa khối thông tin công ty cũ ở cuối trang, thay bằng phần tử HTML chứa `10-chan-trang.html`.

## Bước 4. Thêm ô đồng ý điều khoản vào **từng** form (khoảng 7 form)

1. Trong mỗi form, thêm trường **Checkbox** với 1 lựa chọn: `Tôi đã đọc và đồng ý với các điều khoản, chính sách bên dưới`.
2. Bật **Bắt buộc** cho trường này, không chọn sẵn. Form sẽ không gửi được nếu khách chưa tích.
3. Ngay dưới ô đó (trên nút gửi), thêm phần tử HTML chứa `11-dong-y-dieu-khoan.html`, gồm link đến các chính sách, mở tab mới.

## Bước 5. Sửa nội dung landing page chính

- Ghi giá cụ thể cho từng gói (thay câu "Giá chỉ vài trăm ngàn").
- Mục "Vấn đề đang gặp" thu thông tin sức khỏe, là dữ liệu nhạy cảm: nên đổi thành "không bắt buộc", hoặc bỏ đi.
- Rà lại các câu dễ bị coi là quảng cáo quá mức cho thực phẩm bảo vệ sức khỏe: "Cải thiện chuyên sâu từ liệu trình đầu tiên", "sản phẩm tiên phong", "CHỈ TẠI ĐÂY MỚI CÓ".
- Không gắn logo "Đã thông báo Bộ Công Thương" trước khi hồ sơ được duyệt.

## Bước 6. Kiểm tra lại

Gửi lại link cho Claude để kiểm tra: 9 trang mở được (không ra trang 404), chân trang đủ thông tin, form có ô đồng ý.
