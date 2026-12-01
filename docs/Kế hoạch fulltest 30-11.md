# Kế hoạch Full Test (Bài tổng hợp Aptis General): bản 30/11

Ngày lập: 30/11/2026. Căn cứ: nhánh `develop` tại `d6ba7e7` và bản `KE_HOACH_FULL_TEST_APTIS_GENERAL.md` (29/11). Bản này chỉ là kế hoạch, chưa code.

Bản này thay bản 29/11. Phần A tóm tắt các góp ý và lý do sửa. Từ phần B trở đi là kế hoạch đầy đủ để duyệt.

---

## A. Góp ý cho bản 29/11

| # | Vấn đề trong bản 29/11 | Kiểm chứng trong code | Sửa trong bản này |
|---|---|---|---|
| 1 | Thêm 2 bảng `full_test_sets` và `full_test_sessions`. | `tests` đã có sẵn các thứ bảng `full_test_sets` định làm lại: version, DRAFT/PUBLISHED/ARCHIVED, `published_snapshot_id`, cover, `created_by/updated_by`, audit, index catalog, cache Redis, màn quản lý đề. `test_attempts` cũng đã có đủ các thứ một "phiên" cần: `status`, `grading_status`, `score/max_score`, `estimated_cefr`, `result` JSONB, `started_at/submitted_at/completed_at`, `assessment_revision`. `attempt_progress.progress` JSONB và `revision` dùng được cho trạng thái điều phối. | **Không thêm bảng.** Bộ đề có sẵn là một dòng `tests` với `component='FULL_TEST'`. Phiên thi là một dòng **cha** trong `test_attempts` (`component='FULL_TEST'`). 5 lượt kỹ năng là **lượt con** nối về cha qua một cột FK mới. Chi tiết ở mục E. |
| 2 | Bản 29/11 cho rằng gán FULL_TEST vào enum kỹ năng sẽ tạo "đề giả" trong bộ chấm, báo cáo, placement. | Placement lọc `is_placement`. Bộ chấm chạy theo attempt con, mỗi con có `component` thật. Báo cáo và dashboard đều lọc `component`/`scope='FULL_SKILL'` hoặc `GROUP BY component`. Điểm rủi ro thật là khoảng 60 truy vấn `FROM test_attempts` và 5 trigger. Đây là việc có thể liệt kê và kiểm thử được. | Giữ enum FULL_TEST, kèm CHECK và quy tắc rà truy vấn, trigger (mục E.4, E.5). Lợi ích là **mọi màn có bộ lọc kỹ năng tự có thêm giá trị "Full Test"**, đúng như yêu cầu của bạn. |
| 3 | Luyện tập cho phép nghỉ giữa các phần và tiếp tục theo tiến độ đã lưu. | `practice-attempts.service.ts#start` **xóa** mọi lượt PRACTICE `IN_PROGRESS` cùng đề, và mọi lượt PRACTICE dở quá 24 giờ. Practice không autosave: đáp án chỉ gửi lên lúc `complete`. | Hai câu DELETE phải loại lượt con (`full_test_attempt_id IS NULL`). Phiên luyện tập có hạn 7 ngày. Chỉ tiếp tục được **theo hợp phần**: phần đã nộp được giữ, phần đang làm dở mà tải lại trang thì làm lại phần đó. Hành vi này phải ghi rõ trên giao diện. |
| 4 | Ghi chung chung là "sửa truy vấn resume". | `TestAttemptsRepository.active()` resume Exam theo `(test_id, student_id)`. Nếu học viên mở đề Reading độc lập trùng với đề Reading đang làm trong Full Test, hệ thống sẽ **mở nhầm lượt con**. `states()` cũng sẽ báo "đang làm" ở catalog kỹ năng. | Thêm `AND a.full_test_attempt_id IS NULL` vào `active`, `states`, `history` mặc định, và vào các endpoint `/test-attempts/*`, `/practice-attempts/*` khi không có ngữ cảnh phiên. |
| 5 | Chưa nhắc tới trigger. | Có 4 trigger bắn khi `INSERT/UPDATE` trên `tests` hoặc `test_attempts`: `enqueue_topic_test`, `enqueue_question_embedding`, `enqueue_topic_evidence`, `enqueue_learner_errors`. Thêm `capture_topic_snapshot` trên `test_snapshots`. | Migration sửa các hàm trigger để bỏ qua dòng `component='FULL_TEST'`. Lượt con vẫn chạy trigger bình thường vì có kỹ năng thật. |
| 6 | Mục tiêu học tập tính 1 phiên = 1 bài. | Đơn vị hiện hành (S1) là 1 attempt = 1 bài. Việc TEST trong lộ trình khớp theo `test_id`. | **Đề xuất:** mỗi lượt con đã nộp tính 1 bài như hiện nay, dòng cha không bao giờ được tính. Lượt con làm đúng đề gợi ý thì hoàn thành việc đó trong lộ trình. Cách này không phải đổi đơn vị trong personalization, và công bằng với khoảng 162 phút làm bài. Dashboard có thêm thẻ riêng đếm số phiên Full Test. Đây là quyết định cần duyệt (mục J). |
| 7 | Kiểm tra micro. | Speaking cần `speaking_ai_consents` và cấu hình AI. Writing có `feedback_locale`. | Màn xác nhận kiểm tra: đồng ý xử lý âm thanh, quyền micro, phát thử loa, AI Writing/Speaking có bật hay không. Kiểm tra trước khi đồng hồ phần 1 chạy. |
| 8 | Header chỉ có một liên kết. | Header hiện có 6 mục, mỗi mục có dropdown Overview/Practice/Test. Route chung là `/:skill/practice` và `/:skill/tests`. | Mục mới **FULL TEST** dùng **cùng mẫu dropdown**: Tổng quan · Luyện tập · Thi thử. Mobile đang có 7 nút ở thanh đáy, giải pháp ở mục G.1. |
| 9 | Thời gian chuyển phần tối đa 60 giây cần worker. | Worker hết hạn hiện tại quét `attempt_progress` theo `expires_at`. | **Không thêm worker chuyển phần.** Server tạo lượt con kế tiếp ngay khi được yêu cầu. Nếu đã quá hạn chuyển phần, lượt con được tạo với `started_at` lùi về đúng mốc hạn, nên đồng hồ vẫn đúng dù học viên đóng tab. Mục F.3. |
| 10 | Tính lại kết quả tổng khi AI chấm xong. | Chưa có worker nào quét `test_attempts.grading_status` chung, mỗi loại chấm có bảng job riêng. | Dùng `grading_status` của dòng cha làm cờ hàng đợi. Trigger trên lượt con đặt cha về `QUEUED`. Một worker nhỏ tính lại kết quả bằng `FOR UPDATE SKIP LOCKED`, dùng luôn index `attempts_grading_idx`. Không cần bảng job. |
| 11 | Quyền. | Exam chỉ cho STUDENT. Practice cho cả STUDENT và ADMIN. | Full Test giữ nguyên quy tắc đó. Admin dùng chế độ Xem trước, không tạo lượt. |
| 12 | Quy tắc CEFR. | Đã đối chiếu tài liệu British Council: CEFR tổng là **trung bình làm tròn của các mức CEFR kỹ năng**, tính độc lập với tổng /200. Core chỉ dùng để tinh chỉnh kỹ năng nằm sát ngưỡng. | Giữ quy tắc của bản 29/11, bổ sung trường hợp thiếu band, dữ liệu "C" cũ và việc hiển thị /200 (mục C). |

Những điểm tốt của bản 29/11 được giữ lại: tên gọi, 6 hành trình (2 chế độ × 3 nguồn đề), snapshot bất biến, phân biệt "đã nộp hết" với "đã đủ điểm", không mượn đề Thi sang Luyện, bộ dữ liệu đối soát, các giai đoạn triển khai.

---

## B. Quyết định sản phẩm

- **Tên gọi:** trên header là **FULL TEST** (EN) / **BÀI TỔNG HỢP** (VI). Trang đích là "Bài tổng hợp Aptis General" / "Aptis General Full Test". Dropdown gồm **Tổng quan · Luyện tập · Thi thử**, giống các kỹ năng khác.
- **Hai chế độ:** Thi thử (EXAM) và Luyện tập (PRACTICE). Mỗi chế độ chỉ lấy đề có cùng `purpose`.
- **Ba nguồn đề trong mỗi chế độ:**
  1. **Đề có sẵn:** bộ do admin ghép và xuất bản.
  2. **Tự tạo → Ngẫu nhiên:** server bốc mỗi kỹ năng một đề, ưu tiên đề học viên chưa làm, cho bấm "Tạo lại".
  3. **Tự tạo → Tự chọn:** học viên chọn 5 đề, mỗi kỹ năng một đề.
- "Tự tạo" chỉ là **ghép 5 đề Full kỹ năng có sẵn**. Không soạn câu hỏi mới. Bộ tự tạo chỉ thuộc về học viên đó và không vào catalog chung.
- Đề con hợp lệ phải: `status='PUBLISHED'`, `archived_at IS NULL`, `scope='FULL_SKILL'`, đúng `purpose`, `is_placement=false`, có `published_snapshot_id` và `schema_version=1`, có đủ cấu trúc (cùng bộ kiểm tra lúc publish). Listening phải có audio, Speaking phải có prompt và media.

---

## C. Quy cách Aptis ESOL General và chính sách điểm của AptiMate

### C.1 Thứ tự và thời gian

Thời lượng trùng với `exam-time.policy.ts` hiện có, không phải sửa.

| Thứ tự | Hợp phần | Thời gian | Ghi chú |
|---:|---|---:|---|
| 1 | Grammar & Vocabulary (Core) | 25 phút | 25 câu ngữ pháp + 25 câu từ vựng, điểm /50 riêng, không có CEFR |
| 2 | Reading | 35 phút | 4 phần, điều hướng tự do trong hợp phần |
| 3 | Listening | 40 phút | 4 phần, giữ quy tắc phát audio của đề |
| 4 | Writing | 50 phút | 4 phần, autosave theo câu |
| 5 | Speaking | ~12 phút | 4 phần, kiểm tra micro trước, giữ giới hạn ghi âm từng câu |

- Tổng thời gian làm bài là **162 phút** (2 giờ 42 phút), chưa tính hướng dẫn, kiểm tra thiết bị và thời gian chuyển phần.
- Thứ tự trên lấy theo bảng cấu trúc trong tài liệu chính thức. Ngày thi thật có thể đổi thứ tự tùy hội đồng thi. Thứ tự được lưu vào phiên (`progress.order`) để sau này đổi chính sách mà phiên cũ không bị ảnh hưởng.

### C.2 Cách British Council báo điểm (đã đối chiếu nguyên văn)

Nguồn: *Aptis Scoring System* v2.0 (Karen Dunn, British Council, 2020), bản PDF người dùng cung cấp ngày 30/11. Số trang ghi theo tài liệu.

- **Thang điểm:** mọi hợp phần đều báo trên thang 0–50, và đó là **điểm quy đổi (scale score), không phải số câu đúng** (tr. 3). Tổng điểm là tổng 4 kỹ năng, tối đa 200 (tr. 10).
- **Core** chỉ có điểm số, không có CEFR (tr. 3, mục 6.1). CEFR sẽ không được chốt nếu thí sinh không làm Core (tr. 7).
- **CEFR tổng** là "*rounded average of the four CEFR levels achieved in each of the skill areas*" (tr. 10). Chỉ cấp khi làm đủ 4 kỹ năng, và tính độc lập với tổng /200. Các bảng ví dụ trong tài liệu khớp với quy tắc nửa bậc làm tròn lên:

  | Ví dụ trong tài liệu | Trung bình bậc | Kết quả tài liệu ghi |
  |---|---|---|
  | A2 A2 A2 B1 (Bảng 3) | 2,25 | A2 |
  | A2 A2 B1 B1 (Bảng 3) | 2,5 | **B1** (nửa bậc làm tròn lên) |
  | B2 B2 B1 B2, 152/200 (Bảng 4) | 3,75 | B2 |
  | C B1 B2 C, 167/200 (Bảng 4) | 4,25 | B2 |
  | C C B2 B2, 167/200 (Bảng 4) | 4,5 | **C** |

- **Mức của General** là A0, A1, A2, B1, B2 và "C" (Bảng 2, tr. 6). Có **A0** là mức dưới A1. Mức trên B2 ghi là "C", không tách C1 và C2. Trang kết quả của British Council Việt Nam (cập nhật từ 2024) ghi mức này là C1.
- **Ngưỡng CEFR chính thức của Aptis General (revised 2020)**, là điểm bắt đầu của mỗi mức trên thang 0–50 (Phụ lục, tr. 13):

  | Kỹ năng | A1 | A2 | B1 | B2 | C |
  |---|---:|---:|---:|---:|---:|
  | Listening | 8 | 16 | 24 | 34 | 42 |
  | Reading | 8 | 16 | 26 | 38 | 46 |
  | Writing | 6 | 18 | 26 | 40 | 48 |
  | Speaking | 4 | 16 | 26 | 41 | 48 |

