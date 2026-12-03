# Build và triển khai AptiMate từ đầu trên VPS Ubuntu

Sau khi dựng VPS lần đầu, dùng [hướng dẫn CI/CD từ develop](CI_CD_DEVELOP.md) để chuyển sang phát hành image qua GitHub Actions. Khi VPS đã dùng CI/CD, áp dụng lệnh quản trị ở mục 4 của tài liệu đó để dùng đúng Compose và digest của release hiện hành.

Hướng dẫn bắt đầu khi nhóm đã có tên miền, quyền sửa DNS và một VPS Ubuntu 24.04 LTS 64-bit. Điểm kết thúc là mở được website qua HTTPS từ máy ngoài, đăng nhập, làm bài, phát audio và kiểm tra các dịch vụ đã bật. Lần triển khai của nhóm dùng `aptimate.online`, 4 vCPU, 8 GB RAM và SSD 80 GB.

## 1. Chuẩn bị hai cửa sổ

| Cửa sổ | Dấu nhắc thường gặp | Dùng để làm gì |
|---|---|---|
| **Windows** | `PS C:\...>` | Đóng gói repo, xuất database local và chuyển tệp bằng SCP |
| **VPS** | `root@vps1:~#` sau khi SSH | Cài Docker, build, khôi phục dữ liệu và vận hành hệ thống |

**Windows.** Mở PowerShell, chuyển đến thư mục gốc repo. Đổi đường dẫn theo máy của bạn. Giữ cửa sổ này để dùng lại biến `$vpsIp` trong các lệnh SCP.

```powershell
Set-Location -LiteralPath 'E:\Đồ án tốt nghiệp\project'
$vpsIp = Read-Host 'Nhap IPv4 cong khai cua VPS'
Get-Command ssh, scp, tar
Get-Item compose.prod.yaml
```

Mở **cửa sổ PowerShell thứ hai**, chạy `ssh root@IP_CUA_VPS` với IP thật. Nếu cổng SSH khác 22, dùng `ssh -p CONG` và `scp -P CONG`. Lần đầu kết nối, đối chiếu fingerprint với console của nhà cung cấp trước khi xác nhận. Ubuntu ẩn ký tự khi nhập mật khẩu. Nếu mật khẩu khởi tạo từng xuất hiện trong ảnh, đổi ngay bằng `passwd`.

Các bước VPS bên dưới chạy bằng Bash với tài khoản quản trị root. Nếu VPS cấp tài khoản có sudo, SSH bằng tài khoản đó rồi dùng `sudo -i` cho phần quản trị. Với SCP, gửi file vào thư mục home của tài khoản SSH rồi dùng sudo chuyển vào `/root`.

## 2. Trỏ tên miền và chuẩn bị mạng

1. Vào nơi quản lý nameserver của domain. Nếu dùng nameserver Tenten, mở bảng quản lý DNS tại Tenten.
2. Thêm bản ghi loại **A**, tên **@**, giá trị là **IPv4 công khai của VPS**, TTL để mặc định. Kiểm tra các bản ghi A cũ. Chỉ giữ AAAA khi địa chỉ IPv6 đó thực sự phục vụ website.
3. Cho phép TCP **80** và **443** từ Internet trong firewall nhà cung cấp. Cho phép cổng SSH từ nơi quản trị. Nếu dùng UFW trên Ubuntu, chạy `ufw status` và cho phép đúng cổng SSH trước khi thay đổi firewall. PostgreSQL và Redis chạy trong mạng nội bộ Docker.
4. Trên **Windows** chạy `Resolve-DnsName aptimate.online -Type A`. Trên **VPS** chạy `getent ahostsv4 aptimate.online`. Cả hai phải trả về IP của VPS.

Nếu dùng tên miền khác, sửa **cả hai** giá trị `--from` của Caddy và `FRONTEND_ORIGIN` của backend trong [compose.prod.yaml](../compose.prod.yaml) trước khi đóng gói. Thay domain trong các lệnh kiểm tra tương ứng. Bản mặc định phục vụ tên miền gốc. Muốn dùng thêm `www`, cấu hình hostname đó ở cả DNS và Caddy.

