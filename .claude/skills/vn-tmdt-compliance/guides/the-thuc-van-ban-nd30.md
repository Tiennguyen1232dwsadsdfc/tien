# Thể thức Văn bản Hành chính theo Nghị định 30/2020/NĐ-CP

1. **Khổ giấy & Căn lề A4:** Trên `20mm`, Dưới `20mm`, Trái `30mm`, Phải `15mm`.
2. **Phông chữ & Đoạn văn:** `Times New Roman`, cỡ `13-14pt`, giãn dòng `1.35`, canh đều (`justify`), thụt đầu dòng `1.27cm`.
3. **Phần đầu văn bản (Bảng 2 cột không viền):**
   - Cột trái (42%): Tên tổ chức in hoa đậm `12pt`, gạch ngang ngắn dưới tên, dòng `Số: .../QĐ-...` (với Quyết định) hoặc `Số: .../TK-...` (với Tờ khai). *Lưu ý:* Quy định ban hành kèm theo Quyết định **không** đánh số ký hiệu riêng ở cột trái và **không** ghi ngày tháng ở cột phải, mà ghi dòng nghiêng dưới tiêu đề: *(Ban hành kèm theo Quyết định số ... ngày ... tháng ... năm ... của ...)*.
   - Cột phải (58%): `CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM` (`12pt` đậm, không xuống dòng) + `Độc lập - Tự do - Hạnh phúc` (`13pt` đậm, gạch chân) + Địa danh, ngày ... tháng ... năm ... (nghiêng).
4. **Đánh số trang:** Trang 1 không đánh số; từ trang 2 đánh số `2, 3, ...` cỡ `13pt` tại **giữa mép trên** (`~12mm` từ mép trên), không ghi chữ "Trang". Khi gộp nhiều văn bản vào 1 PDF, mỗi văn bản con giữ bộ số trang riêng bắt đầu lại từ trang 1.
5. **Khối chữ ký & Bảo toàn chữ ký số:** Đặt `page-break-inside: avoid` để chữ ký không bị cắt đôi hoặc rơi sang trang trắng riêng. Sau khi đã ký số bằng USB Token, tuyệt đối không chỉnh sửa hay ghép lại file PDF vì sẽ làm hỏng `/ByteRange`.