- **Core tinh chỉnh band** (tr. 4, 8, 9, 13): nếu điểm một kỹ năng rơi vào "vùng xám" ngay dưới ngưỡng, **rộng 1 S.E.M.** (sai số chuẩn của phép đo, Hình 2 tr. 9), thì hệ thống xem điểm Core. Nếu Core *"strong"* thì thí sinh được mức cao hơn. CEFR tổng tính trên band **đã** tinh chỉnh (tr. 10). Ví dụ trong tài liệu: Speaking 40/50 nằm trong vùng xám dưới ngưỡng B2 là 41.
- **Bổ sung từ Technical Manual v2.2:** giá trị SEM của từng hợp phần có ở Bảng 12, và ngưỡng Core "strong" là ≥ trung bình + 1 SD (chi tiết ở L.4). Riêng giá trị trung bình và SD của Core thì không tài liệu nào công bố.

**So với code AptiMate hiện tại:**
- `estimateCefr` của Listening (16/24/34/42) và Speaking (16/26/41/48) **khớp** bảng chính thức. Theo quyết định 30/11, AptiMate không dùng A0, nên giữ nguyên cách gộp điểm dưới ngưỡng A1 vào A1.
- `readingCefrEstimate` dùng ngưỡng **phần trăm riêng của AptiMate** (30/50/70/90%), và code tự ghi chú *NOT British Council cut scores*. Bảng chính thức quy ra phần trăm thang 50 là 16/32/52/76/92%.
- Điểm của AptiMate là **điểm thô**, không phải điểm quy đổi của British Council. Áp ngưỡng chính thức lên điểm thô chỉ là xấp xỉ, nên kết quả vẫn phải ghi là "ước tính".

### C.3 Chính sách AptiMate v1 (`fulltest-cefr-v1`, lưu trong `result.policyVersion`)

1. Chỉ có CEFR tổng khi phiên đã nộp đủ 5 hợp phần **và** 4 kỹ năng R/L/W/S đều có band hợp lệ.
2. Quy đổi bậc: A1=1, A2=2, B1=3, B2=4, C=5 (không dùng A0, đã duyệt 30/11). Lấy trung bình, nửa bậc làm tròn lên, đúng như các bảng ví dụ ở C.2. Ví dụ R B1, L B2, W B1, S B2 → 3,5 → **B2**. Mức trên B2 lưu là `C`. Không bao giờ hiển thị C2.
3. **Tinh chỉnh band bằng Core** theo Technical Manual v2.2: vùng xám = 1 SEM dưới ngưỡng, nâng 1 bậc nếu Core ≥ trung bình + 1 SD. Thuật toán ở L.4. Core vẫn luôn hiển thị riêng /50.
4. Nguồn band từng kỹ năng:
   - Reading: `readingCefrEstimate`, chuyển sang ngưỡng chính thức 8/16/26/38/46 (L.4)
   - Listening và Speaking: `estimateCefr` (thang /50)
   - Writing: CEFR do AI chấm Full Writing
5. Tổng /200 = Listening + Reading + Writing + Speaking, mỗi kỹ năng quy về 0–50 (Reading và Listening: `điểm × 50 / max_score`; Writing và Speaking: điểm theo mục M). Tổng chỉ hiển thị khi cả 4 kỹ năng đều có điểm 0–50 hợp lệ. Kết quả Writing/Speaking chấm theo chính sách cũ (trước mục M) không có điểm 0–50, nên phiên đó không hiển thị /200 và ghi lý do.
6. Trạng thái hiển thị ở đầu trang kết quả:
   - **Đang chờ kết quả Viết/Nói**: AI chưa chấm xong.
   - **Chưa đủ dữ liệu để ước tính**: kèm lý do (bài trắng, thiếu audio hợp lệ, AI lỗi, kết quả mô phỏng cũ).
   - **Có sử dụng gợi ý**: phiên luyện tập có `result.assistance.revealedKeys` không rỗng ở bất kỳ lượt con nào. Vẫn hiện điểm luyện tập nhưng **ẩn CEFR tổng**.
7. Kết quả tổng chỉ được tính lại khi `assessment_revision` của một lượt con thay đổi. Mỗi lần tính lại thì tăng `assessment_revision` của dòng cha.
8. Ở mọi nơi, kết quả này được gắn nhãn "CEFR ước tính của AptiMate", không phải kết quả chính thức.

---

## D. Hành vi phiên thi

| Hành vi | Thi thử (EXAM) | Luyện tập (PRACTICE) |
|---|---|---|
| Thứ tự | Cố định theo `progress.order`. Phần đã nộp thì khóa. | Gợi ý theo thứ tự chuẩn, nhưng cho chọn bất kỳ hợp phần chưa làm. |
| Đồng hồ | Mỗi lượt con có `expires_at` riêng theo server. Hết giờ thì tự nộp phần đáp án đã lưu bằng worker sẵn có. | Không có hạn theo phần, chỉ hiện thời gian chuẩn để tham khảo. Toàn phiên hết hạn sau **7 ngày** kể từ `started_at`. |
| Chuyển phần | Màn chuyển phần đếm ngược **60 giây**. Hết 60 giây, phần sau tự bắt đầu với `started_at` = mốc hạn (mục F.3). | Không giới hạn thời gian chuyển. Có nút "Về tổng quan phiên". |
| Autosave | Dùng nguyên autosave theo revision của Exam. | Như Practice hiện tại: không autosave, gửi đáp án lúc hoàn thành phần. Phần đang làm dở sẽ mất khi tải lại trang, giao diện phải cảnh báo trước. |
| Hỗ trợ | Khóa xem đáp án, từ điển và chatbot trên màn làm bài, chặn cả ở API. Kết quả và chi tiết từng phần chỉ mở khi đã nộp đủ 5 phần. | Cho xem đáp án theo quyền Practice và ghi `revealedKeys`. Phần đã nộp cho xem chi tiết ngay. |
| Chấm | G&V, Reading, Listening chấm ngay khi nộp phần. Writing và Speaking xếp hàng AI ngay khi nộp phần, học viên làm tiếp phần sau. | Giống Thi thử. |
| Thoát | F5 hoặc đăng nhập lại khôi phục đúng phần và đúng đồng hồ. "Kết thúc sớm" cần xác nhận; nộp phần đang làm, các phần còn lại ghi là "không làm" và phiên thành `ABANDONED`. | "Bỏ phiên" chuyển `ABANDONED` và giữ các phần đã nộp. |
| Phiên đang mở | **Tối đa 1 phiên dở cho mỗi chế độ** trên mỗi học viên. DB bảo đảm bằng unique index; khi bấm bắt đầu phiên mới, hệ thống mời tiếp tục phiên cũ. | Như Thi thử. |
| Làm lại | "Làm lại bộ này" tạo phiên mới với cùng 5 đề, nếu đề vẫn hợp lệ. | Như Thi thử. |

---

## E. Database: không thêm bảng

### E.1 Mô hình

```
tests (component='FULL_TEST', scope='FULL_SKILL')         ← Bộ đề có sẵn của admin
  └─ test_snapshots.snapshot = { kind:'FULL_TEST', details:{title,...},
                                 components:[{component, testId, snapshotId, version, title, durationMinutes}×5],
                                 order:[...] }            ← ghim snapshot 5 đề con lúc xuất bản

test_attempts (cha: component='FULL_TEST')                ← Phiên Full Test của học viên
  │  snapshot_id = snapshot bộ (PRESET) | NULL (RANDOM/MANUAL)
  │  attempt_progress.progress = trạng thái điều phối (E.3)
  │  result / score / estimated_cefr = kết quả tổng
  └─ test_attempts (con ×≤5: component thật, full_test_attempt_id = cha.id)
        ← dùng nguyên luồng Exam/Practice, chấm, AI, job, revision hiện có
```

Cách này không phải lưu câu hỏi hay đáp án lần hai, không cần bảng chi tiết bộ, chi tiết phiên hay bảng job.

### E.2 Migration (2 file, đánh số tiếp từ `1760000028000`)

**M1 `1760000028000-AddFullTestComponent`** (enum, transaction riêng giống mẫu `1760000017000`):
```sql
ALTER TYPE skill_component ADD VALUE IF NOT EXISTS 'FULL_TEST';
```
`down`: tạo lại type không có giá trị này. Nếu còn dòng `FULL_TEST` thì từ chối chạy, theo đúng cách làm của `1760000017000`.

**M2 `1760000028100-AddFullTestSessions`:**
```sql
-- tests: bộ Full Test
ALTER TABLE tests ADD CONSTRAINT tests_full_test_shape_ck CHECK (
  component <> 'FULL_TEST' OR (scope='FULL_SKILL' AND part_number IS NULL AND NOT is_placement));

-- test_attempts: liên kết cha–con
ALTER TABLE test_attempts ADD COLUMN full_test_attempt_id uuid;
ALTER TABLE test_attempts ALTER COLUMN snapshot_id DROP NOT NULL;
CREATE UNIQUE INDEX test_attempts_owner_purpose_uq ON test_attempts(id, student_id, purpose);
ALTER TABLE test_attempts ADD CONSTRAINT test_attempts_full_test_parent_fk
  FOREIGN KEY (full_test_attempt_id, student_id, purpose)
  REFERENCES test_attempts(id, student_id, purpose) ON DELETE CASCADE;   -- con cùng chủ, cùng chế độ
ALTER TABLE test_attempts ADD CONSTRAINT test_attempts_full_test_ck CHECK (
  (component='FULL_TEST' AND full_test_attempt_id IS NULL AND scope='FULL_SKILL' AND expires_at IS NULL)
  OR (component<>'FULL_TEST' AND snapshot_id IS NOT NULL
      AND (full_test_attempt_id IS NULL OR scope='FULL_SKILL')));
CREATE UNIQUE INDEX test_attempts_full_test_child_uq
  ON test_attempts(full_test_attempt_id, component) WHERE full_test_attempt_id IS NOT NULL;
CREATE UNIQUE INDEX test_attempts_full_test_active_uq
  ON test_attempts(student_id, purpose) WHERE component='FULL_TEST' AND status='IN_PROGRESS';
-- Resume bài độc lập không được bắt lượt con
DROP INDEX attempts_active_resume_idx;
CREATE INDEX attempts_active_resume_idx ON test_attempts(student_id, snapshot_id, started_at DESC)
  WHERE status='IN_PROGRESS' AND purpose='EXAM' AND full_test_attempt_id IS NULL;
```
Cộng thêm phần sửa trigger ở E.4.

- Enum `skill_component` còn được dùng ở `learning_topics`, `knowledge_documents`, `study_plan_items`, `question_embeddings`, `retrieval_gaps`, `learner_error_chunks`, `learning_evidence`. Sau M1, các cột này về mặt kỹ thuật nhận được FULL_TEST. Ứng dụng không bao giờ ghi giá trị đó vào các bảng này: dòng cha bị trigger bỏ qua, và bộ đề không có câu hỏi. GĐ1 có test xác nhận các bảng này không có dòng FULL_TEST. Chỉ thêm CHECK nếu bạn muốn chặn cứng ở DB.
- Lịch sử cấp cha đã có index `attempts_student_purpose_started_idx(student_id, purpose, started_at DESC, id DESC)` dùng được. Chỉ thêm index khi đo thấy cần.
- **Dữ liệu cũ không đổi:** mọi dòng cũ có `component` khác FULL_TEST, `snapshot_id` khác NULL và `full_test_attempt_id` NULL. Các CHECK mới đều thỏa với dữ liệu hiện có.
- **`down`:** gỡ index và constraint, đặt lại `snapshot_id NOT NULL`. Nếu còn dòng cha thì từ chối chạy và không tự xóa dữ liệu.
- Kiểm tra up/down/up trên database `_test` theo đúng cách các đợt trước.

### E.3 Nội dung JSON

**`attempt_progress.progress` của dòng cha** (`revision` dùng cho khóa lạc quan khi mở hoặc chuyển phần; `answers` để `{}`):
```json
{
  "kind": "FULL_TEST", "policyVersion": "fulltest-flow-v1",
  "source": "PRESET | RANDOM | MANUAL",
  "set": { "testId": "...", "version": 3 },
  "title": "Bộ tổng hợp số 1 | Bài tự tạo 30/11 09:15",
  "order": ["GRAMMAR_VOCAB","READING","LISTENING","WRITING","SPEAKING"],
  "components": {
    "READING": { "testId": "...", "snapshotId": "...", "title": "...", "durationMinutes": 35 }
  },
  "currentIndex": 1,
  "transition": { "after": "GRAMMAR_VOCAB", "deadline": "2026-11-30T09:41:00Z" },
  "endedEarly": false,
  "practiceExpiresAt": "2026-12-07T09:15:00Z"
}
```

**`test_attempts.result` của dòng cha:**
```json
{
  "method": "FULL_TEST_AGGREGATE", "policyVersion": "fulltest-cefr-v1",
  "status": "COMPLETE | WAITING_AI | INSUFFICIENT | ASSISTED",
  "reasons": ["WRITING_AI_FAILED"],
  "components": [
    { "component": "READING", "attemptId": "...", "revision": 1, "score": 38, "maxScore": 50,
      "cefr": "B2", "gradingStatus": "COMPLETED", "assisted": false }
  ],
  "core": { "score": 41, "maxScore": 50 },
  "total": { "score": 162, "maxScore": 200, "shown": true },
  "overallCefr": "B2", "levelAverage": 3.5
}
```
Đồng thời ghi `estimated_cefr = overallCefr`. Chỉ ghi `score/max_score` khi `total.shown`. `submitted_at` là lúc nộp phần cuối; `completed_at` là lúc đã đủ điểm.

