# Đăng ký xác minh email và đăng nhập Google/Facebook

Cập nhật: 30/11/2026. Áp dụng cho bản code bổ sung `AddSocialAuthentication1760000028000`.

## 1. Hành vi đã triển khai

- Đăng ký thường tạo hồ sơ tạm, gửi OTP, chưa tạo user và chưa cấp phiên. Xác minh thành công mới tạo STUDENT.
- OTP tồn tại 10 phút; hồ sơ tạm tồn tại 30 phút. Nhập sai tối đa 5 lần cho một hồ sơ; gửi lại tối thiểu cách 60 giây, tối đa 5 lần/email/giờ. Các hồ sơ hết hạn được dọn khi có đăng ký mới sau khoảng lưu phục vụ giới hạn gửi; không lưu mật khẩu/OTP nguyên văn.
- Email có ràng buộc duy nhất như trước. Tài khoản cũ không bị khóa hoặc buộc đổi mật khẩu/xác minh lại.
- Danh tính Google/Facebook được xác định bằng provider và subject, không phải email. Không tự gộp vào tài khoản cũ chỉ vì trùng email.
- Đăng ký lần đầu qua mạng xã hội cũng xác minh email bằng OTP. Đây là lựa chọn chủ động để xử lý thống nhất email thiếu/không được nhà cung cấp bảo đảm. Những lần đăng nhập tiếp theo không lặp OTP đăng ký.
- Tài khoản mạng xã hội không có mật khẩu nội bộ. Muốn liên kết thêm/gỡ provider, dùng chức năng khôi phục mật khẩu qua OTP để thiết lập mật khẩu, rồi đăng nhập lại. Thao tác quản lý liên kết yêu cầu mật khẩu hiện tại; gỡ liên kết thu hồi các phiên.
- Khi trùng email: đăng nhập tài khoản cũ, mở **Hồ sơ → Đổi mật khẩu → Phương thức đăng nhập Google/Facebook**, nhập mật khẩu và liên kết. Lịch sử/điểm vẫn gắn với user ID cũ.
- Giao dịch OAuth lưu trong PostgreSQL, dùng một lần, gắn cookie trình duyệt và provider, hết hạn 10 phút. Không dùng Redis cache có thể bị loại bỏ làm nơi xác thực bắt buộc.
- Cookie phiên vẫn dùng cơ chế hiện có; không trả JWT/provider token qua query hoặc localStorage. Log HTTP bỏ query để tránh ghi authorization code/state.
- Không có khóa OAuth trong source. Provider mặc định tắt; frontend chỉ hiển thị provider được bật.

## 2. Phân biệt ba loại email

1. **Email tài khoản admin**: nhận diện tài khoản AptiMate. Không tự trở thành tài khoản gửi SMTP hoặc chủ sở hữu Google OAuth project.
2. **Email hỗ trợ công khai (`AUTH_SUPPORT_EMAIL`)**: hiển thị tại `/privacy` và `/data-deletion`. Cần có người đọc để xử lý yêu cầu.
3. **SMTP sender và credentials**: do `SMTP_*` quy định. Không được thay mật khẩu SMTP bằng mật khẩu đăng nhập AptiMate.

Môi trường local đã đặt `AUTH_SUPPORT_EMAIL=xuandungluu45@gmail.com` theo yêu cầu. Không thay SMTP, mật khẩu hoặc vai trò admin. Không cần đăng nhập `support@aptimate.com` để thử local. `.env` local không được commit; file mẫu chỉ chứa giá trị trống.

## 3. Test đăng ký thường trước khi tạo OAuth client

Migration mới đã được chạy trên database local trong đợt triển khai này, không thay đổi số lượng user/bài làm. Máy khác cần kiểm tra migration trước khi chạy:

```powershell
cd "E:\Đồ án\Code\DATN\backend"
npm run db:migrate:status
npm run db:migrate
```

Không chạy seed hoặc reset database. Khởi động lại backend/frontend để nạp code/cấu hình mới. Nếu dùng image cố định, build lại image; nếu đang dùng watch mode, cấu hình `.env` vẫn cần restart tiến trình.

### Cách A: dùng SMTP hiện có

SMTP local hiện được bật với dịch vụ bên ngoài. Có thể đăng ký bằng email mình sở hữu để nhận OTP. Việc gửi mail phụ thuộc SMTP credentials đang còn hợp lệ; các kiểm thử tự động không gửi thư thật.

### Cách B: Mailpit — không cần đăng nhập Gmail

Bật inbox thử nghiệm:

```powershell
cd "E:\Đồ án\Code\DATN"
docker compose -f backend/compose.yaml up -d mailpit
```

Nếu chạy backend bằng Node trên Windows, mở terminal mới và đặt override chỉ cho terminal này:

