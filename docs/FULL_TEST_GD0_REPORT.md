# Full Test — nghiệm thu GĐ0, 30/11/2026

Nền kiểm kê: develop tại d6ba7e7. Nhánh feature/aptis-full-test. Kiểm kê DB aptimate trong container PostgreSQL của dự án local; không ngoại suy sang production. Dùng giao dịch BEGIN READ ONLY và ROLLBACK. Không áp migration, không sửa dữ liệu, không gọi AI.

## 1. Kết quả kho đề

| Hợp phần | EXAM hợp lệ | PRACTICE hợp lệ | max_score của lượt FULL_SKILL đã nộp | Số lượt EXAM / PRACTICE đã nộp |
|---|---:|---:|---|---:|
| Grammar & Vocabulary | 7 | 5 | 50 | 12 / 1 |
| Reading | 5 | 5 | 29 | 5 / 2 |
| Listening | 5 | 5 | 50 | 5 / 1 |
| Writing | 6 | 6 | NULL | 10 / 1 |
| Speaking | 5 | 5 | 50 | 5 / 0 |
| Tổng | 28 | 26 | — | 37 / 5 |

Đủ nguồn cho cả hai chế độ và mỗi kỹ năng. Ma trận đếm đề, không phải bộ năm hợp phần đã xuất bản. Lọc theo SQL dưới đây rồi gọi đúng assertPublishable của từng kỹ năng và AssessmentPaperFactory.build trên snapshot đã ghim, kiểm tra mode full. 54/54 ứng viên vượt kiểm tra. Đây là kiểm tra cấu trúc và tham chiếu media; chưa thử tải từng tài nguyên từ CDN. Bộ lọc bổ sung loại cả họ đề placement cũng cho cùng số lượng ở cả mười ô.

~~~sql
SELECT t.component, t.purpose, s.snapshot
FROM tests t JOIN test_snapshots s
  ON s.id=t.published_snapshot_id AND s.test_id=t.id
WHERE t.status='PUBLISHED' AND t.archived_at IS NULL AND t.scope='FULL_SKILL'
  AND NOT t.is_placement AND s.schema_version=1;

SELECT component, purpose, max_score, count(*)
FROM test_attempts WHERE scope='FULL_SKILL' AND status='SUBMITTED'
GROUP BY component, purpose, max_score ORDER BY component, purpose;
~~~

## 2. Dữ liệu lịch sử và hệ quả cho GĐ0.5

- Trên toàn bảng test_attempts có 0 dòng estimated_cefr bằng C, C1 hoặc C2. Trong JSON result có 0 dòng có khóa estimatedCefr ở bất kỳ độ sâu nào bằng C. Giữ test tương thích bằng fixture C; số 0 ở local không chứng minh production không có dữ liệu cũ.
- Reading thực tế chấm thô trên 29; trước khi áp ngưỡng band /50 cần quy đổi và kiểm thử biên theo L.4. 11 lượt Writing chưa có mẫu số, không thể tính /200 từ các bản ghi này. Speaking đã có mẫu số 50 ở 5 lượt EXAM; mẫu số không chứng minh lần chấm đó dùng policy mới. Phân biệt điểm legacy với revision sau nâng cấp.
- Core có 3 học viên STUDENT có lượt EXAM, FULL_SKILL, SUBMITTED, method OBJECTIVE và điểm hợp lệ. Cỡ mẫu sau chọn lượt gần nhất mỗi người vẫn là 3/30. Chưa đủ điều kiện nâng band theo Core. Giữ trạng thái thiếu mẫu và đóng băng mẫu tham chiếu khi chốt kết quả ở giai đoạn sau.

## 3. Trigger đối chiếu trực tiếp với pg_trigger

| Bảng | Trigger thực tế | Hành động ở M2 |
|---|---|---|
| tests | enqueue_topic_test | Bỏ qua bộ FULL_TEST ở nhánh tests; hàm này còn được dùng trên questions. |
| tests | enqueue_question_embedding | Bỏ qua bộ để tránh tạo job embedding rỗng. |
| test_attempts | enqueue_topic_evidence | Loại cha, giữ bằng chứng từ con. |
| test_attempts | enqueue_learner_errors | Loại cha, giữ revision và xử lý lỗi của con. |
| test_snapshots | capture_topic_snapshot | Giữ và kiểm thử snapshot bộ tạo 0 liên kết câu hỏi. |
| test_attempts | mark_full_test_dirty (đề xuất, chưa tồn tại) | Khi con thay đổi kết quả/revision, đánh dấu cha cần tính lại theo E.4, tránh vòng lặp trigger. |