**`test_snapshots.snapshot` của bộ có sẵn:** `{ "kind":"FULL_TEST", "details":{"title","description","cover"}, "order":[...], "components":[...] }`, `schema_version=1`. Thông tin đặt ở `details.title` nên các truy vấn tìm kiếm theo tiêu đề vẫn dùng được.

**Ràng buộc nằm ở tầng ứng dụng** (JSON không có FK): lúc publish bộ, kiểm tra 5 `snapshotId` tồn tại, đúng component, đúng purpose và đúng cấu trúc. Lúc mở lượt con, kiểm tra lại. Snapshot là bất biến và không bị xóa: `test_snapshots` được FK từ attempt và không có đường xóa cứng đề đã xuất bản. Vì vậy tham chiếu trong JSON an toàn.

### E.4 Trigger phải sửa (`CREATE OR REPLACE FUNCTION` trong M2)

| Trigger | Vấn đề nếu giữ nguyên | Sửa |
|---|---|---|
| `enqueue_topic_test` (trên `tests`) | Tạo job gắn nhãn chủ đề cho bộ không có câu hỏi | `IF NEW.component='FULL_TEST' THEN RETURN NEW` (nhánh `tests`) |
| `enqueue_question_embedding` (trên `tests`) | Tạo job embed vô ích | Bỏ qua FULL_TEST |
| `enqueue_topic_evidence` (trên `test_attempts`) | Xếp job evidence cho dòng cha | Bỏ qua `component='FULL_TEST'` |
| `enqueue_learner_errors` (trên `test_attempts`) | Xếp job kho lỗi cho dòng cha, xóa chunk theo attempt | Bỏ qua FULL_TEST |
| `capture_topic_snapshot` (trên `test_snapshots`) | Snapshot bộ không có câu hỏi nên chèn 0 dòng | Không phải sửa, chỉ cần có test |
| **Mới** `mark_full_test_dirty` (AFTER UPDATE OF `status, grading_status, result, assessment_revision` trên `test_attempts` khi `full_test_attempt_id IS NOT NULL`) | — | `UPDATE test_attempts SET grading_status='QUEUED', updated_at=now() WHERE id=NEW.full_test_attempt_id AND status<>'IN_PROGRESS'` để báo worker tính lại kết quả |

### E.5 Quy tắc rà soát khoảng 60 truy vấn `FROM test_attempts` và các truy vấn trên `tests`

- **Truy vấn kỹ năng** (đã lọc `component = $x`, `component IN (5 kỹ năng)` hoặc `JOIN test_snapshots`): dòng cha đã bị loại tự nhiên, vì cha tự tạo có `snapshot_id NULL`, còn cha của bộ có sẵn có `component` khác. Kiểm lại những truy vấn lọc `scope='FULL_SKILL'` mà **không** lọc component, ví dụ `dashboardAttempts`, ability profile, admin dashboard, rồi thêm `component<>'FULL_TEST'`.
- **Truy vấn không lọc component** (chatbot `learningStats` 20 bài gần nhất, admin dashboard active learners, `dashboardCacheState`, personalization progress/snapshot/comments/report-jobs, topics, reference-assessment, các worker): thêm điều kiện loại cha. Nơi nào cần "bài độc lập" thì thêm `full_test_attempt_id IS NULL`.
- **Kiểu TypeScript:** giữ `SkillComponent` gồm 5 kỹ năng. Thêm `TestComponent = SkillComponent | 'FULL_TEST'` và chỉ dùng ở biên (catalog, admin, lịch sử). Nhờ vậy các `Record<SkillComponent, …>` hiện có không bị lỗi khi build.
- **Test chặn regression bắt buộc:** fixture có 1 phiên cha + 5 con và 1 phiên luyện tập 2/5. Gọi mọi API cũ (dashboard, lịch sử, chatbot stats, personalization overview, admin dashboard, catalog states) và so với số liệu khi chưa có fixture Full Test. Kết quả phải giống hệt, trừ những chỗ cố ý thay đổi (mục H).

### E.6 Vì sao không chọn phương án 2 bảng

| Tiêu chí | 2 bảng mới (bản 29/11) | Dùng lại `tests` + `test_attempts` (bản này) |
|---|---|---|
| Quản lý phiên bản, xuất bản, lưu trữ, audit, cover, cache catalog | Viết lại | Dùng lại |
| Admin Test Management và Admin Dashboard theo kỹ năng | Phải thêm màn và query riêng | Thêm một giá trị trong bộ lọc; `GROUP BY component` tự có chuỗi FULL_TEST |
| Lịch sử 1 dòng cho mỗi phiên | UNION hai bảng, phân trang khó | Cùng một bảng: lọc `full_test_attempt_id IS NULL` |
| Toàn vẹn 5 snapshot | FK cứng | Kiểm tra ở ứng dụng; snapshot bất biến (xem E.3) |
| Rủi ro | Ít đụng truy vấn cũ | Phải rà truy vấn và trigger (E.4, E.5), có test chặn regression |

Phần rà truy vấn trong bản này là chi phí làm một lần, có danh sách cụ thể và kiểm thử được. Đổi lại không phải xây và bảo trì hai mô hình song song.

---

## F. Backend

### F.1 Module mới `features/full-tests`

Module có controller, service, repository và policies. Policies gồm `full-test-order.policy`, `full-test-cefr.policy` và `full-test-eligibility.policy`. Phần làm bài tái sử dụng `TestAttemptsService` và `PracticeAttemptsService` qua tham số ngữ cảnh `fullTestAttemptId`, không sao chép logic.

### F.2 API

**Công khai và học viên** (`/api/v1/full-tests`):

| Method | Path | Mục đích |
|---|---|---|
| GET | `/sets?purpose=EXAM&search=&page=` | Catalog bộ có sẵn đã xuất bản (cache Redis theo purpose) |
| GET | `/sets/:testId` | Cấu trúc bộ: 5 đề, thời lượng (không có đáp án) |
| GET | `/candidates?purpose=&component=&search=&status=done\|notDone&page=` | Danh sách đề hợp lệ cho chế độ Tự chọn, kèm trạng thái đã làm hay chưa |
| POST | `/random-preview` `{purpose, keep?:{READING:testId}}` | Bốc ngẫu nhiên, ưu tiên đề chưa làm. Không ghi DB. `keep` dùng để giữ những dòng đã ưng khi bấm "Tạo lại" |
| POST | `/sessions` `{sessionId, purpose, source, setTestId? , testIds?:{5}, feedbackLocale}` | Tạo phiên. `sessionId` do client sinh để chống gửi trùng. Server kiểm tra lại tính hợp lệ, khóa advisory theo user, kiểm tra unique phiên dở. Chỉ tạo dòng cha, chưa tạo lượt con |
| GET | `/sessions/active?purpose=` | Phiên đang dở (cho dòng "Tiếp tục") |
| GET | `/sessions/:id` | Trạng thái điều phối: phần hiện tại, hạn chuyển, trạng thái từng phần, giờ server |
| POST | `/sessions/:id/components/:component/start` `{expectedRevision}` | Mở lượt con. EXAM bắt buộc đúng phần kế tiếp; PRACTICE cho phần bất kỳ chưa làm. Gọi lại bao nhiêu lần cũng trả cùng một lượt con |
| POST | `/sessions/:id/finish-early` | Kết thúc sớm (EXAM) hoặc bỏ phiên (PRACTICE) |
| GET | `/sessions/:id/result` | Kết quả tổng. Nếu dòng cha đang `QUEUED` thì tính lại đồng bộ |
| GET | `/history?purpose=&source=&status=&from=&to=&search=&page=` | Lịch sử cấp cha |

Làm từng phần vẫn đi qua `/test-attempts/:attemptId/*` (EXAM) hoặc `/practice-attempts/:attemptId/*` (PRACTICE). Thay đổi trong các endpoint đó:
- Nếu lượt có `full_test_attempt_id`: kiểm tra phiên cha đang `IN_PROGRESS` và đúng phần.
- EXAM: chặn `result/parts` của lượt con cho đến khi cha đã nộp đủ.
- `submit` hoặc `complete` lượt con: trong **cùng transaction**, cập nhật cha (`currentIndex`, `transition.deadline = now()+60s`). Nếu là phần cuối thì đặt `status='SUBMITTED'`, `submitted_at`, `sealed_at` cho cha.
- `start` bài độc lập: không bao giờ resume lượt con.

**Admin** (`/api/v1/admin/full-tests`, chỉ ADMIN): `GET` danh sách (purpose, status, search, phân trang, số lượt làm). `POST` tạo nháp. `PATCH /:id` sửa tiêu đề, mô tả, cover, 5 đề con. `POST /:id/publish` tạo snapshot, tăng version, ghi audit. `POST /:id/archive`. `GET /:id/preview`. `GET /admin/tests/:testId/used-by-full-tests` để cảnh báo khi lưu trữ đề kỹ năng đang thuộc một bộ.

### F.3 Điều phối và thời gian (không thêm worker chuyển phần)

- Mọi thao tác lên phiên đều làm theo thứ tự: khóa `attempt_progress` của cha, rồi tới dòng cha (cùng quy tắc khóa với luồng hiện có), rồi kiểm tra `revision`.
- **Lượt con được tạo khi cần (lazy).** Khi có yêu cầu `start` hoặc `GET` phiên mà `now() > transition.deadline` và phần kế tiếp chưa mở, server tạo lượt con với `started_at = transition.deadline` và `expires_at = started_at + thời lượng`. Nếu `expires_at` cũng đã qua, lượt con được tạo rồi niêm phong rỗng ngay; worker hết hạn hiện có xử lý được. Sau đó tính tiếp phần sau. Như vậy đóng tab qua nhiều hạn vẫn ra đúng trạng thái.
- Phiên luyện tập quá `practiceExpiresAt`: cha chuyển `ABANDONED` khi có thao tác đọc tiếp theo. Các phần đã nộp được giữ. Personalization worker cũng dọn những phiên này trong mỗi lượt quét.
- **Worker tổng hợp kết quả** chạy cùng chu kỳ 60 giây của personalization worker, không tạo tiến trình mới. Mỗi lượt quét tối đa 50 dòng cha có `component='FULL_TEST' AND grading_status='QUEUED'`, dùng `FOR UPDATE SKIP LOCKED`, tính kết quả theo C.3. Đặt `COMPLETED` khi đủ điểm, `PARTIAL_FAILED` khi có AI lỗi hẳn. Khi chuyển sang `COMPLETED` lần đầu thì gửi 1 thông báo `TEST_RESULT`, có dedupe key theo phiên.

### F.4 Ngẫu nhiên và tự chọn

- Ngẫu nhiên: trong mỗi kỹ năng, chọn đề hợp lệ theo thứ tự (chưa làm trước, rồi `random()`). Kết quả chỉ trả về client; khi tạo phiên server kiểm tra lại. Nếu một kỹ năng không có đề, trả `FULL_TEST_COMPONENT_UNAVAILABLE` kèm danh sách kỹ năng thiếu.
- Tự chọn: endpoint `candidates` có phân trang. Khi tạo phiên, đề nào không còn hợp lệ thì trả `409 FULL_TEST_SELECTION_STALE` kèm danh sách kỹ năng cần chọn lại.
- Bộ có sẵn có một đề con vừa bị lưu trữ: chặn tạo phiên mới và báo admin. Phiên đã mở vẫn làm tiếp được vì snapshot đã được ghim.

---

## G. Giao diện

Dùng lại hệ màu, nút, Modal, Pagination, PageLoader, StatusBadge, TestHeader/TestFooter hiện có. Hỗ trợ sáng/tối, Việt/Anh (đề giữ nguyên tiếng Anh), bàn phím, zoom 150%, màn 320–1440px.

### G.1 Header

```
Desktop
[Logo] LISTENING▾ READING▾ WRITING▾ SPEAKING▾ GRAMMAR & VOCAB▾ DICTATION▾ FULL TEST▾   🌐 ☾ 🔔 [Avatar▾]
                                                                         ┌───────────────┐
                                                                         │ Tổng quan     │ → /full-test/overview
                                                                         │ Luyện tập     │ → /full-test/practice
                                                                         │ Thi thử       │ → /full-test/tests
                                                                         └───────────────┘
```

- Header phải đo lại ở 1280, 1366 và 1440px với EN/VI và tên tài khoản dài. Nếu tràn, giảm khoảng cách giữa các mục trước khi thu nhỏ chữ.
- **Mobile:** thanh đáy hiện có Home + 6 mục. Đề xuất gom 5 kỹ năng vào một nút **Kỹ năng** (sheet chọn kỹ năng) để thanh đáy còn **Home · Kỹ năng · Full Test · Dictation**, 4 nút đủ rộng. Đây là quyết định cần duyệt (J.5).
- Khi đang làm bài Full Test, TestHeader ẩn menu như các bài thi khác.
- Trên hồ sơ cá nhân, menu tài khoản không đổi. Trang Lịch sử có thêm bộ lọc (G.9).

### G.2 Tổng quan `/full-test/overview`

