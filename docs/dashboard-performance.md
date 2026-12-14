# Hiệu năng Dashboard học viên và cá nhân hóa

Đo cục bộ ngày 14/12/2026. So sánh bản gốc `beace93`, bản dùng bảng phiên bản `e2ca627` và bản cuối không thêm bảng. Các số sau tính bằng mili giây, càng thấp càng tốt.

## Thời gian xử lý phía máy chủ

Gọi đồng thời StudentDashboardService.get và PersonalizationOverviewController.overview trong NestJS với PostgreSQL và Redis thật. Bộ lọc skill, part, range đều là all. Tài khoản có 184 lượt làm bài và chưa có mục tiêu đang hoạt động. Mỗi bản bỏ hai vòng khởi động, sau đó đo 20 cặp lượt. Mỗi cặp sử dụng một tiền tố Redis mới, đọc lần đầu rồi đọc lại ngay. PostgreSQL và hệ điều hành có thể đã giữ dữ liệu trong bộ nhớ. Số liệu không bao gồm HTTP, xác thực, hai API lịch sử, truyền dữ liệu và render.

| Trạng thái | Phạm vi | Gốc p50 / p95 | Có bảng p50 / p95 | Không thêm bảng p50 / p95 |
|---|---|---:|---:|---:|
| Trống | Thống kê | 39,90 / 44,84 | 20,61 / 29,85 | 19,39 / 35,39 |
| Trống | Cá nhân hóa | 14,82 / 20,64 | 21,91 / 31,92 | 21,27 / 37,83 |
| Trống | Chờ cả hai | 39,92 / 44,87 | 21,94 / 31,93 | 21,29 / 37,85 |
| Có sẵn | Thống kê | 4,15 / 4,71 | 3,12 / 4,93 | 2,69 / 4,19 |
| Có sẵn | Cá nhân hóa | 11,35 / 13,22 | 3,51 / 4,93 | 4,11 / 5,18 |
| Có sẵn | Chờ cả hai | 11,35 / 13,23 | 3,53 / 4,93 | 4,13 / 5,20 |

Số truy vấn SQL cho cả hai luồng giữ ở 12 khi trống và giảm từ 6 xuống 2 khi có cache. Sau khi gỡ bảng, trung vị chờ cả hai tăng 0,60 ms khi đã có cache. P95 khi trống tăng 5,92 ms so với bản dùng bảng. Mẫu 20 vòng khá nhỏ, cần đo thêm khi nhiều học viên đồng thời truy cập hoặc có lịch sử dài. Riêng cá nhân hóa khi trống vẫn chậm hơn bản gốc. Lượt đo bản có bảng được thực hiện trước khi hoàn tác migration cục bộ.

## Trở lại trang trong trình duyệt

Giữ lại kết quả lần nâng cấp frontend trước. Lần gỡ bảng này chỉ thay đổi backend. Playwright chạy Edge với Vite và API giả lập. Đặt độ trễ 150 ms cho overview ở cả hai bản. Từ Dashboard mở lịch sử rồi quay lại trong cùng tab. Đo từ history.back() đến khung hình đầu tiên có nội dung nhận xét trong DOM. Bỏ lượt khởi động, đo 10 lần. Chỉ thay mã DashboardPage khi so sánh, giữ nguyên môi trường chạy.

| Phạm vi | Trước p50 | Sau p50 | Trước p95 | Sau p95 |
|---|---:|---:|---:|---:|
| Nhận xét hiển thị lại | 208,1 | 37,7 | 229,6 | 42,3 |

Đây là thời gian hiển thị lại dữ liệu có sẵn. Frontend vẫn kiểm tra dữ liệu mới ở nền. Thời gian này không đại diện cho lần đầu mở trang hoặc thời gian hoàn tất toàn bộ yêu cầu mạng.

## Triển khai và chạy lại

Bản cuối không cần migration riêng cho Dashboard. Build sạch để loại tệp biên dịch cũ. TypeORM chạy các migration còn thiếu từ bộ tệp trong bản triển khai. Các commit trung gian trên Git không tự chạy migration.

Nếu một môi trường đã chạy DashboardVersions1760000028400, việc xóa tệp khỏi Git không tự hoàn tác database. Dừng backend cũ trước khi gỡ bảng. Khi đây đúng là migration cuối cùng, dùng mã của commit e2ca627 trong thư mục backend, xác nhận database đích và chạy `npm run db:migrate:revert` một lần, rồi chuyển sang bản mới. Nếu đã có migration khác chạy sau đó, không dùng lệnh revert chung để gỡ một migration ở giữa. Cần xử lý riêng theo lịch sử môi trường đó. Máy phát triển đã hoàn tác xong.

Chạy trong backend với DATABASE_URL và REDIS_URL cục bộ, Redis bật và có tài khoản học viên đã làm bài.

```sh
node -r ts-node/register/transpile-only scripts/dashboard-bench.cjs --baseline
node -r ts-node/register/transpile-only scripts/dashboard-bench.cjs
node -r ts-node/register/transpile-only scripts/dashboard-bench.cjs --check
```

Chế độ --check tạo mục tiêu và kế hoạch nếu chưa có, kiểm tra đọc Redis, thay đổi phiên bản và refresh trong giao dịch luôn rollback. Các khóa thử nghiệm có tiền tố riêng và tự hết hạn. Chế độ đo thời gian gọi đường đọc thật, có thể chạy logic đồng bộ kế hoạch nếu bật cá nhân hóa động. Dùng cơ sở dữ liệu phát triển.

Chạy trong frontend với Playwright và Edge trên Windows.

```sh
node tests/dashboard-return.bench.mjs beace93
node tests/dashboard-return.bench.mjs
node --test tests/personalizationOverview.browser.test.mjs
```

## Cơ chế cập nhật

- Đọc khóa chính và xmin của các dòng liên quan rồi tổng hợp bằng bit_xor trên PostgreSQL 17. Thống kê và hồ sơ năng lực dùng chung phần phiên bản lượt thi và đề đầu vào. Overview bổ sung phiên bản dữ liệu học tập, kế hoạch, đề liên quan và nhận xét. Khóa còn phân biệt tài khoản, ngày, múi giờ và chế độ cá nhân hóa. Dấu vết này chỉ dùng cho cache ngắn hạn, không phải mã phiên bản duy nhất vĩnh viễn. Chi phí đọc tăng theo số dòng liên quan, không phát sinh ghi bổ sung hay trigger.
- Thống kê được làm mới nền sau 60 giây và hết hạn sau 600 giây. Overview dùng các mốc 30 và 300 giây, lưu chung phản hồi để giảm lượt đọc Redis. Hồ sơ năng lực dùng chung trong 300 giây. Tác vụ trùng được gộp trong từng tiến trình NestJS.
- TanStack Query giữ kết quả trong RAM tối đa 15 phút sau khi không còn sử dụng, kiểm tra lại khi mở trang, xóa khi kết thúc phiên. Khi chờ phản hồi AI, trang chỉ hỏi endpoint nhận xét hiện có. Đồng bộ kế hoạch vẫn buộc tải lại overview.
- Theo dõi thêm chi phí truy vấn phiên bản khi lịch sử dài, số khóa bị thu hồi, tình trạng chờ kết nối PostgreSQL và thời gian đọc lịch sử trên môi trường thực tế.