## 3. Cài Docker trên VPS mới

**VPS.** Chạy từng dòng:

```bash
apt update && apt install -y docker.io docker-compose-v2 openssl curl
systemctl enable --now docker
systemctl is-active docker
docker compose version
df -h /
```

Cần thấy `active` và Compose hỗ trợ `env_file.required` (2.24 trở lên). Lần triển khai của nhóm dùng Compose 2.40.3. Máy chủ cần truy cập Internet để tải image và dependencies. Node.js chạy bên trong Docker.

| Service production | Vai trò |
|---|---|
| `proxy` | Caddy cấp chứng chỉ HTTPS, chuyển yêu cầu tới frontend |
| `frontend` | Nginx phục vụ bản build React và chuyển `/api/`, bao gồm WebSocket, tới backend |
| `backend` | NestJS API, các tác vụ nền và CLI migration |
| `postgres` | PostgreSQL 17 có pgvector, lưu đề, tài khoản, bài làm và vector |
| `redis` | Cache nội bộ 128 MB, có thể tạo lại |

Luôn chọn **`-f compose.prod.yaml`**. Chạy Compose mặc định ở gốc repo sẽ nạp cấu hình phát triển.

## 4. Đóng gói mã nguồn và build

**Windows, tại thư mục gốc repo.** Danh sách dưới đây bám theo hai Dockerfile. Gói chỉ chứa đầu vào để build. Database, uploads và các file chứa secret được xử lý riêng.

```powershell
$release = Join-Path $env:TEMP 'aptimate-release.tar.gz'
$files = @(
    'compose.prod.yaml',
    'backend/Dockerfile', 'backend/.dockerignore', 'backend/package.json',
    'backend/package-lock.json', 'backend/nest-cli.json', 'backend/tsconfig.json',
    'backend/tsconfig.build.json', 'backend/docker-entrypoint.sh', 'backend/src', 'backend/resources',
    'frontend/Dockerfile', 'frontend/.dockerignore', 'frontend/package.json',
    'frontend/package-lock.json', 'frontend/index.html', 'frontend/nginx.conf',
    'frontend/vite.config.js', 'frontend/src', 'frontend/public'
)
tar -czf $release @files
if ($LASTEXITCODE -ne 0) { throw 'Dong goi that bai' }
Get-FileHash -Algorithm SHA256 -LiteralPath $release
scp $release ("root@{0}:/root/aptimate-release.tar.gz" -f $vpsIp)
```

**VPS.** Chạy `sha256sum /root/aptimate-release.tar.gz` và đối chiếu mã với Windows. Sau khi mã khớp, dán cả khối:

```bash
(
  set -eu
  install -d -m 700 /opt/aptimate /etc/aptimate
  cd /opt/aptimate
  tar -xzf /root/aptimate-release.tar.gz
  umask 077
  if [ ! -e .env ]; then
    for key in POSTGRES_PASSWORD JWT_ACCESS_SECRET JWT_REFRESH_SECRET PGADMIN_DEFAULT_PASSWORD; do
      printf '%s=%s\n' "$key" "$(openssl rand -hex 32)"
    done > .env
  fi
  if ! grep -q '^PGADMIN_DEFAULT_PASSWORD=' .env; then
    printf '\nPGADMIN_DEFAULT_PASSWORD=%s\n' "$(openssl rand -hex 32)" >> .env
  fi
  if ! grep -q '^PGADMIN_DEFAULT_EMAIL=' .env; then
    read -rp 'Email quản trị pgAdmin: ' pgadmin_email
    printf 'PGADMIN_DEFAULT_EMAIL=%s\n' "$pgadmin_email" >> .env
  fi
  touch /etc/aptimate/integrations.env
  chmod 600 .env /etc/aptimate/integrations.env
  docker compose -f compose.prod.yaml config --quiet
  docker compose -f compose.prod.yaml build
)
```