```
┌──────────────────────────────────────────────────────────────────────┐
│ Bài tổng hợp Aptis General                                           │
│ 5 hợp phần · khoảng 2 giờ 42 phút · CEFR ước tính A1–C1             │
├──────────────────────────────────────────────────────────────────────┤
│ ▶ Bạn đang có bài thi thử dở · Phần 3/5 Nghe · còn 31:20  [Tiếp tục] │  ← chỉ hiện khi có phiên dở
├──────────────────────────────────────────────────────────────────────┤
│ Cấu trúc bài thi                                                     │
│  1 Ngữ pháp & Từ vựng 25'  →  2 Đọc 35'  →  3 Nghe 40'  →            │
│  4 Viết 50'  →  5 Nói ~12'                                           │
│ Cách tính kết quả: 4 kỹ năng có band riêng; CEFR tổng = trung bình  │
│ làm tròn; Ngữ pháp & Từ vựng báo điểm /50 riêng. (Xem chi tiết)      │
├────────────────────────────┬─────────────────────────────────────────┤
│ [Thi thử]                  │ [Luyện tập]                             │
│ Tính giờ từng phần, làm    │ Nghỉ giữa các phần, xem đáp án,         │
│ liên tục, có CEFR ước tính │ chọn thứ tự phần                        │
├────────────────────────────┴─────────────────────────────────────────┤
│ Nguồn tham khảo British Council (link ngoài, giống overview kỹ năng) │
└──────────────────────────────────────────────────────────────────────┘
```

### G.3 Thi thử `/full-test/tests` và Luyện tập `/full-test/practice`

Hai trang dùng chung một layout, khác nhau ở `purpose`. Trạng thái tab con lưu trên URL: `?source=preset|custom&custom=random|manual`.

```
Bài tổng hợp · Thi thử
[ Đề có sẵn ]  [ Tự tạo đề ]                         ← tab chính

── Đề có sẵn ─────────────────────────────────────────────
[🔍 Tìm theo tên]  [Trạng thái: Tất cả ▾]  (Chưa làm / Đang làm / Đã hoàn thành)
┌────────────────────────────────────────────────────────────────────┐
│ [cover] Bộ tổng hợp số 1 — Technology                              │
│         5 hợp phần · 162 phút · Đã làm 2 lần · Gần nhất B2         │
│                                         [Xem bộ đề]  [Xem kết quả] │
├────────────────────────────────────────────────────────────────────┤
│ [cover] Bộ tổng hợp số 2 — Travel     · Đang làm phần 2/5          │
│                                                       [Tiếp tục]   │
└────────────────────────────────────────────────────────────────────┘
                     ‹ 1 2 3 ›   10/trang
```
- Danh sách rỗng: "Chưa có bộ đề có sẵn cho chế độ này. Hãy thử Tự tạo đề."
- Mobile: card xếp dọc, nút chiếm toàn chiều rộng.

### G.4 Tự tạo đề

```
── Tự tạo đề ──────────────────────────────────────────────
( ● Tạo ngẫu nhiên )  ( ○ Tự chọn từng hợp phần )

Tạo ngẫu nhiên                                  [↻ Tạo lại tất cả]
┌─────┬─────────────────────┬────────────────────────────┬─────────┬──────────┐
│ #   │ Hợp phần            │ Đề                          │ Trạng thái│          │
├─────┼─────────────────────┼────────────────────────────┼─────────┼──────────┤
│ 1   │ Ngữ pháp & Từ vựng  │ Grammar Full — Cooking      │ Chưa làm │ 🔒 Giữ  ↻│
│ 2   │ Đọc · 35'           │ Reading Full — Travel       │ Đã làm 1 │ 🔒 Giữ  ↻│
│ 3   │ Nghe · 40'          │ Listening Full — Music      │ Chưa làm │ 🔒 Giữ  ↻│
│ 4   │ Viết · 50'          │ Writing Full — Books        │ Chưa làm │ 🔒 Giữ  ↻│
│ 5   │ Nói · ~12'          │ Speaking Full — Walking     │ Chưa làm │ 🔒 Giữ  ↻│
└─────┴─────────────────────┴────────────────────────────┴─────────┴──────────┘
                                                        [Tiếp tục →]
```
- "Giữ" khóa một dòng khi tạo lại; ↻ chỉ bốc lại dòng đó.
- Kỹ năng không có đề: dòng đó báo lỗi "Chưa có đề Nghe cho chế độ Thi thử" và nút Tiếp tục bị khóa.

```
Tự chọn từng hợp phần                         Đã chọn 3/5 hợp phần ███░░
┌─────────────────────┬──────────────────────────────┬──────────────┐
│ Ngữ pháp & Từ vựng  │ Grammar Full — Cooking  ✓    │ [Đổi]        │
│ Đọc                 │ — chưa chọn —                │ [Chọn đề]    │
│ ...                 │                              │              │
└─────────────────────┴──────────────────────────────┴──────────────┘
                                         [Tiếp tục →] (khóa đến khi đủ 5)

Modal "Chọn đề Đọc" (mobile: màn toàn chiều rộng)
[🔍 Tìm]  [Tất cả | Chưa làm | Đã làm]
○ Reading Full — Travel        Đã làm 1 lần · 31/50 · B1
○ Reading Full — Science       Chưa làm
                           ‹ 1 2 › [Hủy] [Chọn]
```
- Đóng modal không làm mất lựa chọn ở 4 dòng còn lại.
- Lựa chọn nháp lưu ở `sessionStorage`, bọc try/catch, chỉ để tiện cho người dùng. Server không lưu cho đến khi bấm Bắt đầu.

### G.5 Xác nhận và kiểm tra thiết bị

```
Xác nhận bài thi thử tổng hợp
Nguồn: Tự tạo · Ngẫu nhiên          Tổng thời gian làm bài: 162 phút
 1 Ngữ pháp & Từ vựng  Grammar Full — Cooking   25'
 2 Đọc                 Reading Full — Travel    35'
 ... (5 dòng, dòng lỗi hiện đỏ kèm [Chọn lại])
Quy tắc
 • Làm theo thứ tự; nộp phần nào là khóa phần đó.
 • Giữa hai phần có tối đa 60 giây chuẩn bị, sau đó phần sau tự bắt đầu.
 • Không xem đáp án, từ điển hay chatbot trong khi thi.
 • Kết quả chi tiết mở sau khi nộp đủ 5 phần.
Kiểm tra thiết bị
 [▶ Phát thử âm thanh]  ✓ Nghe rõ
 [🎙 Kiểm tra micro]     ✓ Đã cấp quyền · mức âm ▮▮▮▯
 [☑] Tôi đồng ý xử lý bản ghi âm để chấm Nói bằng AI   (consent hiện có)
 ⚠ Chấm Viết/Nói bằng AI đang tắt: vẫn làm được, kết quả hiện "Chưa đủ dữ liệu"
                       [Quay lại]   [Bắt đầu thi thử]
```
- Bản Luyện tập thay phần Quy tắc bằng: được nghỉ, chọn thứ tự, xem đáp án; phần đang làm dở sẽ mất nếu tải lại trang; phiên hết hạn sau 7 ngày.
- Trong lúc tạo phiên, nút bị khóa và hiện loader. Lỗi 409 sẽ đánh dấu đỏ đúng dòng bị ảnh hưởng.

### G.6 Làm bài

Dùng lại nguyên màn làm bài của từng kỹ năng. TestHeader có thêm dải ngữ cảnh:

```
┌──────────────────────────────────────────────────────────────────────┐
│ AptiMate │ Bài tổng hợp · Phần 2/5 · ĐỌC │ ⏱ 28:14 │ ✓ Đã lưu 09:42 │
│ ●──●──○──○──○  G&V ✓ · Đọc · Nghe · Viết · Nói                      │
└──────────────────────────────────────────────────────────────────────┘
   … nội dung đề Reading như hiện tại …
┌──────────────────────────────────────────────────────────────────────┐
│ ‹ Part trước   [1][2][3][4] câu…   Part sau ›      [Nộp phần Đọc]   │
└──────────────────────────────────────────────────────────────────────┘
```
- Ở part cuối của phần cuối, nút đổi thành **Nộp bài tổng hợp**.
- Hộp xác nhận nộp đếm số câu chưa trả lời.
- Bấm logo hoặc nút thoát: hỏi "Rời bài? Đồng hồ vẫn chạy" (EXAM) hoặc "Phần đang làm sẽ không được lưu" (PRACTICE).
- Luyện tập có thêm nút **Về tổng quan phiên**.
- Đồng hồ chỉ báo cho trình đọc màn hình ở các mốc 5 phút, 1 phút và hết giờ.

### G.7 Chuyển phần và tổng quan phiên

```
EXAM                                           PRACTICE (tổng quan phiên)
┌───────────────────────────────────┐          ┌──────────────────────────────────┐
│ ✓ Đã nộp phần Đọc                 │          │ Bài luyện tổng hợp · 2/5 xong    │
│ Tiếp theo: 3/5 NGHE · 40 phút     │          │ ✓ G&V   41/50     [Xem chi tiết] │
│ Đeo tai nghe, kiểm tra âm lượng.  │          │ ✓ Đọc   32/50 B1  [Xem chi tiết] │
│ Tự bắt đầu sau  00:47             │          │ ○ Nghe  40'       [Bắt đầu]      │
│ (không phải thời gian làm bài)    │          │ ○ Viết  50'       [Bắt đầu]      │
│        [Bắt đầu ngay]             │          │ ○ Nói   ~12'      [Bắt đầu]      │
└───────────────────────────────────┘          │ Hết hạn: 07/12  [Bỏ phiên]       │
                                               └──────────────────────────────────┘
```
Nút Back của trình duyệt hoặc F5 luôn hỏi lại trạng thái từ server, rồi đưa về đúng màn.

### G.8 Kết quả `/full-test/result/:sessionId`

```
┌──────────────────────────────────────────────────────────────────────┐
│ ← Lịch sử                Bộ tổng hợp số 1 · Thi thử · 30/11/2026      │
│ ┌──────────────┐  CEFR ước tính của AptiMate: B2                     │
│ │      B2      │  Tổng 4 kỹ năng: 162/200   ·   Ngữ pháp & Từ vựng 41/50│
│ └──────────────┘  Trung bình bậc 3,5 → làm tròn B2 (Cách tính ⓘ)     │
│  (hoặc: ⏳ Đang chờ kết quả Viết · tự cập nhật | ⚠ Chưa đủ dữ liệu:    │
│   Viết lỗi chấm AI [Thử lại] | 💡 Có sử dụng gợi ý — ẩn CEFR tổng)    │
├────────┬──────────┬──────┬───────┬──────────┬─────────────────────────┤
│ Hợp phần│ Điểm     │ Band │ Thời gian│ Trạng thái│                       │
│ G&V    │ 41/50    │  —   │ 22:10 │ Đã chấm  │ [Xem chi tiết]           │
│ Đọc    │ 38/50    │ B2   │ 33:05 │ Đã chấm  │ [Xem chi tiết]           │
│ Nghe   │ 35/50    │ B2   │ 40:00 │ Hết giờ  │ [Xem chi tiết]           │
│ Viết   │  —       │  …   │ 48:12 │ Đang chấm│ [Xem chi tiết]           │
│ Nói    │ 30/50    │ B1   │ 11:40 │ Đã chấm  │ [Xem chi tiết]           │
└────────┴──────────┴──────┴───────┴──────────┴─────────────────────────┘
 [Làm lại bộ này]  [Hỏi trợ lý về kết quả]   (chatbot dùng ngữ cảnh attempt con)
```
- Đang chờ AI: dùng polling chung hiện có (tối đa 5 phút).
- "Xem chi tiết" mở trang kết quả hiện có của kỹ năng đó, kèm `?fullTest=<id>`. Nút ResultBackButton quay về đúng trang kết quả tổng.
- Mobile: bảng chuyển thành 5 card.

### G.9 Lịch sử học viên `/profile/history`

```
[Thi thử | Luyện tập]   Kỹ năng: [Tất cả ▾ / G&V / Đọc / Nghe / Viết / Nói / Full Test]
Nguồn (khi chọn Full Test): [Tất cả | Có sẵn | Ngẫu nhiên | Tự chọn]   Trạng thái: [Tất cả | Hoàn tất | Dở dang | Chờ AI]
┌───────────────────────────────────────────────────────────────────────┐
│ ▸ FULL TEST · Bộ tổng hợp số 1 · 30/11 · B2 · 5/5          [Kết quả]  │
│   └ (mở rộng) G&V 41/50 · Đọc 38 B2 · Nghe 35 B2 · Viết … · Nói 30 B1  │
│   READING · Reading Full — Travel · 29/11 · 31/50 · B1     [Kết quả]  │
│ ▸ FULL TEST · Bài tự tạo 28/11 · Dở dang 2/5               [Tiếp tục] │
└───────────────────────────────────────────────────────────────────────┘
```
- Mặc định "Tất cả" hiện bài độc lập và dòng cha, không hiện lượt con.
- Chọn một kỹ năng thì hiện bài độc lập của kỹ năng đó, **kèm lượt con của kỹ năng đó** có nhãn "Trong Full Test". Bật tắt bằng tùy chọn "Gồm bài trong Full Test", mặc định bật.
- Phân trang và tổng số đếm ở cấp dòng hiển thị.

### G.10 Dashboard học viên `/profile/dashboard`

- Bộ lọc kỹ năng thêm **Full Test**.
- Thẻ mới **Bài tổng hợp:** số phiên đã hoàn tất / bắt đầu, CEFR tổng gần nhất, xu hướng CEFR qua các phiên (biểu đồ theo bậc A1–C1).
- Chọn một kỹ năng thì biểu đồ điểm kỹ năng đó gồm cả lượt con (thi thử). Biểu đồ không bao giờ trộn thang /200 với thang /50.