## 4. Hướng xử lý cho các vị trí SQL trong danh mục bên dưới

| Nhóm | Xử lý và điều kiện nghiệm thu |
|---|---|
| Start/resume, states, cleanup, abandon | Truy vấn bài riêng phải phân biệt con có full_test_attempt_id. Hai DELETE practice và cleanup quá hạn không được thu hồi con của phiên Full Test. Test mở đồng thời Reading độc lập và cùng snapshot trong phiên. |
| Catalog, CRUD và snapshot | Kiểm tra cả liệt kê, đếm, publish, archive, cache key, placement và quyền đọc. Điều kiện JOIN snapshot chỉ loại được cha tự tạo có snapshot NULL; cha PRESET vẫn join được. |
| Dashboard, lịch sử, cache, chatbot | Đếm bài theo lượt con đã nộp và bài độc lập. Loại cha ở truy vấn cũ; truy vấn Full Test mới trả cha theo đúng bộ lọc. Kiểm thử phân trang, số lượng, timestamp invalidation và quyền theo student_id. |
| Cá nhân hóa, báo cáo, chủ đề, lỗi, worker chấm | Giữ con đúng skill, bỏ cha khi tính năng lực, tiến độ và xếp job chấm kỹ năng. Truy vấn khóa chính cũng cần kiểm tra hợp đồng component/purpose/ownership trước khi trả paper, đáp án hoặc cho ghi. |
| Quản trị, maintenance và SQL ghi | Phân biệt thao tác có chủ ý trên bộ/cha với sửa đề/attempt kỹ năng; kiểm tra transaction, cascade và thống kê quản trị. Các truy vấn chỉ dùng trong migration cũ không sửa hồi tố. |

Fixture nghiệm thu giai đoạn sau: Reading độc lập đã nộp + cha EXAM đủ năm con đã nộp + cha PRACTICE có hai con đã nộp → 8 bài đã nộp theo quy tắc J.3, 2 phiên tổng hợp trong bộ lọc phiên. Không cộng cha vào số bài hay điểm trung bình. Xác minh tách hai chế độ, placement và lịch sử trước migration.

## 5. Quyết định sản phẩm đã chốt theo J

FULL TEST/BÀI TỔNG HỢP có dropdown Tổng quan, Luyện tập, Thi thử. Hai purpose × ba nguồn; không thêm bảng. Bộ dùng tests, phiên dùng test_attempts cha, năm con nối bằng FK. Core → Đọc → Nghe → Viết → Nói mặc định; admin đổi được thứ tự bộ có sẵn. Chuyển tiếp thi 60 giây; luyện hạn 7 ngày và phục hồi theo phần. Mobile gom kỹ năng vào sheet. V1 có bình luận và gợi ý lộ trình. Band tổng trung bình bốn bậc, nửa làm tròn lên, trên B2 hiển thị C. Ẩn CEFR tổng khi dùng gợi ý. L.4 quy định SEM và Core reference N≥30, M quy định điểm Writing/Speaking nội bộ /50. Bước tiếp theo sau nghiệm thu là nhánh riêng cho GĐ0.5; chưa có thay đổi logic chấm hay schema trong GĐ0.

## Phụ lục — vị trí truy vấn trên baseline

Các mục sau ghi file và số dòng cho từng tham chiếu trực tiếp FROM/JOIN/UPDATE/INTO tới hai bảng trong mã backend chạy ứng dụng, bao gồm truy vấn ghi và truy vấn nhiều dòng. Với SQL xây dựng động, phải kiểm tra cả lệnh gọi và đoạn điều kiện ghép vào khi triển khai. Danh mục là mốc để đối chiếu diff và fixture; riêng file kiểm thử/migration không thuộc danh sách runtime.

### test_attempts