Kết quả cuối có `backend Built` và `frontend Built`. File `/opt/aptimate/.env` cấp secret cho Compose. File `/etc/aptimate/integrations.env` chứa cấu hình dịch vụ ngoài của backend. Giữ nguyên file `.env` khi dùng lại volume database. Đổi mật khẩu trong file không tự đổi mật khẩu của PostgreSQL đã khởi tạo.

**VPS.** Chạy hai dòng sau để dùng lệnh ngắn `dc` trong các bước còn lại. **Mỗi lần mở phiên SSH mới, chạy lại hai dòng này.**

```bash
cd /opt/aptimate
dc() { docker compose -f /opt/aptimate/compose.prod.yaml "$@"; }
```

## 5. Tạo database production

**VPS.** Chạy `dc up -d --wait postgres`. Sau đó chọn đúng một nhánh bên dưới. Nếu di chuyển dữ liệu đang được sử dụng, tạm dừng ghi tại nguồn trong lúc lấy database và uploads để hai bản sao cùng thời điểm.

### 5A. Chuyển nguyên database từ máy Windows

**Windows.** Mở Docker Desktop và kiểm tra số liệu từ đúng database đang dùng:

```powershell
docker ps --filter name=aptimate-postgres
docker exec aptimate-postgres psql -U aptimate -d aptimate -c "SELECT (SELECT count(*) FROM tests) AS so_de, (SELECT count(*) FROM questions) AS so_cau_hoi;"
```

Cấu hình local của repo dùng container `aptimate-postgres`, user và database `aptimate`. Tạo file nhị phân ngay trong container rồi chuyển bằng `docker cp` để giữ nguyên bytes:

```powershell
$dumpName = 'aptimate-' + (Get-Date -Format 'yyyyMMdd-HHmmss') + '.dump'
$dumpPath = Join-Path $env:TEMP $dumpName
docker exec aptimate-postgres pg_dump -U aptimate -d aptimate -Fc --no-owner --no-acl -f "/tmp/$dumpName"
if ($LASTEXITCODE -ne 0) { throw 'pg_dump that bai' }
docker exec aptimate-postgres pg_restore --list "/tmp/$dumpName" | Out-Null
if ($LASTEXITCODE -ne 0) { throw 'Khong doc duoc ban dump' }
docker cp "aptimate-postgres:/tmp/$dumpName" $dumpPath
if ($LASTEXITCODE -ne 0) { throw 'docker cp that bai' }
docker exec aptimate-postgres rm "/tmp/$dumpName"
Get-FileHash -Algorithm SHA256 -LiteralPath $dumpPath
scp $dumpPath ("root@{0}:/root/{1}" -f $vpsIp, $dumpName)
```

**VPS.** Dùng `ls -lh /root/aptimate-*.dump` để xem tên file rồi chạy khối sau. Nhập tên file thực tế và mã SHA-256 từ Windows. Nếu database đích đã có bảng, khối lệnh sẽ dừng trước khi ghi.

```bash
(
  set -eu
  read -rp 'Tên file .dump trong /root: ' name
  read -rp 'SHA-256 từ Windows: ' hash
  printf '%s  %s\n' "$hash" "/root/$name" | sha256sum -c -
  count=$(dc exec -T postgres psql -U aptimate -d aptimate -Atc \
    "SELECT count(*) FROM pg_tables WHERE schemaname NOT IN ('pg_catalog','information_schema');")
  if [ "$count" != 0 ]; then
    echo "Dừng khôi phục. Database đích đã có $count bảng."
    exit 1
  fi
  dc exec -T postgres pg_restore -U aptimate -d aptimate \
    --no-owner --no-acl --single-transaction < "/root/$name"
  dc exec -T postgres psql -U aptimate -d aptimate -c \
    "SELECT (SELECT count(*) FROM tests) AS so_de, (SELECT count(*) FROM questions) AS so_cau_hoi;"
)
```

So sánh với số ở máy nguồn. Bản demo ban đầu có 179 đề và 2.842 câu hỏi. Số thực tế thay đổi khi nhóm thêm dữ liệu. Sang bước 6 và giữ nguyên các tài khoản đã khôi phục.

### 5B. Khởi tạo database mới hoàn toàn