### G.11 Admin

**Test Management**: thanh kỹ năng thêm tab **Full Test**. Tab con Thi thử / Luyện tập dùng chung `?purpose`.
```
Quản lý đề › Full Test › Thi thử                          [+ Tạo bộ tổng hợp]
[🔍] [Trạng thái: Tất cả/Nháp/Đã xuất bản/Lưu trữ]
┌──────────────────────────┬────────┬───────┬──────────┬────────┬───────────┐
│ Tên bộ                    │ Phiên bản│ Trạng thái│ Lượt làm│ Cảnh báo│ Thao tác │
│ Bộ tổng hợp số 1          │ v3     │ Đã xuất bản│ 24      │ —      │ 👁 ✎ 🗄    │
│ Bộ tổng hợp số 2          │ v1     │ Nháp    │ 0        │ ⚠ Thiếu Nói│ 👁 ✎ 🗑  │
└──────────────────────────┴────────┴───────┴──────────┴────────┴───────────┘

Tạo/Sửa bộ
 Tên * · Mô tả · Ảnh bìa (upload Cloudinary hiện có)
 Thứ tự phần: [1 G&V ↑↓] [2 Đọc ↑↓] [3 Nghe ↑↓] [4 Viết ↑↓] [5 Nói ↑↓]  [Khôi phục mặc định]   (mục L.3)
 1 Ngữ pháp & Từ vựng  [Chọn đề ▾]  Grammar Full — Cooking v2 ✓
 2 Đọc                 [Chọn đề ▾]  ⚠ Đề đã có phiên bản mới v3 [Cập nhật]
 ... (chỉ liệt kê đề hợp lệ đúng purpose; lỗi hiện ngay tại ô)
                         [Lưu nháp] [Xem trước] [Xuất bản]
```
- Sửa bộ đã xuất bản sẽ tạo version mới khi xuất bản lại; phiên cũ giữ nguyên snapshot cũ.
- Xem trước dùng lại preview của từng kỹ năng và không tạo lượt.
- Khi lưu trữ một đề kỹ năng đang thuộc bộ đã xuất bản: ConfirmModal liệt kê các bộ bị ảnh hưởng.

**Admin Dashboard**: `testsCreated` và `testActivity` đã `GROUP BY component` nên tự có chuỗi FULL_TEST. Frontend `DashboardSkillFilter` và các formatter cần thêm nhãn và màu cho FULL_TEST. Thêm khối Full Test: số bộ xuất bản, phiên bắt đầu, phiên hoàn tất, tỷ lệ hoàn thành, số phiên bỏ dở, phân bố CEFR tổng, số phiên chờ AI. Mỗi khối ghi rõ mẫu số và phạm vi ngày (tính theo `started_at`).

**Learning topics, RAG admin**: không hiển thị FULL_TEST, vì các bộ này không có câu hỏi. Phải loại FULL_TEST khỏi bộ lọc kỹ năng của các trang này.

---

## H. Rà soát mọi nơi có kỹ năng, bộ lọc và số liệu

| Khu vực | File hoặc điểm chạm chính | Thay đổi |
|---|---|---|
| Header, mobile nav | `components/layout/Header.jsx`, `Header.module.css`, i18n `nav.fullTest` | Mục mới, dropdown, gom nút mobile (J.5) |
| Routes | `routes/appRoutes.jsx` | `/full-test/overview`, `/practice`, `/tests`, `/session/:id`, `/result/:id` |
| Catalog kỹ năng | `test-attempts.repository#states`, `TestListPage.jsx` | Loại lượt con, không báo "đang làm" vì Full Test |
| Resume bài độc lập | `#active`, practice `start` (2 câu DELETE) | Thêm `full_test_attempt_id IS NULL` |
| Lịch sử | `#history`, `LearningHistoryPage.jsx` | Lọc FULL_TEST, dòng cha, mở rộng, tùy chọn gồm lượt con |
| Dashboard học viên | `student-dashboard.service.ts`, `#dashboardAttempts`, `#dashboardCacheState` | Loại cha khỏi biểu đồ kỹ năng, thêm thẻ Full Test, khóa cache gồm FULL_TEST |
| Admin Test Management | `features/admin/tests/TestManagerPage.jsx`, `adminNavigation.js` | Tab Full Test, CRUD bộ |
| Admin Dashboard | `admin-dashboard.repository.ts`, `DashboardSkillFilter.jsx`, `dashboardFormatters.js` | Chuỗi FULL_TEST, khối thống kê; active learners đếm theo lượt con hoặc bài độc lập |
| Ability profile, placement | `ai-shared/ability-profile*.ts`, `placement.ts` | Lượt con EXAM là bằng chứng hợp lệ; loại cha; placement giữ nguyên |
| Personalization | `plan-progress`, `snapshot`, `plan-candidates`, `goals`, `comments`, `report-jobs`, `mistake-*` | Loại cha khỏi số bài; lượt con tính 1 bài (J.3); lộ trình gợi ý bộ FULL_TEST theo mục L.2 |
| Topics, RAG, kho lỗi | các trigger (E.4), `topic-evidence.ts`, `learner-errors.worker.ts` | Bỏ qua cha; lượt con chạy bình thường |
| Chatbot | `chatbot.context.ts` (20 bài gần nhất) | Loại cha, nếu không `learningStats` sẽ gặp component lạ. Thêm 1 dòng tóm tắt "Đã làm N bài tổng hợp, gần nhất B2" |
| Writing/Speaking AI | các worker, `reference-assessment` | Không đổi; trigger `mark_full_test_dirty` báo cha cần tính lại |
| Cache Redis | catalog theo component/purpose | Khóa riêng cho catalog bộ FULL_TEST; xóa khi publish hoặc archive bộ, **và** khi archive một đề con |
| Thông báo | notification `TEST_RESULT` | 1 thông báo khi phiên đủ kết quả; tắt thông báo riêng của lượt con trong phiên |
| Comments theo kỹ năng | `skill_comments.skill` (varchar có CHECK 5 giá trị, không dùng enum), `CommentsModule`, component bình luận frontend | Thêm giá trị `'full-test'` (mục L.1) |
| i18n | `locales/vi.json`, `en.json` | Toàn bộ nhãn mới; kiểm tra 2 file có số khóa khớp nhau |

**Bộ dữ liệu đối soát bắt buộc** (chạy qua API, UI và cache). Một học viên có: 1 bài Reading độc lập đã nộp, 1 phiên thi đủ 5/5, 1 phiên luyện tập dừng ở 2/5.
- Lịch sử "Tất cả": **3 dòng**.
- Lọc Full Test: **2 phiên, 1 hoàn tất**. Mở rộng: 5 + 2 lượt con.
- Lọc Reading (có lượt con): **3 dòng** (1 độc lập, 2 lượt con).
- Số bài cho mục tiêu: **1 + 5 + 2 = 8** nếu theo đề xuất J.3. Dòng cha không được tính.
- Dashboard kỹ năng không có điểm /200.
- Chatbot stats không lỗi.
- Mọi số liệu của bài làm trước migration không đổi.

---

## I. Giai đoạn triển khai và nghiệm thu

Mỗi giai đoạn dừng lại để bạn nghiệm thu, commit tiếng Việt theo task.

| GĐ | Nội dung | Tiêu chí xong |
|---|---|---|
| 0 | **Kiểm kê:** ma trận 5 kỹ năng × 2 purpose về số đề Full hợp lệ (SQL đọc), `max_score` thực tế từng kỹ năng, dữ liệu "C" cũ. Liệt kê đủ truy vấn và trigger ở E.4, E.5. Chốt các quyết định ở J. | Báo cáo `docs/FULL_TEST_GD0_REPORT.md` |
| 0.5 | **Chấm điểm theo chuẩn Aptis** (mục M, L.4): Reading dùng ngưỡng chính thức; Writing và Speaking chấm theo thang Phụ lục H và có điểm /50; policy quy đổi `aptis-productive-scale-v1`. Làm trên nhánh riêng. | Unit test và validator; test DB retry/checkpoint; smoke test AI bằng bài tổng hợp; nghiệm thu trước khi làm Full Test |
| 1 | **DB và hợp đồng:** M1, M2, sửa trigger, kiểu TS, policies (order, eligibility, CEFR) có unit test. | Migration up/down/up trên `_test`; test chặn regression E.5 đạt; dữ liệu cũ không đổi |
| 2 | **Admin:** CRUD, xuất bản và lưu trữ bộ, tab Test Management, cảnh báo đề con, cache catalog. | DB test: publish thiếu hoặc sai kỹ năng bị chặn, version tăng, audit; browser test admin |
| 3 | **Điều phối:** API phiên, lazy tạo lượt con, chuyển phần 60 giây, kết thúc sớm, hạn 7 ngày, unique phiên dở, chặn resume nhầm. | Kịch bản: nộp sớm, hết giờ, F5, 2 tab, đóng tab qua nhiều hạn, gửi trùng, mic bị từ chối, practice xóa nhầm |
| 4 | **Giao diện học viên:** overview, 2 trang danh sách, tự tạo (ngẫu nhiên và tự chọn), xác nhận, dải ngữ cảnh làm bài, chuyển phần, tổng quan phiên. | 6 hành trình × desktop 1280 / mobile 390, EN/VI, sáng/tối |
| 5 | **Chấm và kết quả:** worker tổng hợp, CEFR v1, các trạng thái chờ/thiếu/gợi ý, thông báo, trang kết quả, deep link chi tiết, không mở đáp án sớm. | Unit test làm tròn và biên; ca AI chậm, lỗi, chấm lại; làm Nói khi Viết đang chấm |
| 6 | **Lịch sử, thống kê, cá nhân hóa, chatbot:** mục H. Gồm cả lộ trình gợi ý Full Test (L.2) và bình luận Full Test (L.1). | Bộ dữ liệu đối soát đạt qua API, UI và cache. DB test lộ trình: xếp đúng tuần, không vượt nhịp, hoàn thành việc khi nộp đủ phiên, phiên bỏ dở không được tính |
| 7 | **Phát hành:** responsive admin, zoom 150%, bàn phím; 1 lượt chạy thật có audio và AI; cập nhật README, SESSION_HANDOFF. | CI xanh; có migration mới nên deploy cần duyệt SHA theo `docs/CI_CD_DEVELOP.md` |

---

### Nghiệm thu giai đoạn 1 · 30/11/2026

Nhánh `feature/full-test-foundation` tiếp nối commit `9baeae1` của giai đoạn 0.5. M1 bổ sung enum, M2 dùng lại bảng đề, snapshot và lượt làm bài. PostgreSQL kiểm tra quan hệ cùng học viên và chế độ, giới hạn một con mỗi kỹ năng và một phiên đang làm cho mỗi học viên ở mỗi chế độ. Điều kiện trên bốn trigger loại dòng cha trước khi chạy các hàm xếp job. Khi lượt con đổi kết quả, trigger đánh dấu phiên đã nộp để tính lại.

Hợp đồng TypeScript và policy bao gồm thứ tự, 162 phút mặc định, điều kiện chọn đề theo bộ kiểm tra xuất bản từng kỹ năng, điểm /200, CEFR tổng, vùng một SEM và mẫu tham chiếu Core. SD dùng độ lệch chuẩn tổng thể của các lượt gần nhất theo học viên. Worker cá nhân hóa cập nhật cache tham chiếu với TTL 24 giờ. Lịch sử và trạng thái catalog độc lập bỏ lượt con; thống kê kỹ năng và lộ trình giữ lượt con hợp lệ.

Đã chạy migration up/down/up trên PostgreSQL 17 có pgvector trong database kiểm thử riêng. Fixture gồm một bài Reading độc lập, phiên EXAM 5/5 và phiên PRACTICE 2/5. Kịch bản gọi các service/repository của dashboard học viên và admin, lịch sử, trạng thái catalog, chatbot và dữ liệu cá nhân hóa, kiểm tra queue, FK và rollback có dữ liệu. Lệnh chạy lại là `npm run test:full-test:db` trong backend với `TEST_DATABASE_URL` trỏ vào database riêng có hậu tố `_test` đã chạy migration. Kiểm thử HTTP và giao diện Full Test thuộc các giai đoạn triển khai endpoint và giao diện. Đã chạy thành công 900 unit test backend, 9 kiểm thử hợp đồng HTTP hiện có và hai bộ tích hợp Writing/Speaking. Migration chưa được áp dụng vào database vận hành.

### Nghiệm thu giai đoạn 2 · 30/11/2026

Admin vào Quản lý đề → Full Test, chọn Thi thử hoặc Luyện tập để tạo và tìm bộ đề. Mỗi bộ lưu thứ tự năm phần, ảnh bìa, mô tả và phiên bản đề con đã chọn. Danh sách hiển thị lượt làm, phần còn thiếu và cảnh báo phiên bản. Xem trước mở nội dung snapshot đã ghim bằng màn hình của từng kỹ năng. Khi lưu trữ đề con, hộp xác nhận liệt kê tên các bộ đã xuất bản chịu ảnh hưởng.

API sử dụng lại bảng đề, snapshot, audit và cơ chế làm mới cache catalog hiện có. Việc kiểm tra đủ năm kỹ năng, ghi snapshot và tăng phiên bản khi xuất bản nằm trong cùng giao dịch. Hai quản trị viên sửa cùng phiên bản sẽ nhận cảnh báo xung đột.

