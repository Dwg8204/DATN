# Nghiệm thu offline GĐ4 — chấm Writing và Speaking

Ngày 08/12/2026, nhánh `grading-grammar-evidence-v2`.

## S13 và tầng phụ

19 ca dùng quan sát tổng hợp cố định trong `backend/src/features/productive-evidence/testing/observations.json`. Các quan sát được tách từ bộ mô phỏng trước đây. Khi chạy lại, chương trình tính dẫn chứng từ bài làm, đưa quan sát vào cổng chấm thật của backend rồi so kết quả với kỳ vọng. Test kiểm tra đủ khóa cho cả 19 ca, đổi tên ca mà giữ quan sát và thay quan sát trên cùng một ca.

Test Writing Part 4 kiểm tra lần lượt thiếu một tiêu chí (4/6), đủ tiêu chí và có dẫn chứng vượt mức C1 (5/6), có dẫn chứng vượt mức C2 (6/6), rồi áp lỗi cùng văn phong cho hai email (tối đa 4/6). Một test riêng kiểm tra dẫn chứng chép từ câu hỏi. Các bộ test từ GĐ1–3 kiểm tra trần ngữ pháp, câu W2 thiếu cấu trúc câu, câu né tránh học thuộc, bài lạc đề và xử lý lỗi khi các Part chạy song song.

| Nhóm ca tầng phụ | Điểm theo Part |
| --- | --- |
| Ca mốc W1, W2, W3, W4 | 3, 4, 4, 4 |
| Ca mốc S1, S2, S3, S4 | 4, 4, 4, 4 |
| Ba bản viết lại A2, B1, B2 | 2, 3, 4 |
| Ghép mẫu, chép đề, né tránh | 0, 0, 0 |
| Bài dài dùng ngôn ngữ A2 | 2 |
| Sai văn phong, thiếu so sánh, chỉ kể chuyện cá nhân, thiếu mô tả ảnh | 3, 3, 3, 3 |

10/19 ca có cờ cần rà soát. Ba lượt phát lại mỗi ca dùng cùng quan sát để kiểm tra tính nhất quán của luật. Việc đo dao động khi Gemini tự đọc bài ở các lần gọi độc lập vẫn để sau.

## Phiên bản và dữ liệu

Release `productive-grading-v2.1.0` dùng Writing `writing-prompt-v8-grammar-evidence` và Speaking `speaking-rubric-v9-grammar-evidence`. Lock ghi mã SHA-256 của bộ quan sát, mã xử lý, tài nguyên chấm và snapshot BNC 56.785 mục. Job Writing v6/v7 còn dang dở khi chuyển phiên bản sẽ dùng hash mới khi chấm tiếp. Các Part đã lưu theo hash cũ có thể cần chấm lại. Việc phát hành không cần migration hoặc chấm lại bài đã hoàn thành.

GĐ4 nghiệm thu bằng dữ liệu local và provider mô phỏng. S11, đo thời gian trên staging, chấm Gemini thật và bài mẫu đối chứng tiếp tục để sau theo quyết định của người dùng. Groq giữ luồng tham khảo đã có.

## Kết quả chạy trong thư mục backend

| Kiểm tra | Kết quả |
| --- | --- |
| `node node_modules/jest/bin/jest.js --runInBand --silent` | 127/127 suite, 1.254/1.254 test đạt |
| Tầng phụ trong Jest | 19/19 ca đạt, 57 lượt phát lại, không có ca lệch điểm giữa các lượt |
| Kiểm tra release trong Jest | Phiên bản runtime, hash tệp, kỳ vọng tầng phụ và BNC khớp lock |
| `npm run lint` | Đạt |
| `npm run build` | Đạt |

Số request Gemini thật trong GĐ4 bằng 0.