Nếu muốn bắt đầu với dữ liệu trống, bỏ qua toàn bộ 5A. Thực hiện migration ở bước 6, sau đó chạy bootstrap admin ở mục 6.1. Bootstrap tạo role và admin. Nhóm có thể nhập đề qua giao diện sau khi đăng nhập.

## 6. Kiểm tra và áp dụng migration

**VPS.** NestJS không tự chạy migration khi khởi động. Dùng TypeORM CLI với data source JavaScript đã build vào runtime image:

```bash
dc run --rm --no-deps -T backend node node_modules/typeorm/cli.js \
  migration:show -d dist/database/data-source.js
```

`[X]` là migration đã áp dụng. Nếu có `[ ]`, kiểm tra đúng phiên bản source và giữ bản sao database trước khi thay đổi schema. Chạy các migration đang chờ, rồi xem lại:

```bash
dc run --rm --no-deps -T backend node node_modules/typeorm/cli.js \
  migration:run -d dist/database/data-source.js &&
dc run --rm --no-deps -T backend node node_modules/typeorm/cli.js \
  migration:show -d dist/database/data-source.js
```

Tiếp tục khi migration của bản build đều có `[X]`. Các lệnh `npm run db:migrate` dùng môi trường TypeScript phát triển. File `database/schema.sql` là tài liệu thiết kế cũ.

### 6.1. Bootstrap admin chỉ cho nhánh 5B

**VPS.** Nhập email hợp lệ và mật khẩu từ 8 đến 128 ký tự. Mật khẩu được nhập ẩn và chỉ truyền cho container thực hiện seed.

```bash
(
  set -eu
  read -rp 'Email admin: ' ADMIN_SEED_EMAIL
  read -rsp 'Mật khẩu admin: ' ADMIN_SEED_PASSWORD
  printf '\n'
  export ADMIN_SEED_EMAIL ADMIN_SEED_PASSWORD
  dc run --rm --no-deps -T -e ADMIN_SEED_EMAIL -e ADMIN_SEED_PASSWORD \
    backend node dist/database/seeds/run-seeds.js
)
```

### 6.2. Chuyển tệp uploads nếu có dữ liệu cục bộ

`pg_dump` chỉ chứa dữ liệu PostgreSQL. Ảnh/audio có URL Cloudinary tiếp tục được tải từ Cloudinary. Tệp thật mà backend lưu trong `/app/uploads`, ví dụ tệp đính kèm thông báo, phải được sao lưu riêng.

Trong bộ đề mẫu của nhóm, `backend/uploads/seed-expansion` chứa các bản WAV/MP3 trung gian. Đề dùng các URL Cloudinary trong [manifest audio](../backend/src/database/seeds/expanded-audio-manifest.json). Có thể bỏ qua thư mục trung gian khi đã xác nhận database nguồn dùng các URL đó. Nếu chưa chắc, giữ bản sao nguyên thư mục. Với database mới chưa có uploads, sang bước 7.

**Windows**, đóng gói uploads thực tế từ máy local:

```powershell
$media = Join-Path $env:TEMP 'aptimate-media.tar.gz'
tar -czf $media -C backend/uploads .
if ($LASTEXITCODE -ne 0) { throw 'Loi tao ban sao uploads' }
Get-FileHash -Algorithm SHA256 -LiteralPath $media
scp $media ("root@{0}:/root/aptimate-media.tar.gz" -f $vpsIp)
```

**VPS.** Chạy `sha256sum /root/aptimate-media.tar.gz` và đối chiếu với Windows. Khi khớp, giải nén vào volume mới. Nếu volume đã có dữ liệu, hãy sao lưu trước vì giải nén có thể ghi đè tệp cùng tên.

```bash
dc run --rm --no-deps -T backend sh -ec \
  'cd /app/uploads && tar -xzf - && find . -type f | wc -l' \
  < /root/aptimate-media.tar.gz
```

## 7. Khởi động website và kiểm tra HTTPS

**VPS.** Khởi động cả năm service:

