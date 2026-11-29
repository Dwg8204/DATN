# Phát hành AptiMate từ develop

Pull request vào `develop` chạy hai job `frontend` và `backend`. Push hoặc merge vào `develop` chạy lại CI cho commit thật, build image `linux/amd64` trên GitHub rồi đẩy cả hai lên GHCR. Tag là SHA đầy đủ. VPS pull theo **digest** được ghi trong phần Summary của workflow. Job deploy chỉ chạy sau khi cả hai image đã xuất bản thành công và biến `PRODUCTION_CD_ENABLED` ở cấp repository bằng `true`.

## 1. Đưa CI vào sử dụng

1. Mở pull request của nhánh CI/CD, đặt base là `develop`. Trong tab **Checks**, xem test frontend, backend và migration trên PostgreSQL/pgvector tạm. CI dùng Node 22, không dùng các khóa SMTP/AI thật.
2. Kiểm tra `develop` có đầy đủ code đang chạy trên VPS. Sao lưu database, uploads và giữ hai file secret theo [hướng dẫn VPS](HUONG_DAN_DEPLOY_VPS.md). Tạo Git tag cho commit đã đối chiếu nếu xác định được. Việc lưu image thực tế ở lần deploy đầu vẫn cần thiết vì bản thủ công có thể chứa thay đổi ngoài Git.
3. Trong Settings → Rules → Rulesets tạo quy tắc cho `develop`, yêu cầu PR và hai status check `frontend` / `backend` theo tên hiện lên sau lần chạy đầu. Hạn chế người có quyền sửa workflow, merge hoặc ghi vào nhánh phát hành.
4. Merge PR khi CI xanh. Ban đầu để trống `PRODUCTION_CD_ENABLED`. Workflow **Release develop** sẽ chạy CI và publish để kiểm tra quyền GHCR trước. Xem hai digest trong Summary. Hai package tương ứng repo này là `ghcr.io/dwg8204/datn-backend` và `ghcr.io/dwg8204/datn-frontend`. Giữ package private nếu repo chứa mã riêng. Nếu GitHub từ chối publish, kiểm tra chính sách Actions của tổ chức và quyền Actions của repository trên hai package.

## 2. Chuẩn bị VPS hiện có một lần

Máy cần Docker Compose có hỗ trợ `!reset` (bản 2.40.3 đang dùng đáp ứng), Bash, `flock`, curl và openssh-server. Giữ đường dẫn `/opt/aptimate/compose.prod.yaml`, `/opt/aptimate/.env` và `/etc/aptimate/integrations.env`. Project cũ phải mang tên `aptimate-prod`, có frontend/backend đang chạy, database healthy, ổ đĩa đủ cho hai phiên bản image và bản dump. Stack vẫn dùng đúng volume database/uploads/TLS hiện tại.

```bash
cd /opt/aptimate
docker compose -p aptimate-prod -f compose.prod.yaml ps
df -h /opt/aptimate
command -v flock
```

Dùng tài khoản SSH triển khai có quyền gọi Docker và đọc hai file cấu hình, ghi vào `/opt/aptimate/releases`. Quyền điều khiển Docker tương đương quyền quản trị máy. Dùng khóa riêng cho workflow và chỉ cấp quyền secrets cho nhánh `develop`. Với quyền `700/600` của bộ cài hiện tại, tài khoản chạy deploy phải có quyền tương ứng; không mở quyền đọc secret cho mọi user.

**Registry private.** Trong phiên SSH của **chính tài khoản chạy deploy**, đăng nhập GHCR với thông tin chỉ có quyền đọc package. GitHub hỗ trợ PAT classic có `read:packages` và tài khoản có quyền đọc hai package. Lấy ref nguyên dạng từ Summary rồi thử `docker pull` cho cả hai. Mật khẩu JWT, database, AI và email tiếp tục ở VPS.

```bash
read -rp 'GitHub username: ' ghuser
read -rsp 'Token doc package: ' ghtoken
printf '\n'
printf '%s' "$ghtoken" | docker login ghcr.io --username "$ghuser" --password-stdin
unset ghtoken
```

**SSH cho runner.** Tạo một cặp khóa ED25519 dành riêng cho deploy ở máy quản trị bằng `ssh-keygen -t ed25519 -f aptimate-actions` trong thư mục riêng ngoài repo. Để workflow kết nối tự động, dùng key không yêu cầu nhập passphrase. Thêm **dòng public** trong `aptimate-actions.pub` vào `~/.ssh/authorized_keys` của tài khoản deploy trên VPS, có thể thêm tiền tố `restrict ` để tắt forwarding và PTY. File private đưa vào GitHub Environment Secret; giữ bản còn lại ở nơi quản lý khóa của nhóm. Không dùng mật khẩu root cho workflow.

Từ console đã xác thực của nhà cung cấp, lấy public host key qua `cat /etc/ssh/ssh_host_ed25519_key.pub` và fingerprint qua `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub`. Giá trị known_hosts có dạng `host-hoac-IP ssh-ed25519 AAAA...`. Với port khác 22, dùng `[host-hoac-IP]:port ssh-ed25519 AAAA...`. Host phải khớp giá trị `DEPLOY_HOST`.

## 3. Cấu hình GitHub

Tạo **Settings → Environments → production**, giới hạn deployment branch là `develop`. Thêm các mục sau. Các giá trị bí mật được điền trực tiếp vào GitHub, không gửi qua chat.