```powershell
cd "E:\Đồ án\Code\DATN\backend"
$env:SMTP_ENABLED="true"
$env:SMTP_HOST="127.0.0.1"
$env:SMTP_PORT="1025"
$env:SMTP_SECURE="false"
$env:SMTP_USER=""
$env:SMTP_PASSWORD=""
$env:SMTP_FROM="AptiMate Local <no-reply@aptimate.test>"
npm run start:dev
```

Không chạy thêm backend Node nếu backend Docker đang chiếm cổng 3000. Nếu backend ở Docker, cấu hình SMTP host là `mailpit` và recreate backend để nạp biến; không dùng `127.0.0.1` để trỏ sang container khác. Xem cấu hình entrypoint/Compose của dự án khi lựa chọn cách chạy.

Mở `http://localhost:8025` để xem thư. Mailpit chỉ nhận thư thử, không chuyển thư tới Gmail người nhận. Không đưa cấu hình Mailpit này lên production.

Kịch bản kiểm tra:

1. Mở trang đăng ký, dùng email chưa có tài khoản; nhập mật khẩu mạnh.
2. Sau khi gửi, giao diện chuyển `/auth/verify-email`; chưa có phiên đăng nhập.
3. Nhập mã sai: báo lỗi, không tạo user. Nhập mã đúng: tạo tài khoản và đăng nhập.
4. Mã đã dùng không được dùng lại. Nhập sai 5 lần phải bắt đầu phiên đăng ký mới.
5. Đăng ký email trùng không ghi đè tài khoản. Tài khoản cũ vẫn đăng nhập bằng mật khẩu cũ.

## 4. Tạo Google OAuth Client

Thực hiện trong Google Cloud Console/Google Auth Platform bằng tài khoản Google có quyền quản lý project; có thể dùng tài khoản cá nhân được chỉ định. Project OAuth có thể tách khỏi project Gemini để dễ quản lý.

1. Tạo/chọn project. Thiết lập Branding: AptiMate, email hỗ trợ có thể truy cập, thông tin liên hệ nhà phát triển.
2. Chọn đối tượng người dùng phù hợp (External cho người dùng ngoài tổ chức). Trong giai đoạn Testing, thêm các Google account sẽ thử vào Test users.
3. Chỉ dùng scope `openid`, `email`, `profile`.
4. Tạo OAuth client loại **Web application**.
5. Thêm redirect URI chính xác; dùng client riêng cho local và production nếu có thể:
   - Local backend: `http://localhost:3000/api/v1/auth/google/callback`.
   - Production: `https://aptimate.online/api/v1/auth/google/callback`.
6. Luồng này dùng redirect phía server, không bắt buộc JavaScript SDK. Nếu console yêu cầu Authorized JavaScript origins cho cấu hình khác, khai báo đúng origin frontend (`http://localhost:5173` hoặc `https://aptimate.online`), không thêm path.
7. Trang chính sách: `https://aptimate.online/privacy`; trang xóa dữ liệu: `https://aptimate.online/data-deletion`, sau khi code và email hỗ trợ thực tế đã được phát hành.

Đặt trong `.env` backend local:

```dotenv
FRONTEND_ORIGIN=http://localhost:5173
AUTH_SUPPORT_EMAIL=xuandungluu45@gmail.com
GOOGLE_AUTH_ENABLED=true
GOOGLE_CLIENT_ID=<client-id>
GOOGLE_CLIENT_SECRET=<client-secret>
GOOGLE_REDIRECT_URI=http://localhost:3000/api/v1/auth/google/callback
```

Client ID/secret phải lấy từ cùng OAuth client. Khởi động lại backend rồi tải lại trang đăng nhập. Không gửi secret vào chat, không đặt trong `VITE_*`, không commit `.env`.

Tài liệu: https://developers.google.com/identity/openid-connect/openid-connect

## 5. Tạo ứng dụng Facebook Login

1. Vào Meta for Developers, tạo ứng dụng có use case Facebook Login phù hợp cho website. Tên các màn hình có thể thay đổi; chọn đăng nhập người dùng thông thường, không mặc định chọn luồng Business Login.
2. Khai báo App Domains, website URL, email liên hệ và các URL quyền riêng tư/xóa dữ liệu.
3. Trong Facebook Login settings, khai báo **Valid OAuth Redirect URIs** chính xác. Production dùng `https://aptimate.online/api/v1/auth/facebook/callback`.
4. Chỉ xin `public_profile` và `email`. Email có thể không được cung cấp; trang hoàn thiện hồ sơ sẽ yêu cầu email và OTP.
5. Thêm tài khoản thử vào vai trò Developer/Tester và hoàn tất việc chấp nhận lời mời nếu Meta yêu cầu.
6. Lấy App ID, App Secret và chọn Graph API version còn được hỗ trợ trong dashboard.
7. Trước khi mở cho mọi người, hoàn tất các yêu cầu Live mode/access/review/verification mà Meta hiển thị cho chính ứng dụng. Không mặc định rằng tạo App ID là đã phát hành công khai.