```bash
dc up -d --wait --wait-timeout 180
dc ps
curl -sS -o /dev/null -w 'Giao dien: %{http_code}\n' https://aptimate.online/healthz
curl -sS -o /dev/null -w 'API va DB: %{http_code}\n' https://aptimate.online/api/v1/health/ready
```

Mong đợi HTTP `200` cho cả hai URL. Nếu tên miền mới trỏ, Caddy có thể cần thêm thời gian cấp chứng chỉ. Xem `dc logs --tail=80 proxy` nếu HTTPS chưa hoạt động. Volume `caddy_data` giữ trạng thái chứng chỉ qua các lần tạo lại container.

Từ trình duyệt Windows hoặc điện thoại, mở `https://aptimate.online`, đăng nhập, tải lại trang và mở một đề. Với đề Listening dùng URL công khai, phát thử một đoạn audio. `/healthz` do Nginx trả lời. `/api/v1/health/ready` kiểm tra kết nối database. Các tích hợp bên ngoài cần thử bằng chức năng tương ứng.

## 8. Thiết lập Cloudinary, email và AI

**VPS.** Mở `nano /etc/aptimate/integrations.env`. File trống trong lần đầu là bình thường. Mỗi dòng có dạng `TEN_BIEN=gia_tri`. Xem tên biến và giá trị mặc định trong [backend/.env.example](../backend/.env.example). Nếu triển khai từ cấu hình Windows đã dùng thử, chỉ chép các nhóm tích hợp mà VPS cần. Giữ nguyên giá trị production cho database, Redis, JWT và origin trong Compose.

**Thao tác với nano.** Nhấn Alt + / để tới cuối file, hoặc nhấn Esc, thả ra rồi nhấn /. Dán nhóm cấu hình vào dòng mới, sau đó nhấn **Ctrl + O → Enter → Ctrl + X**. Mỗi biến chỉ nên có một dòng để dễ xác định giá trị đang dùng. Mật khẩu SMTP và API key phải được giữ trong tài khoản quản trị, tránh đưa vào Git, ảnh chụp hoặc log hỗ trợ.

Sau mỗi lần sửa file, tạo lại riêng backend:

```bash
dc up -d --no-deps --force-recreate --wait backend &&
curl -sS -o /dev/null -w 'Backend: %{http_code}\n' https://aptimate.online/api/v1/health/ready
```

`restart` chỉ khởi động lại container cũ. `--force-recreate` nạp cấu hình mới. Các biến đặt trực tiếp trong khối `environment` của Compose có ưu tiên cao hơn `env_file`, gồm cả `PERSONALIZATION_WORKER_ENABLED`.

### 8.1. Cloudinary cho ảnh và audio

Điền `CLOUDINARY_ENABLED=true`, `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` và `CLOUDINARY_API_SECRET` từ cùng một tài khoản Cloudinary. Có thể mang theo `CLOUDINARY_FOLDER` và `CLOUDINARY_AVATAR_FOLDER` nếu nhóm có quy ước thư mục. Nạp lại backend, dùng tài khoản thử đổi ảnh đại diện và tải lại trang. Ảnh mới vẫn hiển thị xác nhận luồng upload hoạt động. Kiểm tra audio cũ và bài thu âm mới riêng biệt.

### 8.2. SMTP cho OTP và thông báo