Đã kiểm thử vòng đời bộ đề, snapshot, thứ tự, audit và các trường hợp bị từ chối trên PostgreSQL riêng bằng `backend/test/integration/admin-full-tests.ts`. Playwright chạy trên bản build frontend, dùng API giả lập để kiểm tra tạo bộ, đổi thứ tự, lưu nháp và chiều rộng biểu mẫu tại 375, 768 và 1280 px. Giai đoạn tiếp theo triển khai API điều phối phiên học viên.

### Nghiệm thu giai đoạn 3 · 30/11/2026

API `/full-tests/sessions` nhận bộ xuất bản hoặc 5 ID đề của chế độ tự chọn/ngẫu nhiên. API tạo phiên, tìm phiên đang dở, khôi phục trạng thái, mở phần và kết thúc sớm dùng khóa theo học viên, phiên bản tiến độ và snapshot đã ghim. Yêu cầu mở phần trả về `attemptId` để giao diện tiếp tục dùng các endpoint Exam/Practice hiện có. Một lần gửi lại không tạo thêm lượt. Giao diện giai đoạn 4 gọi tạo phiên sau bước kiểm tra micro và mở phần đầu khi học viên bắt đầu.

Thi thử mở theo thứ tự đã lưu, cho bắt đầu ngay trong khoảng chuyển phần 60 giây và đối chiếu hạn bằng giờ PostgreSQL khi trở lại. Phần hết giờ dùng lại hàm nộp bài và chấm đáp án đã lưu. Trong phiên thi, API khóa chatbot, từ điển và kết quả chi tiết. Luyện tập cho mở phần theo thứ tự tùy chọn, giữ các phần đã nộp khi hết hạn 7 ngày. Worker hết hạn hiện có xử lý phiên đến hạn. Kết quả tổng và lịch sử cấp phiên thuộc giai đoạn 5 và 6.

Kiểm thử tích hợp chạy với `npm run test:full-test:sessions` trong backend, yêu cầu PostgreSQL riêng có tên kết thúc bằng `_test` đã chạy migration. Kịch bản tạo dữ liệu mẫu trong DB kiểm thử, mở hai kết nối đồng thời, gửi trùng, khôi phục phiên, đối chiếu mốc 60 giây, mô phỏng đóng tab qua nhiều phần, kết thúc sớm, lưu trữ đề con sau khi bắt đầu và mở bài luyện tập độc lập khi đang có lượt con. Quyền micro thực tế trên trình duyệt sẽ kiểm tra ở giai đoạn giao diện.

### Nghiệm thu giai đoạn 4 · 30/11/2026

Học viên mở Bài tổng hợp từ header, xem tổng quan và chọn Thi thử hoặc Luyện tập. Ô **Tự tạo đề** đứng đầu cả hai danh sách, kể cả khi tìm kiếm, lọc hoặc chuyển trang. Học viên có thể dùng bộ xuất bản, tạo ngẫu nhiên và giữ từng phần khi đổi đề, hoặc tự chọn đủ năm đề theo kỹ năng.

Trước khi bắt đầu, màn xác nhận hiển thị các phần theo thứ tự, thời lượng, quy tắc của phiên và bước kiểm tra loa, micro. Mỗi phần mở bằng màn làm bài kỹ năng hiện có. Khi nộp phần, học viên trở lại luồng phiên để chuyển phần thi hoặc chọn phần luyện tập tiếp theo. Có thể tiếp tục phiên đang dở từ tổng quan hoặc danh sách. Dữ liệu dùng lại cấu trúc của các giai đoạn trước.

Kiểm tra bằng TypeScript backend, build frontend, 110 unit test frontend và Goddesign sweep. Kịch bản Playwright trong `frontend/tests/learner-full-test.browser.mjs` chạy sáu luồng vào bài trên desktop 1280 px và mobile 390 px (EN sáng, VI tối). Bài kiểm tra dùng API giả lập và thiết bị âm thanh ảo. Nghiệm thu với tài khoản, bộ đề đã xuất bản và loa/micro thật là bước kiểm tra trên môi trường triển khai. Kết quả CEFR tổng hợp thuộc giai đoạn 5.

### Nghiệm thu giai đoạn 5 · 01/12/2026

Khi học viên nộp đủ năm hợp phần, trang kết quả dùng chung khung của Reading và cơ chế theo dõi chấm bài của Writing/Speaking. Phiên lưu điểm Core /50, tổng bốn kỹ năng /200 khi đủ điểm quy đổi và CEFR ước tính theo chính sách ở C.3. Trang giải thích trường hợp chưa đủ dữ liệu, chấm lỗi hoặc đã dùng gợi ý, và cho mở kết quả từng kỹ năng, làm lại bộ đề hoặc hỏi trợ lý về một lượt con.

Worker dùng hàng đợi trên dòng cha. Khi học viên mở kết quả trước lượt quét, API cập nhật ngay trong giao dịch. Mỗi phiên đủ kết quả nhận một thông báo trong hệ thống. Trạng thái và điểm được đối chiếu lại sau khi chấm lại. Kịch bản PostgreSQL kiểm tra quyền sở hữu phiên, khóa kết quả trước khi nộp đủ, thay đổi trạng thái AI, chấm lại, chống gửi trùng thông báo và bắt đầu Speaking khi Writing còn đang chấm. Playwright kiểm tra hai kích thước 390 và 1280 px với API giả lập. Các bài kiểm thử dùng dữ liệu chấm mẫu, không gọi nhà cung cấp AI.

### Giai đoạn 6 · 01/12/2026

Lịch sử thi và luyện tập mặc định hiển thị mỗi phiên Full Test một lần. Mở rộng phiên để xem các hợp phần hoặc lọc theo kỹ năng để xem lượt con. Bộ lọc Full Test hỗ trợ nguồn đề và trạng thái phiên. Dashboard học viên hiển thị số phiên đã bắt đầu, số hoàn thành và diễn biến CEFR. Dashboard quản trị có thống kê vòng đời của phiên. Thống kê kỹ năng và tiến độ mục tiêu tính từ lượt con đã nộp, không cộng thêm dòng cha.

Kiểm thử PostgreSQL trên database riêng đã đối chiếu một lượt Reading độc lập, một phiên thi có năm hợp phần và một phiên luyện tập có hai hợp phần.

### Sửa chữa giai đoạn A · 01/12/2026

Theo quyết định A.12, giữ cách chấm Speaking Part theo rubric của từng task, điểm số và điểm tối đa của Writing độc lập, khóa cache Speaking theo phiên bản rubric/model và phiên bản snapshot, prompt báo cáo mới. Khi job cũ được xử lý lại, cache cũ có thể không dùng được và phát sinh chi phí AI. Đợt sửa này không chạy chấm lại hàng loạt bài cũ.

Migration `1760000028200` sửa hàng đợi và các phiên chưa mở phần đầu. Khi triển khai cần duyệt SHA theo `docs/CI_CD_DEVELOP.md`. CI build frontend và hook pre-push chạy cùng lệnh. Sau khi clone có thể kích hoạt hook bằng `git config core.hooksPath .githooks`.

Nghiệm thu kỹ thuật giai đoạn A: backend đạt TypeScript và 67/67 unit test trong 11 suite liên quan. Migration đã chạy tiến, lùi và tiến lại trên PostgreSQL riêng có hậu tố `_test`. Các kịch bản tích hợp kiểm tra phiên, khóa kết quả, kết thúc sớm, tự mở phần đầu và xuất bản lại đã đạt. Frontend build thành công; ba bộ Playwright cho admin, học viên và kết quả dùng API giả lập đều đạt. Goddesign sweep đạt trên tám tệp giao diện. Chưa triển khai migration lên database chạy ứng dụng.

### Sửa chữa giai đoạn B · 01/12/2026

API lượt làm và kết quả thi/luyện tập trả `fullTest` cho lượt con, gồm phiên cha, chế độ, trạng thái, thứ tự kỹ năng, vị trí, các phần đã nộp và dấu hiệu phần cuối. Bài độc lập nhận `fullTest: null`. Header, footer, hộp xác nhận và nút quay lại dùng các props của luồng đang hiển thị. Dải tiến độ nằm dưới header; đường dẫn vào lượt làm chỉ cần ID và chế độ luyện tập khi áp dụng.

PostgreSQL: đã kiểm tra mở, nộp và đọc kết quả của năm kỹ năng ở cả EXAM và PRACTICE. Playwright: luồng học viên tại 390 và 1280 px, tiếng Anh và tiếng Việt, giao diện sáng/tối; sửa tham số URL thành phần 5 vẫn hiển thị vị trí do API trả về. Các kịch bản trình duyệt dùng API giả lập. Giai đoạn B không yêu cầu migration mới.

## J. Quyết định cần bạn duyệt

Trạng thái: **tất cả đã duyệt ngày 30/11/2026.**

1. ✅ **Tên và thứ tự:** FULL TEST / BÀI TỔNG HỢP, dropdown Tổng quan · Luyện tập · Thi thử. Thứ tự mặc định Core → Đọc → Nghe → Viết → Nói; admin đổi được cho từng bộ có sẵn (L.3).
2. ✅ **Đã duyệt 30/11. Database không thêm bảng:** FULL_TEST trong enum `skill_component`, bộ đề là dòng `tests`, phiên là dòng cha trong `test_attempts`, cột `full_test_attempt_id`, `snapshot_id` cho phép NULL khi là dòng cha (mục E).
3. ✅ **Đã duyệt 30/11. Đơn vị "bài":** mỗi lượt con đã nộp tính 1 bài, dòng cha không được tính.
4. ✅ **Nhịp thi:** Thi thử chuyển phần tối đa 60 giây rồi tự bắt đầu phần sau. Luyện tập được nghỉ, chọn thứ tự, hạn 7 ngày, tiếp tục theo hợp phần.
5. ✅ **Đã duyệt 30/11. Mobile:** gom 5 kỹ năng vào nút "Kỹ năng" (mở sheet chọn kỹ năng). Thanh đáy còn Home · Kỹ năng · Full Test · Dictation.
6. ✅ **Đưa cả 4 phần vào v1:** bình luận Full Test (L.1), lộ trình gợi ý Full Test (L.2), admin cấu hình thứ tự phần (L.3), tinh chỉnh band bằng Core (L.4).
7. ✅ **CEFR v1:** trung bình làm tròn 4 band, nửa bậc làm tròn lên (đã đối chiếu tài liệu chính thức); trên B2 ghi C. ✅ **Tinh chỉnh bằng Core theo Technical Manual v2.2** (SEM Bảng 12; Core ≥ mean + 1 SD). Mean/SD Core tính từ dữ liệu AptiMate, N ≥ 30 (L.4). Writing và Speaking có điểm /50 theo mục M. Chỉ hiện /200 khi cả 4 kỹ năng đã quy về /50. Phiên luyện tập có dùng gợi ý thì ẩn CEFR tổng.

8. ✅ **Chấm Writing/Speaking có điểm /50** theo thang Phụ lục H và quy đổi `aptis-productive-scale-v1` (mục M). Làm ở GĐ 0.5, trước Full Test.

## L. Bổ sung phạm vi v1 (duyệt 30/11)

### L.1 Bình luận cho Full Test

- **DB** (thêm vào M2): mở rộng CHECK của `skill_comments.skill` thêm `'full-test'`. Đây chỉ là đổi constraint, không thêm bảng. Kiểm tra hàm trigger `skill_comments_validate` không cố định danh sách skill; nếu có thì cập nhật cùng lúc. `down` từ chối chạy nếu đã có bình luận `'full-test'`.
- **Backend:** `CommentsModule` chấp nhận `skill='full-test'` trong DTO. Giữ nguyên quy tắc hiện hành: 2 cấp, đọc công khai, gửi cần đăng nhập, xóa mềm, tối đa 2.000 ký tự, 10 lần/phút.
- **Giao diện:** khu thảo luận ở cuối `/full-test/overview`. Thi thử và Luyện tập dùng chung một luồng thảo luận, giống cách các kỹ năng đang làm. **Ẩn trên màn làm bài và màn chuyển phần** của Thi thử.
- **Kiểm thử:** thêm `'full-test'` vào test DB và browser test bình luận hiện có.

### L.2 Lộ trình cá nhân hóa gợi ý Full Test

**Dữ liệu:** dùng nguyên `study_plan_items`. Việc gợi ý có dạng `activity_type='TEST'`, `component='FULL_TEST'`, `test_id` = id bộ có sẵn. Dạng này thỏa `plan_item_shape_ck` hiện tại. Không thêm enum hay bảng.

**Quy tắc xếp (RULE, AI phải tuân theo cùng quy tắc):**
- Chỉ áp cho mục tiêu từ **14 ngày** trở lên, chỉ dùng bộ có sẵn đã xuất bản, chế độ **Thi thử**.
- Tối đa **1 việc Full Test mỗi tuần**. Mặc định đặt ở tuần chứa MIDTERM và tuần cuối mục tiêu, để báo cáo giữa kỳ và FINAL có một mốc đo CEFR tổng.
- Ngày có Full Test thì không xếp thêm việc TEST khác, vì bài kéo dài khoảng 162 phút. Vẫn cho phép VOCAB_REVIEW.
- **Kiểm tra nhịp:** một việc Full Test chiếm **5 bài** trong phép tính nhịp (`GOAL_PACE_TOO_HIGH`), đúng với đơn vị đếm đã duyệt.
- Ưu tiên bộ học viên chưa làm. Nếu đã làm hết thì chọn bộ làm lâu nhất. Nếu không có bộ hợp lệ thì không xếp và ghi `retrieval_gaps` với lý do `FULL_TEST_UNAVAILABLE`.