- `backend/src/features/admin-dashboard/repositories/admin-dashboard.repository.ts` — 21, 23, 38, 69
- `backend/src/features/ai-shared/ability-profile.repository.ts` — 13
- `backend/src/features/chatbot/chatbot.context.ts` — 28, 91
- `backend/src/features/grammar-tests/repositories/grammar-tests.repository.ts` — 103, 153
- `backend/src/features/listening-tests/repositories/listening-tests.repository.ts` — 99
- `backend/src/features/personalization/repositories/plan-progress.repository.ts` — 61
- `backend/src/features/personalization/repositories/study-plans.repository.ts` — 96
- `backend/src/features/personalization/services/comments.service.ts` — 41, 44, 71
- `backend/src/features/personalization/services/error-patterns.service.ts` — 67
- `backend/src/features/personalization/services/goals.service.ts` — 66
- `backend/src/features/personalization/services/mistake-explanation.service.ts` — 62, 136, 370
- `backend/src/features/personalization/services/mistake-source.service.ts` — 42
- `backend/src/features/personalization/services/plan-candidates.service.ts` — 51, 153
- `backend/src/features/personalization/services/plan.service.ts` — 316, 490, 619
- `backend/src/features/personalization/services/report-jobs.service.ts` — 179
- `backend/src/features/personalization/services/retrieval-candidates.service.ts` — 46
- `backend/src/features/personalization/services/snapshot.service.ts` — 79, 80, 84, 85, 90
- `backend/src/features/reading-tests/repositories/reading-tests.repository.ts` — 34
- `backend/src/features/reading/repositories/reading-attempts.repository.ts` — 43, 66, 105
- `backend/src/features/reference-assessment/reference-assessment.service.ts` — 51, 83, 102
- `backend/src/features/retrieval/learner-errors.worker.ts` — 60
- `backend/src/features/speaking-tests/repositories/speaking-tests.repository.ts` — 99
- `backend/src/features/test-attempts/repositories/speaking-grading.repository.ts` — 17, 34, 38, 50, 63, 110, 127
- `backend/src/features/test-attempts/repositories/test-attempts.repository.ts` — 47, 55, 63, 81, 87, 104, 111, 128, 165, 170, 182, 193, 204
- `backend/src/features/test-attempts/services/practice-attempts.service.ts` — 49, 57, 72, 136, 154
- `backend/src/features/test-attempts/services/test-attempts.service.ts` — 71, 136
- `backend/src/features/topics/topic-evidence.ts` — 26, 48, 115
- `backend/src/features/topics/topics.service.ts` — 114, 388
- `backend/src/features/writing-assessment/repositories/writing-grading-jobs.repository.ts` — 66, 84, 98, 109, 117, 127, 151, 173, 180, 194
- `backend/src/features/writing-tests/repositories/writing-tests.repository.ts` — 74, 118


### tests

- `backend/src/common/tests/test-creation.ts` — 19
- `backend/src/features/admin-dashboard/repositories/admin-dashboard.repository.ts` — 59
- `backend/src/features/ai-shared/placement.ts` — 14, 23
- `backend/src/features/grammar-tests/repositories/grammar-tests.repository.ts` — 95, 109, 146, 160, 176, 190, 207, 227, 270, 285, 434
- `backend/src/features/listening-tests/repositories/listening-tests.repository.ts` — 85, 100, 141, 154, 177, 197, 202, 222, 230, 244, 258, 263
- `backend/src/features/personalization/controllers/admin-placement.controller.ts` — 46, 64
- `backend/src/features/personalization/repositories/study-plans.repository.ts` — 111
- `backend/src/features/personalization/services/plan-candidates.service.ts` — 52, 154, 163
- `backend/src/features/personalization/services/plan.service.ts` — 501, 514
- `backend/src/features/personalization/services/report-jobs.service.ts` — 272
- `backend/src/features/reading-tests/repositories/reading-tests.repository.ts` — 31, 35, 54, 61, 73, 88, 92, 105, 113, 123, 125
- `backend/src/features/reading/repositories/reading-tests.repository.ts` — 76, 83, 95, 105, 117, 161, 201
- `backend/src/features/retrieval/admin-rag.service.ts` — 19, 51, 115, 135
- `backend/src/features/retrieval/question-embedding.worker.ts` — 66
- `backend/src/features/retrieval/question-search.service.ts` — 45
- `backend/src/features/speaking-tests/repositories/speaking-tests.repository.ts` — 85, 100, 141, 154, 177, 197, 202, 222, 230, 244, 258, 263
- `backend/src/features/test-attempts/repositories/test-attempts.repository.ts` — 40
- `backend/src/features/topics/topics.service.ts` — 16, 30, 41, 79, 129, 184, 398
- `backend/src/features/topics/topics.worker.ts` — 85
- `backend/src/features/writing-tests/repositories/writing-tests.repository.ts` — 68, 79, 111, 125, 139, 146, 159, 179, 214, 228, 339