Điền `SMTP_ENABLED=true`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD` và `SMTP_FROM`. Chọn địa chỉ gửi mà tài khoản SMTP được phép sử dụng. Nhóm dùng `smtp.gmail.com`, cổng `465` và `SMTP_SECURE=true` với thông tin xác thực SMTP của tài khoản gửi. Nếu dùng dịch vụ STARTTLS ở cổng 587, cấu hình port và secure theo nhà cung cấp. `localhost:1025` trong mẫu dành cho Mailpit khi chạy local.

Nạp lại backend, mở cửa sổ ẩn danh → **Quên mật khẩu** → nhập email của tài khoản thử đã tồn tại. Kiểm tra hộp thư và thư rác. Có thể dừng sau khi nhận OTP để giữ nguyên mật khẩu tài khoản.

### 8.3. Chấm Writing, Speaking và chatbot

| Chức năng | Cấu hình và điều kiện cần kiểm tra |
|---|---|
| Writing | Đặt `WRITING_AI_ENABLED=true`, `WRITING_AI_PROVIDER=gemini`, `GEMINI_API_KEY` và `WRITING_AI_MODEL` nếu cần chọn model. Bản hiện tại yêu cầu dự án Gemini Free đã xác nhận, `GEMINI_BILLING_TIER=FREE`, `GEMINI_FREE_PROJECT_CONFIRMED=true` và `GEMINI_PAID_PROJECT_CONFIRMED=false`. |
| Speaking | Đặt `SPEAKING_AI_ENABLED=true`, cấu hình `GROQ_API_KEY`, `GEMINI_API_KEY` và Cloudinary. Đối chiếu `GROQ_FREE_TIER_CONFIRMED`, `SPEAKING_ADULT_ONLY_CONFIRMED`, `SPEAKING_AI_PRICING_VERIFIED` cùng ngân sách và đơn giá trong mẫu với điều kiện sử dụng thực tế. Luồng này yêu cầu đối tượng người trưởng thành. Giữ mặc định `ffmpeg` và `ffprobe` để dùng binary Linux trong image. |
| Chatbot | Đặt `CHATBOT_ENABLED=true`, dùng khóa Gemini, `CHATBOT_MODEL` và `GEMINI_MAX_RPM` phù hợp với quota của dự án. |

Chỉ đặt các cờ xác nhận khi dự án và cách sử dụng đáp ứng điều kiện thực. Backend kiểm tra điều kiện ngay khi khởi động. Chi tiết nằm trong [cấu hình Writing](../backend/src/features/writing-assessment/writing-ai-config.service.ts) và [cấu hình Speaking](../backend/src/features/test-attempts/services/speaking-ai-config.service.ts).

Thử lần lượt một tin chatbot, một bài Writing mới và một bài Speaking có thu âm qua HTTPS. Đợi đến khi nhận kết quả chấm. Nếu chậm, phân biệt thời gian tải media với thời gian chờ worker, quota và phản hồi nhà cung cấp.

### 8.4. Azure Translator, cá nhân hóa và RAG

- **Tra từ:** đặt `AZURE_TRANSLATOR_ENABLED=true`, điền `AZURE_TRANSLATOR_KEY`, `AZURE_TRANSLATOR_REGION` và `AZURE_TRANSLATOR_ENDPOINT` theo tài nguyên Azure của nhóm. Tra một từ mới để giảm khả năng nhận lại kết quả đã cache.
- **Cá nhân hóa:** worker tạo kế hoạch theo quy tắc đã được bật trong Compose. Bật `PERSONALIZATION_AI_ENABLED=true` và chọn `PERSONALIZATION_PROVIDER` để thêm phần AI. Với Gemini, dùng khóa Gemini đã cấu hình. Với provider khác, đối chiếu khóa, model và endpoint tương ứng trong mẫu môi trường.
- **RAG:** bật `PERSONALIZATION_RAG_ENABLED=true` khi đã có dữ liệu và quyền dùng dịch vụ embedding. Bản dump từ PostgreSQL có mang theo vector hiện có. Với database mới, cần có đề đã xuất bản, tài liệu kiến thức và quy trình nhập/lập chỉ mục trong [README backend](../backend/README.md). Các script quản trị TypeScript chạy trong môi trường có source và devDependencies. Chỉ lập chỉ mục phần cần thiết sau khi kiểm tra dữ liệu để tránh dùng quota ngoài dự kiến.

Kiểm tra cờ mà container thực tế đã nhận, chỉ in trạng thái bật/tắt:

```bash
dc exec -T backend node -e '
for (const k of ["CLOUDINARY_ENABLED","SMTP_ENABLED","WRITING_AI_ENABLED","SPEAKING_AI_ENABLED",
  "CHATBOT_ENABLED","AZURE_TRANSLATOR_ENABLED","PERSONALIZATION_AI_ENABLED",
  "PERSONALIZATION_RAG_ENABLED","PERSONALIZATION_WORKER_ENABLED"])
  console.log(k, process.env[k] ?? "(chưa đặt)")'
