# Bid Master

Chạy thử trên máy: `node server.js` rồi mở http://localhost:3000 (cần Node 18+, không cần npm install).

- Tài khoản chủ sàn: `admin` / mật khẩu = biến môi trường `ADMIN_PASSWORD` (mặc định `admin123`). Hãy đổi khi deploy.
- Tài khoản thử nhanh: `nguoimua1`, `nguoiban1` (mật khẩu `demo1234`).
- Dữ liệu lưu ở thư mục `data/` (đổi bằng `DATA_DIR`). Trên Render gói miễn phí, dữ liệu mất khi dịch vụ khởi động lại, hệ thống sẽ tự nạp lại dữ liệu mẫu.

## Deploy lên Render (miễn phí)
1. Đưa thư mục này lên một repo GitHub.
2. Vào render.com > New > Web Service > chọn repo. Runtime Node, Build Command để trống hoặc `echo ok`, Start Command `node server.js`.
3. Thêm biến môi trường `ADMIN_PASSWORD` (mật khẩu bạn muốn).
4. Deploy xong sẽ có link dạng https://ten-ban-chon.onrender.com để gửi giám khảo. Gói free "ngủ" sau 15 phút không dùng, hãy mở trước giờ chấm một lần cho máy chủ thức dậy.
