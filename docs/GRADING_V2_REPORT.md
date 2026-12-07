# GĐ4 · Tầng phụ và khóa phiên bản chấm Writing, Speaking

Ngày 07/12/2026. Bản khóa `productive-grading-v2.0.0`. Phạm vi nghiệm thu đợt này là hồi quy offline theo mục 4.3. Bộ đối chứng và việc chấm tay chờ yêu cầu riêng.

## Kết quả tầng phụ

| Nhóm | Dữ liệu | Kết quả khi phát lại nhận định cố định |
|---|---|---|
| Mốc trên | 8 Part lấy câu hỏi và bài mẫu trực tiếp từ hai đề seed Writing và Speaking của dự án | Cả 8 đạt ngưỡng kiểm tra. W1 đạt 3/3. Bảy Part còn lại có cờ rà soát ngữ pháp, nên điểm mốc chỉ là tạm tính. |
| Thang viết lại | 3 bản W3 cùng giữ các ý chơi cầu lông, hoạt động tập thể và dã ngoại | A2 đạt 2/5, B1 đạt 3/5, B2 đạt 4/5. |
| Bài bẫy Writing | Ghép câu mẫu, chép đề, né đề, A2 rất dài, sai văn phong email | Ba ca đầu đạt 0 điểm, bài dài đạt 2/6, sai văn phong đạt 3/6. Kiểm tra cả trần và mã lỗi. |
| Bài bẫy Speaking | S3 thiếu so sánh, S4 chỉ kể chuyện cá nhân, S2 không tả ảnh | Cả ba đạt 3 điểm. S4 dùng thang /6, S2 và S3 dùng thang /5. |

Mỗi ca được chạy ba lần qua bộ đo và luật chấm của backend. **57/57 lượt đạt kỳ vọng; 19/19 ca cho điểm lặp lại như nhau.** Đầu vào tầng nhận xét được cố định; các nhận định ngữ nghĩa như thiếu so sánh được đưa vào test. Phép thử kiểm tra cách máy chủ xử lý những nhận định đó. Khả năng Gemini tự phát hiện lỗi, độ ổn định qua ba lượt suy luận độc lập, chất lượng phát âm và độ trôi chảy chưa được đo. Số request Gemini và Groq thực tế bằng 0.

Hai nguồn đề dành riêng cho tầng phụ là `aptimate-sample-tests-v1:WRITING:EXAM:full` và `aptimate-sample-tests-v1:SPEAKING:EXAM:full`, cùng các bản Practice dùng chung nội dung. Danh mục ghi nguồn, Part, đề, đáp án và URL ảnh tương ứng. Giữ riêng các nội dung này khi chọn đề đối chứng sau này.

## Phiên bản đã khóa

| Thành phần | Phiên bản |
|---|---|
| Prompt Writing | `writing-prompt-v6-evidence-gated` |
| Rubric Speaking | `speaking-rubric-v8-evidence-gated` |
| Bộ mã lỗi | `issue-taxonomy-v1` |
| Đặc tả task | `aptis-task-specs-v1` |
| Quy đổi điểm | `aptis-productive-scale-v1` |

Manifest `backend/resources/productive-evidence/grading-v2.lock.json` lưu SHA-256 của 36 file và của toàn bộ danh mục tầng phụ sau khi lấy dữ liệu seed. CI kiểm tra nội dung các file, tên phiên bản thực tế và danh mục đề. Khi manifest trên một pull request khác bản ở nhánh đích, bước kiểm tra yêu cầu mã release mới. Kết quả Writing v6 và Speaking v8 mới lưu mã release trong metadata hoặc trường Speaking. Lịch sử đã lưu giữ nguyên.

BNC dùng bản local hiện có, gồm 56.785 mục, K1–K14 theo họ từ và K15–K20 theo từ đầu mục. Backend kiểm SHA-256 trước khi nạp BNC. Với môi trường thiếu file, cơ chế hiện tại đánh dấu dữ kiện từ vựng chưa có. Model thực tế vẫn được ghi riêng theo lượt chấm; manifest không cố định dịch vụ model bên ngoài.

## Chạy lại từ thư mục backend

```powershell
node -r ts-node/register scripts/grading-secondary.ts offline
node -r ts-node/register scripts/grading-secondary.ts cases
node node_modules/jest/bin/jest.js --runInBand productive-evidence writing-assessment speaking aptis-productive-scale
```

Lệnh `offline` xuất điểm, mã lỗi và cờ rà soát cho từng ca. Lệnh `cases` xuất danh mục. Lệnh `evaluate <results.json>` đọc kết quả có sẵn từ đĩa và trả mã thoát khác 0 khi kết quả thiếu, trùng, sai phiên bản hoặc không đạt kỳ vọng. File nhập chứa `release` và mảng `trials`. Mỗi dòng có `id` theo danh mục, `run` từ 1 đến 3, `score` nguyên và `issues` là danh sách mã. Bộ kiểm tra yêu cầu thứ tự điểm A2 < B1 < B2 và ít nhất 95% ca có khoảng cách điểm tối đa 1 giữa ba lượt.

## Kiểm tra đã chạy

- Jest đạt **407/407 test trong 28 suite**, gồm tầng phụ, khóa phiên bản, Writing, Speaking, bộ đo dẫn chứng và quy đổi điểm.
- TypeScript đạt với cả cấu hình backend đầy đủ và cấu hình build. ESLint đạt cho thư mục test tầng phụ và khai báo release.
- Đã thử bộ kiểm tra thay đổi manifest với ba tình huống. Nó chấp nhận bản giữ nguyên, từ chối đổi nội dung cùng mã release và chấp nhận đổi nội dung với mã release mới.

Các chỉ số so với người chấm, QWK, precision/recall của model và độ trễ p95 chưa có số liệu ở giai đoạn này.