```

Đếm vector bằng truy vấn chỉ đọc:

```bash
dc exec -T postgres psql -U aptimate -d aptimate -c "
  SELECT
    (SELECT count(*) FROM question_embeddings WHERE embedding IS NOT NULL) AS vector_cau_hoi,
    (SELECT count(*) FROM knowledge_chunks c
       JOIN knowledge_documents d ON d.id=c.document_id
       WHERE d.status='READY' AND d.access_scope='LEARNER'
         AND c.embedding IS NOT NULL) AS vector_tai_lieu_hoc_vien;"
```

Bản demo ban đầu có 2.428 vector câu hỏi và 251 vector tài liệu học viên. Dùng số của nguồn khi đối chiếu lần triển khai khác. Kiểm tra chức năng bằng tài khoản đã có lịch sử làm sai và mở gợi ý thực tế.

## 9. Kiểm tra Redis và nghiệm thu

Redis đã có `REDIS_ENABLED=true` và `REDIS_URL=redis://redis:6379` trong Compose. Dữ liệu học tập nằm ở PostgreSQL. Redis chỉ cache và có thể tạo lại sau khi khởi động.

```bash
dc ps redis
dc exec -T redis redis-cli ping
dc logs backend | grep -F 'Redis cache' | tail -5
```

Cần thấy Redis ở trạng thái `Up`, phản hồi `PONG` và dòng gần nhất `Redis cache connected`. Nếu service chưa chạy, dùng `dc up -d redis` rồi kiểm tra lại. Backend có cơ chế kết nối lại.

| Thử từ trình duyệt bên ngoài VPS | Dấu hiệu đạt |
|---|---|
| HTTPS và phiên đăng nhập | Chứng chỉ hợp lệ, tải lại trang vẫn đăng nhập |
| Reading / Listening | Mở đề, tự lưu, phát audio, nộp bài, xem lịch sử đúng tài khoản |
| Cloudinary / email | Ảnh mới còn sau khi tải lại, hộp thư thử nhận OTP |
| Writing / Speaking / chatbot | Có phản hồi chatbot, phát lại được bản thu và nhận kết quả chấm |
| Từ điển / cá nhân hóa / RAG | Tra được từ, mở được gợi ý cho người học có dữ liệu |
| Quản trị | Đăng nhập admin và thấy bộ đề đã khôi phục |

Khi các chức năng đã chọn đạt, gõ `exit` để đóng SSH. VPS tiếp tục phục vụ khi tắt laptop.

## 10. Sao lưu ngoài VPS và cập nhật

Một bộ khôi phục gồm mã nguồn đúng phiên bản, database, uploads và hai file cấu hình bí mật. Media lưu trên Cloudinary thuộc tài khoản Cloudinary. Bản dump database chỉ giữ URL và metadata của các media đó.

**VPS.** Để database và uploads nhất quán, chọn thời gian ít truy cập và tạm dừng tác vụ ghi. Ví dụ dưới đây dành cho stack có một backend. API sẽ gián đoạn trong lúc sao lưu. Hàm `dc` phải được khai báo như ở bước 4. Lệnh sẽ thử khởi động lại backend khi kết thúc, kể cả khi việc tạo bản sao gặp lỗi.

```bash
(
  set -eu
  umask 077
  dir="/root/aptimate-backup-$(date +%Y%m%d-%H%M%S)"
  mkdir "$dir"
  dc stop backend
  trap 'dc up -d --wait backend' EXIT
  dc exec -T postgres pg_dump -U aptimate -d aptimate -Fc --no-owner --no-acl > "$dir/aptimate.dump"
  dc exec -T postgres pg_restore -l < "$dir/aptimate.dump" > /dev/null
  dc run --rm --no-deps -T backend tar -czf - -C /app/uploads . > "$dir/uploads.tar.gz"
  tar -tzf "$dir/uploads.tar.gz" > /dev/null
  (cd "$dir" && sha256sum aptimate.dump uploads.tar.gz > SHA256SUMS)
  printf 'Thư mục cần tải về: %s\n' "$dir"
)
```

