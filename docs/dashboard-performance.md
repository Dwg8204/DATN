# Hiệu năng Dashboard học viên và cá nhân hóa

Đo cục bộ ngày 14/12/2026. Bản đối chiếu là commit `beace93`. Các số sau tính bằng mili giây, càng thấp càng tốt.

## Thời gian xử lý phía máy chủ

Gọi đồng thời StudentDashboardService.get và PersonalizationOverviewController.overview trong NestJS với PostgreSQL và Redis thật. Bộ lọc skill, part, range đều là all. Tài khoản có 184 lượt làm bài và chưa có mục tiêu đang hoạt động. Mỗi bản bỏ hai vòng khởi động, sau đó đo 20 cặp lượt. Mỗi cặp sử dụng một tiền tố Redis mới, đọc lần đầu rồi đọc lại ngay. PostgreSQL và hệ điều hành có thể đã giữ dữ liệu trong bộ nhớ. Số liệu không bao gồm HTTP, xác thực, hai API lịch sử, truyền dữ liệu và render.

| Trạng thái | Phạm vi | Trước p50 | Sau p50 | Trước p95 | Sau p95 |
|---|---|---:|---:|---:|---:|
| Trống | Thống kê | 41,41 | 19,54 | 47,51 | 21,59 |
| Trống | Cá nhân hóa | 15,88 | 21,14 | 21,05 | 23,24 |
| Trống | Chờ cả hai | 41,43 | 21,15 | 47,53 | 23,25 |
| Có sẵn | Thống kê | 4,31 | 2,81 | 4,97 | 3,37 |
| Có sẵn | Cá nhân hóa | 10,67 | 3,02 | 11,56 | 3,32 |
| Có sẵn | Chờ cả hai | 10,69 | 3,03 | 11,58 | 3,39 |

Số truy vấn SQL cho cả hai luồng giữ ở 12 khi trống và giảm từ 6 xuống 2 khi có cache. Hai lần đọc phiên bản PostgreSQL giúp nhận biết thay đổi đã commit ngay cả khi Redis vừa kết nối lại. Khi trống, cá nhân hóa tăng 5,26 ms ở p50. Phép đo chạy đồng thời, chưa tách được chi phí kiểm tra phiên bản, đọc Redis và cạnh tranh tài nguyên. Cần đo thêm với nhiều học viên, nhiều báo cáo và kế hoạch đang hoạt động trước khi suy rộng ra production.

## Trở lại trang trong trình duyệt

Playwright chạy Edge với Vite và API giả lập. Đặt độ trễ 150 ms cho overview ở cả hai bản. Từ Dashboard mở lịch sử rồi quay lại trong cùng tab. Đo từ history.back() đến khung hình đầu tiên có nội dung nhận xét trong DOM. Bỏ lượt khởi động, đo 10 lần. Chỉ thay mã DashboardPage khi so sánh, giữ nguyên môi trường chạy.

| Phạm vi | Trước p50 | Sau p50 | Trước p95 | Sau p95 |
|---|---:|---:|---:|---:|
| Nhận xét hiển thị lại | 208,1 | 37,7 | 229,6 | 42,3 |

Đây là thời gian hiển thị lại dữ liệu có sẵn. Frontend vẫn kiểm tra dữ liệu mới ở nền. Thời gian này không đại diện cho lần đầu mở trang hoặc thời gian hoàn tất toàn bộ yêu cầu mạng.

## Triển khai và chạy lại

Cài phụ thuộc từ lockfile trong từng thư mục. Trên môi trường mới chạy migration TypeORM trước khi khởi động backend mới. Kiểm tra danh sách migration đang chờ trước khi triển khai. Thay đổi này cần `DashboardVersions1760000028400`. Khi hạ phiên bản, chuyển backend về bản cũ trước khi gỡ bảng phiên bản.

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

- Phiên bản thay đổi trong giao dịch ghi qua trigger PostgreSQL. Khóa cache còn phân biệt tài khoản, ngày, múi giờ, chế độ cá nhân hóa và bộ lọc phù hợp. Dữ liệu phiên bản cũ tự hết hạn.
- Thống kê được làm mới nền sau 60 giây và hết hạn sau 600 giây. Overview dùng các mốc 30 và 300 giây, lưu chung phản hồi để giảm lượt đọc Redis. Hồ sơ năng lực dùng chung trong 300 giây. Tác vụ trùng được gộp trong từng tiến trình NestJS.
- TanStack Query giữ kết quả trong RAM tối đa 15 phút sau khi không còn sử dụng, kiểm tra lại khi mở trang, xóa khi kết thúc phiên. Khi chờ phản hồi AI, trang chỉ hỏi endpoint nhận xét hiện có. Đồng bộ kế hoạch vẫn buộc tải lại overview.
- Theo dõi thêm thời gian ghi do trigger, số khóa bị thu hồi, tình trạng chờ kết nối PostgreSQL và thời gian đọc lịch sử trên môi trường thực tế.