| Phạm vi | Tên | Giá trị |
|---|---|---|
| Environment secret | `DEPLOY_HOST` | IP hoặc hostname SSH của VPS |
| Environment secret | `DEPLOY_USER` | Tài khoản SSH vừa cấu hình |
| Environment secret | `DEPLOY_SSH_KEY` | Toàn bộ private key nhiều dòng, bao gồm BEGIN/END |
| Environment secret | `DEPLOY_KNOWN_HOSTS` | Dòng known_hosts đã đối chiếu |
| Environment variable | `DEPLOY_PORT` | Mặc định 22 |
| Repository variable | `PRODUCTION_CD_ENABLED` | Đặt `true` khi sẵn sàng chuyển production |
| Environment variable | `MIGRATION_APPROVED_SHA` | Để trống; chỉ điền SHA đầy đủ của đợt có migration đã duyệt |

## 4. Chuyển từ bản build thủ công

Chọn thời điểm ít người làm bài. Sau khi đã xuất bản thử thành công, bật `PRODUCTION_CD_ENABLED`. Chạy **Release develop → Run workflow**, chọn branch `develop`, operation `deploy`. GitHub hiển thị nút chạy thủ công khi workflow đã có trên nhánh mặc định. Nếu nhánh mặc định khác `develop` và chưa có workflow trên đó, dùng lần push tiếp theo vào `develop` (hoặc commit rỗng qua quy trình của nhóm). Lần đầu, có thể thêm required reviewer cho environment production để chọn thời điểm bật máy. Các lần sau push vào `develop` sẽ tự chạy.

Script ghi hai image ID đang chạy vào `/opt/aptimate/releases/baseline.*` bằng các tag cục bộ, rồi pull hai digest mới. Mỗi release lưu Compose gốc, overlay, digest và script cùng phiên bản. Symlink `current` chỉ chuyển sau khi hai container dùng đúng image ID và cả hai URL sức khỏe trả HTTP thành công. `previous` lưu bản trước đó. Có khóa phía host và concurrency trên GitHub để tránh hai lần deploy cùng sửa stack.

Đối chiếu tab Actions, chạy thử đăng nhập, Listening và một luồng làm bài. VPS chỉ chạy một backend nên có thể gián đoạn ngắn lúc tạo lại container. GitHub runner kiểm tra lại HTTPS từ bên ngoài; nếu bước này thất bại sau khi máy chủ đã chuyển release, kiểm tra DNS/mạng trước khi quyết định rollback.

**Từ lúc đã dùng CD**, khi cần chạy lại backend sau khi sửa integrations.env, dùng Compose của release hiện hành. Ví dụ trên VPS:

```bash
cd /opt/aptimate
active=$(readlink -e releases/current)
set -a
source "$active/images.env"
set +a
dc() {
  docker compose -p aptimate-prod --project-directory /opt/aptimate --env-file /opt/aptimate/.env \
    -f "$active/compose.prod.yaml" -f "$active/compose.release.yaml" "$@"
}
dc ps
dc up -d --no-build --no-deps --force-recreate --wait backend
```

Đọc lại `current` sau mỗi release khi dùng phiên shell lâu. Giữ các image baseline/previous và bản sao lưu. Theo dõi `df -h` trước khi dọn release cũ. Dùng `down -v` sẽ xóa dữ liệu.

## 5. Migration và khôi phục

- Không có migration mới: deploy tự động. Nếu update container hoặc kiểm tra HTTPS tại VPS thất bại, script thử khôi phục release trước và báo job đỏ.
- Có migration mới: job liệt kê migration và dừng trước khi ghi. Kiểm tra migration tương thích khi **backend cũ vẫn đang chạy**, duyệt SHA bằng `MIGRATION_APPROVED_SHA` rồi chạy lại job thất bại. VPS dùng `pg_dump` và đọc thử mục lục trước khi chạy migration từ image mới. Với thay đổi phá tương thích, dùng hai release mở rộng/thu hẹp schema hoặc tổ chức bảo trì riêng. Không duyệt vào luồng tự động khi backend cũ không thể chạy với schema mới.
- Nếu migration bị gián đoạn hoặc healthcheck sau migration lỗi: `releases/migration-in-progress` ghi thư mục bản đang xử lý, gồm `before-migration.dump`. Giữ marker, so sánh `migration:show` và dữ liệu, ưu tiên sửa tiến hoặc phục hồi theo kế hoạch. Chỉ gỡ marker sau khi đã xác nhận schema, cặp image đang chạy và con trỏ release nhất quán. Script không tự phục hồi dump vì có thể làm mất bài mới.
- Rollback bản gần nhất khi schema tương thích: chọn **Run workflow → develop → rollback**, hoặc SSH chạy `bash /opt/aptimate/releases/current/deploy.sh rollback`. Lệnh dùng image và Compose trước đó, kiểm tra lại health và chặn rollback tự động qua release vừa thay schema. Một lần rollback thành công tiêu thụ con trỏ previous để tránh bấm lặp. Nếu package đã bị xóa và image không còn trên VPS, cần khôi phục từ bản lưu trước.
- Nếu lần deploy đầu thất bại, xem job và `docker ps -a`. Hai tag baseline đã giữ image thủ công. Khi cần tra lỗi, kiểm tra log ngay trên host để giữ secret ngoài GitHub Actions.

**Tiêu chí bàn giao:** PR lỗi bị chặn; PR đạt đủ hai check; một commit trên develop có hai digest; hai container production dùng đúng image; HTTPS ngoài VPS trả 200; PostgreSQL vẫn có dữ liệu, và operator đã diễn tập rollback ở thời điểm phù hợp.