**Hoàn thành:**
- Việc được tính xong khi có một phiên cha `SUBMITTED` của đúng bộ đó (`snapshot.test_id = item.test_id`) nộp trong tuần của lộ trình, kể cả làm sớm hơn ngày xếp lịch (theo quy tắc S1). Phiên `ABANDONED` không được tính.
- 5 lượt con vẫn cộng 5 bài vào mục tiêu như đã duyệt. Lượt con **không** tự hoàn thành việc TEST kỹ năng khác cùng ngày, trừ khi đúng `test_id` của việc đó.

**AI và báo cáo:**
- Danh sách ứng viên gửi AI có thêm loại FULL_TEST; validator chặn việc vượt quy tắc ở trên.
- Snapshot báo cáo có thêm tóm tắt `fullTests` (số phiên, CEFR tổng gần nhất). Tăng `SNAPSHOT_VERSION` và prompt version WEEKLY/FINAL lên số kế tiếp; GĐ0 ghi giá trị hiện hành để không dùng lại số cũ. Báo cáo READY cũ không viết lại.

**Giao diện:**
- `StudyPlanCard` hiện việc Full Test với icon riêng, thời lượng khoảng 162 phút, nút **Bắt đầu** dẫn tới màn xác nhận của bộ đó (`/full-test/tests?set=<id>`).
- Nhắc học hằng ngày (GĐ5) có mẫu câu riêng cho ngày Full Test.

### L.3 Admin cấu hình thứ tự phần

- **Dữ liệu:** thứ tự lưu trong `tests.part_contents.order` khi là nháp, và ghim vào `test_snapshots.snapshot.order` khi xuất bản. Mỗi phiên copy thứ tự đó vào `progress.order`. Không đổi schema.
- **Validation:** `order` phải là hoán vị đúng 5 hợp phần. Đổi thứ tự của bộ đã xuất bản thì tạo version mới; phiên đang làm vẫn giữ thứ tự cũ.
- **Bài tự tạo** (Ngẫu nhiên hoặc Tự chọn) dùng thứ tự mặc định Core → Đọc → Nghe → Viết → Nói. Luyện tập vẫn cho chọn phần bất kỳ chưa làm.
- **Giao diện admin:** danh sách 5 dòng có nút ↑/↓ (dùng được bằng bàn phím, có `aria-label`) và nút "Khôi phục mặc định". Kéo thả là tùy chọn, không bắt buộc. Thứ tự hiện ở danh sách bộ, ở trang xem trước, và ở màn xác nhận của học viên.
- **Ảnh hưởng tới điểm:** thứ tự không ảnh hưởng điểm hay CEFR. Phần tương ứng ở G.5 và G.7 hiển thị theo `progress.order`.

### L.4 Tinh chỉnh band bằng Core: theo đúng *Aptis General Technical Manual v2.2*