Facebook có thể yêu cầu callback HTTPS. Nếu dashboard không chấp nhận localhost, cần một môi trường thử HTTPS hoặc tunnel tới môi trường local, với domain và callback khai báo đúng. Khi dùng tunnel, frontend phải truy cập API qua cùng origin `/api/v1`; cấu hình `FRONTEND_ORIGIN`, callback và host được phép của dev server tương ứng. Không tắt kiểm tra `state`, không mở `allowedHosts=true` để lách cấu hình. Có thể hoàn thành Google local và kiểm thử Facebook bằng mock trước khi chuẩn bị HTTPS thử nghiệm.

```dotenv
FACEBOOK_AUTH_ENABLED=true
FACEBOOK_APP_ID=<app-id>
FACEBOOK_APP_SECRET=<app-secret>
FACEBOOK_REDIRECT_URI=<exact-registered-callback>
FACEBOOK_GRAPH_API_VERSION=<supported-version-eg-v27.0>
AUTH_SUPPORT_EMAIL=<monitored-contact-email>
```

Tài liệu:
- https://developers.facebook.com/documentation/facebook-login/guides/advanced/manual-flow
- https://developers.facebook.com/documentation/development/create-an-app/app-dashboard/data-deletion-callback

Trang `/data-deletion` cung cấp hướng dẫn gửi yêu cầu tới email hỗ trợ. Phiên bản này không triển khai webhook xóa dữ liệu tự động; khi Meta cho lựa chọn, cấu hình URL hướng dẫn xóa dữ liệu, không khai báo URL này như một callback xử lý POST. Người vận hành cần thực sự tiếp nhận, xác minh và xử lý yêu cầu theo chính sách đã công bố.

## 6. Phát hành production

1. Sao lưu database theo quy trình hiện tại; kiểm tra migration đang chờ.
2. Đặt credentials và email hỗ trợ vào `/etc/aptimate/integrations.env`. Giữ provider tắt khi chưa cấu hình console.
3. Chạy migration bằng image backend mới trước khi cho code mới nhận lưu lượng. Không bật provider khi các instance còn chạy code cũ chưa hỗ trợ passwordless.
4. Phát hành backend/frontend đồng bộ vì API register đã chuyển từ trả phiên sang `verificationRequired`.
5. Kiểm tra SMTP và đăng ký OTP trước; bật Google rồi Facebook sau khi xác nhận cấu hình.
6. Kiểm tra cookie Secure/HttpOnly, callback HTTPS, refresh, logout, tài khoản cũ và đường dẫn quay lại.

Compose production dùng Caddy → Nginx → NestJS. `TRUST_PROXY_HOPS=2` chỉ phù hợp khi backend/frontend không bị expose trực tiếp và mọi lưu lượng theo đúng chuỗi này. Local trực tiếp dùng 0. Nginx giữ forwarded protocol từ proxy; callback lấy từ biến cấu hình cố định, không dựng từ Host header.

Khôi phục khi có lỗi: tắt provider bằng cờ cấu hình, giữ đăng nhập mật khẩu. Không rollback migration khi đã có tài khoản passwordless; migration down sẽ chủ động từ chối trường hợp này. Không xóa danh tính đã liên kết để xử lý sự cố tạm thời.

## 7. Kiểm thử đã thực hiện và giới hạn

```powershell
# backend
npm run typecheck
npm test -- --testPathPattern=features/auth
npm run test:auth:db

# frontend
npm run test:auth:ui
npm run build
```

Kiểm thử DB chỉ cho phép database localhost, tạo schema riêng trong transaction rồi rollback; không tạo user thử trong schema nghiệp vụ. Các kiểm thử provider dùng token RSA ký trong test và HTTP giả lập, không dùng credentials hoặc gọi Google/Facebook thật.

Đã kiểm tra OTP, replay, giới hạn sai/gửi lại, email trùng, callback ràng buộc browser/provider, chữ ký/audience/nonce/thời hạn Google, Facebook app ID và email thiếu, tài khoản khóa, liên kết/gỡ liên kết, audit và thu hồi phiên. UI kiểm tra đăng ký chưa đăng nhập trước OTP, lỗi OTP, thành công, EN/VI và tài khoản passwordless.

Chưa có credentials Google/Meta nên chưa thể kiểm tra consent/callback với tài khoản nhà cung cấp thật. Chưa deploy code này lên `aptimate.online`; cấu hình local không thay thế cấu hình production.