**Windows.** Nhập tên thư mục mà VPS vừa in, ví dụ `aptimate-backup-20261128-190000`:

```powershell
$backupName = Read-Host 'Ten thu muc aptimate-backup-... tren VPS'
$destination = Join-Path $env:USERPROFILE 'AptiMate-backups'
New-Item -ItemType Directory -Force $destination | Out-Null
scp -r ("root@{0}:/root/{1}" -f $vpsIp, $backupName) $destination
```

Lưu riêng `/opt/aptimate/.env` và `/etc/aptimate/integrations.env` trong nơi bảo quản secret của nhóm. Đối chiếu hai checksum đã tải với `SHA256SUMS`. Thử phục hồi trên VPS hoặc database trống bằng bước 5A, khôi phục uploads theo 6.2 (đổi tên archive phù hợp) và đặt lại đúng file cấu hình. Với VPS thuê ngắn hạn, lấy một bản sao cuối trước khi dịch vụ hết hạn.

**Khi cập nhật mã nguồn:** giữ lại release đang chạy và sao lưu dữ liệu. Chuyển release mới như bước 4. Nếu có tệp đổi tên hoặc bị xóa, giải nén bản mới vào thư mục sạch rồi dùng cùng file secret, project `aptimate-prod` và các volume cũ. Nếu đổi thư mục triển khai, cập nhật đường dẫn tuyệt đối trong hàm `dc` trước khi build. Build image, kiểm tra migration theo bước 6 và sắp xếp thời gian dừng tác vụ ghi nếu schema thay đổi. Chạy `dc up -d --wait`, thử lại HTTPS và luồng nghiệp vụ liên quan. Trước khi quay về image cũ, kiểm tra schema còn tương thích. Phục hồi database cũ sẽ bỏ các thay đổi sau thời điểm sao lưu.

## 11. Tra lỗi nhanh

| Triệu chứng | Việc cần kiểm tra |
|---|---|
| PowerShell hiện `>>` sau khi dán sai lệnh | Nhấn Ctrl+C để về dấu nhắc, chọn đúng cửa sổ Windows hoặc VPS rồi dán nguyên khối. |
| `dc: command not found` | Khai báo lại hàm `dc` ở cuối bước 4 trong phiên SSH hiện tại. |
| Lỗi build hoặc `npm ci` | Kiểm tra đủ hai lockfile, kết nối Internet và `df -h /`. Xem dòng lỗi đầu tiên bằng `dc --progress plain build backend` hoặc `dc --progress plain build frontend`. |
| Compose báo thiếu biến | Kiểm tra `/opt/aptimate/.env`, vị trí đang đứng và dùng `dc config --quiet` để xác thực mà không in secret. |
| Backend unhealthy / khởi động lặp | Xem `dc ps -a`, `dc logs --tail=80 backend postgres`. Kiểm tra migration, database URL và nhóm biến vừa bật. |
| Lỗi chứng chỉ / HTTP 502 | Kiểm tra DNS A/AAAA, firewall 80/443, `dc ps` và `dc logs --tail=80 proxy frontend backend`. |
| API healthy nhưng OTP hoặc AI chưa hoạt động | Thử đúng một tác vụ. Kiểm tra env sau khi recreate, quyền tài khoản, quota hoặc SMTP. Che secret trước khi chia sẻ log. |
| Đề có nhưng media lỗi | Thử mở URL media cụ thể. Kiểm tra tài khoản Cloudinary hoặc tệp thật trong đúng volume uploads. |
| RAG thiếu gợi ý | Kiểm tra số vector, dữ liệu xuất bản và lịch sử học viên ở mục 8.4 trước khi tạo embedding mới. |

Dùng `dc stop` khi muốn dừng tạm thời và `dc up -d --wait` để chạy lại. **`down -v` xóa named volumes**, bao gồm PostgreSQL, uploads và dữ liệu chứng chỉ. Giữ các volume khi cập nhật hệ thống.