Nguồn: *Aptis General Technical Manual v2.2* (O'Sullivan, Dunlea, Spiby, Westbrook, Dunn; British Council), bản PDF người dùng cung cấp `/home/vmms/aptis_technical_manual_v_2.2_final.pdf`. Mục 4.4.4 và 4.4.5, tr. 32–34; Bảng 13, tr. 36.

**Quy tắc nguyên văn (tr. 34):** *"The Core language knowledge component score is drawn upon in CEFR level allocation when a test taker achieves a score on one of the main skills components that falls within one standard error of measurement (SEM) of a CEFR level boundary. [...] To receive this upgrade, they should perform significantly above the average on the Core component (set as one standard deviation above the mean)."*

**Bảng 12 (tr. 33): SEM chính thức trên thang 0–50**

| Core G&V | Listening | Reading | Speaking | Writing |
|---:|---:|---:|---:|---:|
| 2,97 | 3,83 | 4,03 | 3,7 | 2,0 |

**Ngưỡng CEFR (Bảng 13, tr. 36)** trùng với *Aptis Scoring System*: Listening 8/16/24/34/42, Reading 8/16/26/38/46, Writing 6/18/26/40/48, Speaking 4/16/26/41/48.

**Thuật toán cho mỗi kỹ năng R/L/S/W** (policy `fulltest-cefr-v1`):
1. Quy điểm kỹ năng về thang 0–50: `s = điểm × 50 / max_score`.
2. Xác định band thô theo Bảng 13.
3. Gọi `cut` là ngưỡng của band ngay trên. Nếu `cut − SEM_kỹ năng ≤ s < cut`, kỹ năng đang ở **vùng xám**.
4. Nếu đang ở vùng xám **và** điểm Core quy về /50 `≥ mean_Core + 1 × SD_Core`, nâng **1 bậc**. Ngược lại giữ band thô. Không bao giờ hạ band, và không nâng quá C.
5. CEFR tổng = trung bình làm tròn 4 band **sau** khi tinh chỉnh (Scoring System tr. 10; Manual tr. 34).

Vùng xám tính từ số liệu chính thức. Với điểm nguyên:

| Kỹ năng | Ví dụ ngưỡng | Vùng xám |
|---|---|---|
| Listening | B2 34 | 30,17–33,99 → điểm **31–33** |
| Reading | B2 38 | 33,97–37,99 → điểm **34–37** |
| Speaking | B2 41 | 37,3–40,99 → điểm **38–40** (khớp ví dụ "40/50 là điểm vùng xám" ở Scoring System tr. 9) |
| Writing | B2 40 | 38–39,99 → điểm **38–39** |

**Hai chỗ tài liệu chưa cho đủ số, và cách đã chọn (duyệt 30/11, người dùng giao cho Claude chọn):**
- **Trung bình và SD của Core: chọn cách (a), có dự phòng (b).**
  - Mean và SD được tính từ các lượt Core **Full, chế độ EXAM, đã nộp, có `method='OBJECTIVE'`**, mỗi học viên chỉ lấy **lượt gần nhất** để người làm nhiều lần không chiếm tỷ trọng lớn. Không tính tài khoản ADMIN, vì admin không làm Exam.
  - Cần **N ≥ 30** học viên. Nếu chưa đủ thì **không nâng band** và hiện lý do "Chưa đủ dữ liệu tham chiếu Core (N/30)".
  - Giá trị tham chiếu được tính lại trong mỗi chu kỳ của personalization worker và cache Redis 24 giờ. Không cần bảng mới, vì đây là truy vấn tổng hợp trên `test_attempts`.
  - Khi chốt kết quả, phiên lưu **bản chụp** `{mean, sd, n, computedAt}` vào `result.coreReference`. Kết quả cũ không đổi khi dữ liệu tăng; chỉ tính lại khi có revision mới.
  - Lý do chọn: manual quy định ngưỡng là "1 SD trên trung bình của Core", tức một thống kê của tổng thể thí sinh. Dùng tổng thể thí sinh AptiMate là cách duy nhất làm đúng phương pháp mà không tự đặt số.
  - Giới hạn phải ghi trên giao diện: "Mức tham chiếu Core tính từ thí sinh AptiMate (N = …), không phải tổng thể thí sinh British Council."
- **Writing và Speaking chưa có điểm /50 theo thang British Council:** xử lý ở mục **M** (đã duyệt bổ sung). Sau mục M, Writing và Speaking đều có điểm 0–50, nên cả 4 kỹ năng tinh chỉnh được bằng Core và tổng /200 hiển thị được.

**Lưu trong `result.components[]`:** `scaleScore`, `cefrRaw`, `cefr`, `greyZone`, `adjustedByCore`, `sem`. Lưu trong `result.coreReference`: `{mean, sd, n, computedAt, source}`.

**Hiển thị:** "Nghe: B1 → **B2** (điểm 33 nằm trong vùng sai số dưới ngưỡng B2 = 34; Ngữ pháp & Từ vựng đạt mức cao, theo quy tắc của British Council)". Toàn bộ kết quả vẫn gắn nhãn "ước tính", vì AptiMate dùng điểm thô quy tỷ lệ, không phải điểm quy đổi (scale score) của British Council.

**Unit test:** đúng `cut − SEM`, ngay dưới `cut − SEM`, đúng `cut`; Core đúng `mean + SD`; band C không nâng tiếp; Writing không có điểm; N < 30; phiên có dùng gợi ý; `max_score` khác 50.

**Quyết định liên quan (đã duyệt 30/11):**
1. **Không dùng mức A0.** Thang mức chỉ gồm A1, A2, B1, B2, C. Điểm thấp hơn ngưỡng A1 vẫn xếp A1 như code hiện tại, nhưng nếu là bài trắng hoặc thiếu bằng chứng thì không ước tính (C.3 mục 6). Quy đổi bậc: A1=1 … C=5.
2. **Reading chuyển sang ngưỡng chính thức Aptis General 2020:** A1 8, A2 16, B1 26, B2 38, C 46 trên thang /50.
   - Đề Reading có `max_score` khác 50 thì quy tỷ lệ: `điểm × 50 / max_score`, rồi so với ngưỡng. Lý do quy tỷ lệ được ghi trong `policyVersion` mới `APTIS_GENERAL_2020_READING`.
   - Làm thành **task riêng ở GĐ1**, trước khi làm Full Test. Áp cho mọi chỗ dùng `readingCefrEstimate`: kết quả Reading, lịch sử, dashboard, ability profile, Full Test.
   - Hàm hiện tính band khi đọc và không lưu vào DB ("Response-only estimate"), nên **bài cũ sẽ tự hiển thị theo ngưỡng mới**, không phải migrate dữ liệu. Báo cáo cá nhân hóa READY cũ giữ nguyên nội dung đã sinh. Test cập nhật theo bảng mới.
3. Kết quả Full Test luôn lưu `cefrRaw` và `policyVersion` cho từng kỹ năng, để sau này đổi chính sách vẫn truy vết được.

### L.5 Ảnh hưởng tới giai đoạn triển khai

| GĐ | Bổ sung |
|---|---|
| 1 | Đổi CHECK `skill_comments`; policy L.4 kèm unit test; validation hoán vị `order` |
| 2 | Admin chỉnh thứ tự phần, preview theo thứ tự |
| 5 | Kết quả có hiển thị điều chỉnh nhờ Core |
| 6 | Lộ trình gợi ý Full Test (RULE, AI, validator, snapshot/prompt version, StudyPlanCard, nhắc học); bình luận Full Test |

Ước tính khối lượng tăng khoảng 4–5 ngày công so với phạm vi trước, chủ yếu ở L.2.

## M. Nâng cấp AI chấm Writing và Speaking có điểm /50 (duyệt 30/11)

### M.1 Căn cứ chính thức và phần tài liệu không công bố

Nguồn: Technical Manual v2.2, mục 4.4.3.3 (tr. 28–29) và Phụ lục H (tr. 90–96).

- **Thang chấm từng task:** Writing Task 1 chấm 0–3; Writing Task 2, Task 3 và Speaking Task 1–3 chấm 0–5; Task 4 của cả hai kỹ năng chấm 0–6. Mỗi mức điểm có mô tả và **gắn mức CEFR con** (Phụ lục H):

| Task | Mức 0 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|---|
| Writing T1 (0–3) | A0 | A1.1 | A1.2 | trên A1 | | | |
| Writing T2 (0–5) | A0 | A1.1 | A1.2 | A2.1 | A2.2 | B1 trở lên | |
| Writing T3 (0–5) | dưới A2 | A2.1 | A2.2 | B1.1 | B1.2 | B2 trở lên | |
| Writing T4 (0–6) | dưới B1 | B1.1 | B1.2 | B2.1 | B2.2 | C1 | C2 |
| Speaking T1 (0–5) | A0 | A1.1 | A1.2 | A2.1 | A2.2 | B1 trở lên | |
| Speaking T2, T3 (0–5) | dưới A2 | A2.1 | A2.2 | B1.1 | B1.2 | B2 trở lên | |
| Speaking T4 (0–6) | dưới B1 | B1.1 | B1.2 | B2.1 | B2.2 | C1 | C2 |

- Mức 3–4 là thể hiện **đúng mức mục tiêu** của task; mức 1–2 là dưới mục tiêu; mức cao nhất là vượt mục tiêu (tr. 28). Mỗi task được chấm **tổng thể (holistic)** cho cả task: ví dụ Speaking Task 1 xét cả 3 câu, Writing Task 1 xét cả 5 câu, Writing Task 4 xét cả 2 email.
- Manual chỉ nói điểm task *"are subsequently weighted automatically … tasks targeted at a higher level are weighted more"* (tr. 29), và điểm 0–50 là điểm quy đổi, không phải điểm thô (Scoring System tr. 3). **Trọng số và bảng quy đổi điểm thô sang 0–50 không được công bố.**
- Vì vậy, điểm /50 của AptiMate là **quy đổi do AptiMate xây dựng**, và chỉ dùng hai bảng chính thức: mức CEFR con của từng điểm task (Phụ lục H) và ngưỡng 0–50 của từng mức (Bảng 13). Mọi nơi hiển thị đều ghi "điểm ước tính".

### M.2 AI chấm gì (đổi hợp đồng đầu ra)

- Mỗi Part/task, AI trả **một điểm task theo đúng thang Phụ lục H**: `taskRating` (số nguyên trong phạm vi thang của task), `ratingDescriptorLevel` (ví dụ `B1.2`), và lý do có dẫn chứng.
  - Writing: dẫn chứng dùng `evidenceIds` hiện có.
  - Speaking: dẫn chứng dựa trên audio và transcript hiện có.
- Phần mô tả thang của Phụ lục H được đưa nguyên văn (tiếng Anh) vào rubric:
  - Writing: thay `writing-cefr-descriptors-v1.ts` bằng `aptis-writing-scales-v1.ts`.
  - Speaking: tạo mới `aptis-speaking-scales-v1.ts`.
- Validator kiểm tra:
  - điểm nằm trong phạm vi thang;
  - mức CEFR con khớp với điểm đã chọn;
  - Part bỏ trống hoặc không có lời nói thì điểm 0, do server tự đặt, không gọi AI.
- **Giữ nguyên toàn bộ nhận xét hiện có**: tiêu chí, điểm mạnh/yếu, sửa lỗi, nhận xét theo câu. Đây chỉ là thêm trường điểm.
- **Writing:** luồng chấm theo Part có checkpoint hiện tại khớp đúng mô hình 1 điểm cho mỗi task. Bước tổng hợp không còn tự quyết CEFR; CEFR tính từ điểm (M.3). AI vẫn trả `aiCefrOpinion` để đối chiếu.
- **Speaking:** bỏ công thức /50 cũ (trung bình 4 tiêu chí 0–100 của từng câu × 0,5). Vẫn giữ điểm tiêu chí theo câu để làm phản hồi chi tiết. CEFR không còn do AI tự gán, mà tính từ điểm /50 theo Bảng 13, giống 3 kỹ năng kia. Tài liệu `SPEAKING_FULL_TEST_CEFR_POLICY.md` được cập nhật tương ứng.
- **Version:** Writing prompt `writing-prompt-v5-aptis-scales`, rubric `aptis-writing-scales-v1`; Speaking `speaking-rubric-v7-aptis-scales`. Input hash đổi theo version, nên checkpoint cũ không bị tái dùng nhầm. Provider Groq tham khảo (`reference-assessment`) dùng cùng hợp đồng.

### M.3 Quy đổi điểm task sang 0–50 (policy `aptis-productive-scale-v1`)

1. **Mỗi task cho một mức bằng chứng:** đổi `taskRating` sang mức CEFR con theo bảng M.1, rồi sang vị trí trên thang 0–50 theo khoảng của mức đó trong Bảng 13 (của chính kỹ năng):
   - mức `X.1` = `cut(X) + 0,25 × độ rộng(X)`
   - mức `X.2` = `cut(X) + 0,75 × độ rộng(X)`
   - mức "X trở lên" (điểm vượt mục tiêu) = `cut(X) + 0,25 × độ rộng(X)`
   - C1 và C2 của Task 4 đều thuộc mức "C" của General: C1 = 49, C2 = 50
   - "dưới mục tiêu" nhưng có ngôn ngữ = giữa khoảng của mức thấp hơn
   - không có ngôn ngữ = 0
2. **Ghép các task theo nguyên tắc "task mục tiêu cao được tính nặng hơn"** (tr. 29), không lấy trung bình phẳng. Lấy trung bình phẳng sẽ kéo thí sinh B2 xuống, vì Task 1 có trần là A2.
   - Gọi **task quyết định** là task có mức mục tiêu cao nhất mà thí sinh đạt **≥ mức mục tiêu**, tức điểm ≥ 3.
   - Điểm kỹ năng là vị trí 0–50 của task quyết định.
   - Nếu không task nào đạt mục tiêu, lấy vị trí cao nhất trong các task.
3. **Kiểm tra nhất quán:** nếu một task có mục tiêu **thấp hơn** task quyết định mà lại dưới mục tiêu (điểm ≤ 2), hạ 1 mức con. Ví dụ B2.1 thành B1.2, B1.1 thành A2.2.
4. Làm tròn tới số nguyên 0–50, lưu vào `test_attempts.score` với `max_score = 50`. `estimated_cefr` lấy theo Bảng 13 từ điểm đó, nên CEFR và /50 luôn nhất quán.
5. **Bài theo Part (Practice):** lưu và hiển thị điểm task, ví dụ "Part 3: 4/5 (B1.2)", **không** quy ra /50 và không có CEFR kỹ năng, giữ đúng quy tắc hiện hành.
6. **Đối chiếu:** nếu `aiCefrOpinion` lệch quá 1 bậc so với CEFR tính từ điểm, gắn cờ `SCALE_CEFR_MISMATCH` cho trang admin rà soát. Không thay kết quả.

Ví dụ Writing (ngưỡng Bảng 13: B1 26–39, B2 40–47):
- T1 = 3, T2 = 5, T3 = 4, T4 = 3: task quyết định là T4 (B2.1) → 40 + 0,25 × 8 = **42 → B2**.
- T1 = 3, T2 = 4, T3 = 3, T4 = 1: task quyết định là T3 (B1.1) → 26 + 0,25 × 14 = 29,5 → **30 → B1**.
- T1 = 3, T2 = 2, T3 = 3, T4 = 0: task quyết định là T3 (B1.1), nhưng T2 dưới mục tiêu nên hạ 1 mức con xuống A2.2 → 18 + 0,75 × 8 = **24 → A2**.

### M.4 Dữ liệu, tương thích và kiểm thử

- **Không cần migration:** điểm task lưu trong `result.writing.taskRatings` và `result.speaking.taskRatings`; `score/max_score` đã có cột. Speaking đã có ràng buộc cấm CEFR ở Part, vẫn giữ.
- **Bài cũ không tự chấm lại.** Kết quả cũ giữ nguyên và gắn `scorePolicy: legacy`. Học viên chấm lại qua chức năng retry hiện có thì dùng chính sách mới. Có thể thêm lệnh admin để chấm lại có chủ đích, mặc định chỉ chạy thử (dry-run), vì việc này tốn quota AI.
- **Ảnh hưởng nơi khác:** bài mới có `score` /50 nên dashboard, ability profile, lịch sử và chatbot hiển thị được điểm Writing. Kiểm tra lại các nơi đang giả định Writing không có điểm (`writingSummary`, `WritingResultPage`, `dashboardFormatters`).
- **Kiểm thử:**
  - Unit test cho bảng mức con, vị trí trên thang, task quyết định, quy tắc hạ mức, làm tròn, bài bỏ trống, Part practice.
  - Validator từ chối điểm ngoài thang hoặc mức con không khớp.
  - Test DB cho retry và checkpoint với version mới.
  - Smoke test AI thật trên bài mẫu tổng hợp, không dùng bài học viên.
- **Kiểm định chất lượng (khuyến nghị, chưa bắt buộc):** để biết AI chấm có đúng không, cần một tập nhỏ bài Writing/Speaking có giáo viên chấm theo Phụ lục H, rồi so độ khớp điểm task (khớp đúng và lệch ±1). Quy đổi ở M.3 chỉ bảo đảm **nhất quán với bảng chính thức**, không chứng minh được AI chấm đúng.

### M.5 Vị trí trong lịch triển khai

Thêm **GĐ 0.5** ngay sau kiểm kê và trước GĐ1 của Full Test, làm trên một nhánh riêng:
1. Reading chuyển sang ngưỡng chính thức (L.4).
2. Writing chấm theo thang Phụ lục H và có điểm /50.
3. Speaking chấm theo thang Phụ lục H và có điểm /50.

Dừng để nghiệm thu, rồi mới làm Full Test. Lý do: kết quả Full Test, tinh chỉnh bằng Core và tổng /200 đều phụ thuộc vào ba thay đổi này. Ước tính 4–6 ngày công.

### M.6 Kết quả triển khai ngày 30/11/2026

Giai đoạn 0.5 đã triển khai trên nhánh `feature/aptis-assessment-scales`. Rubric của tám task lấy từ Appendix H, trang 90–96 trong Technical Manual v2.2. Writing của Gemini và Groq dùng chung bộ kiểm tra điểm task, mức mô tả và ID dẫn chứng. Speaking dùng audio để chấm toàn diện. Groq Speaking hiện chỉ nhận transcript nên chỉ cung cấp phản hồi tham khảo dựa trên văn bản.

Bài toàn kỹ năng lưu điểm ước tính /50, bài một Part lưu điểm trên thang của task. Máy chủ tính CEFR theo policy ở M.3. Dashboard quản trị liệt kê tối đa 20 lượt có chênh lệch hơn một bậc trong khoảng thời gian đang xem. Bài Writing và Speaking đã hoàn thành giữ điểm gốc. Với Reading, kết quả, lịch sử và hồ sơ năng lực dùng ngưỡng mới khi đọc dữ liệu theo L.4. Không cần migration.

Đã kiểm tra 264 ca backend liên quan, 24 ca frontend và 5 kịch bản trình duyệt với dữ liệu mẫu. PostgreSQL riêng đã kiểm tra retry, khôi phục checkpoint, bài trống, exam, practice và ràng buộc Speaking Part. Bài Writing tổng hợp có điểm task 3, 5, 4, 3 cho kết quả 42/50, B2. Đã kiểm tra TypeScript và build frontend.

**Nghiệm thu model thực tế được hoãn theo yêu cầu.** Sau khi chọn model triển khai, có thể nộp một bài Writing mẫu và một bài Speaking có audio để kiểm tra độ phù hợp của điểm và dẫn chứng. Chất lượng nhận định của model trên bài người học chưa được kiểm định với giám khảo.

## K. Nguồn đã đối chiếu

- **Aptis General Technical Manual v2.2** (thêm: mục 4.4.3.3 thang chấm task, tr. 28–29; Phụ lục H mô tả thang Speaking/Writing, tr. 90–96), bản PDF người dùng cung cấp `/home/vmms/aptis_technical_manual_v_2.2_final.pdf`: Bảng 12 SEM (tr. 33), mục 4.4.5.1 quy tắc Core 1 SEM / +1 SD (tr. 33–34), 4.4.5.2 CEFR tổng (tr. 34), Bảng 13 ngưỡng (tr. 36)

- **Aptis Scoring System v2.0** (K. Dunn, British Council, 2020), bản PDF người dùng cung cấp `/home/vmms/aptis_scoring_system_v2.0.pdf`, đã đọc toàn văn: thang 0–50, CEFR tổng làm tròn trung bình, vùng xám 1 S.E.M., ngưỡng CEFR Aptis General 2020 (Phụ lục tr. 13)

- [Aptis ESOL scoring document](https://www.britishcouncil.org/sites/default/files/aptis_esol_scoring_document.pdf): CEFR tổng là trung bình làm tròn các mức kỹ năng, /200, cách dùng Core
- [Aptis Scoring System v2.1](https://www.britishcouncil.org/sites/default/files/aptis_scoring_system_v2.1.pdf)
- [Results & scoring, British Council](https://www.britishcouncil.org/exam/english/aptis/why-choose-aptis/results-scoring)
- [Aptis ESOL results: A1–B2, vượt B2 ghi C1](https://www.britishcouncil.org.tr/en/exam/aptis-esol/results)
- [Aptis General guide for teachers 2023](https://www.britishcouncil.org/sites/default/files/aptis_general_guide_for_teachers_2023.pdf): bảng cấu trúc và thời gian
- [Aptis ESOL General candidate guide (VN)](https://www.britishcouncil.vn/sites/default/files/aptis_esol_general_candidate_guide_2023_a4_0.pdf)
- [Aptis Reading test page](https://britishcouncil.org/exam/aptis/reading): 35 phút, 4 phần

## Cập nhật giao diện Full Test ngày 01-12-2026

Giai đoạn sửa C cập nhật điều hướng, danh sách thi và luyện tập, trình chọn đề, kiểm tra thiết bị, phiên làm bài và kết quả. Lịch sử phân biệt lượt Full Test và lượt kỹ năng. Dashboard học viên và quản trị dùng bộ lọc và màu kỹ năng chung. Trang kết quả nhận các ngưỡng CEFR từ chính sách chấm của backend.

Kiểm thử giao diện bằng Chromium với dữ liệu API mô phỏng ở chiều rộng 1280, 768 và 390 px, mỗi kích thước có cả tiếng Việt và tiếng Anh. Hai bộ kiểm thử nằm trong `frontend/tests/learner-full-test.browser.mjs` và `frontend/tests/full-test-stage-c.browser.mjs`.

## Giai đoạn sửa D · 01-12-2026

Đã tách module Full Test, repository bộ đề và phiên, DTO, guard và chính sách CEFR. Các bài thi và luyện tập độc lập dùng lại luồng làm bài hiện có. Full Test dùng chung ngưỡng Aptis General với các kỹ năng, dùng chung hàm ghi thông báo trong giao dịch và giữ riêng điểm Speaking Part và Writing trong lịch sử. Phiên luyện tập tổng hợp đã đóng từ chối cả yêu cầu mở lại lượt con cũ.

CI sử dụng PostgreSQL pgvector và database có hậu tố `_test`. Các kiểm tra bao gồm migration, bộ đề của quản trị viên, khóa phiên, quyền sở hữu, đồng bộ thời hạn, chấm tổng, lịch sử và mười luồng làm bài độc lập (năm kỹ năng nhân hai chế độ). Giai đoạn này không có migration mới.
