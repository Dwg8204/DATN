# Kế hoạch đổi cơ chế chấm Writing và Speaking · 07/12/2026 (bản 2\)

Bản nháp để người dùng đọc và duyệt. Chưa sửa code.

**Thay đổi so với bản 1:**

- **Bỏ toàn bộ con số tự đặt** (ví dụ "≥ 2 câu phức, ≥ 3 từ B2"). Tài liệu chính thức không có con số nào như vậy. Thay bằng các luật **có ghi trong tài liệu chính thức** và dẫn chứng kiểm chứng được cho các điều kiện mà tài liệu ghi là bắt buộc; phần còn lại chấm tổng thể (mục 3.3).  
- **Bỏ "hướng dẫn chấm cho từng đề"**: không tạo trước khoảng 1.200 bản, không cần duyệt, không cần migration. Thay bằng đặc tả task cố định cho từng Part, lấy từ Phụ lục E và F của Technical Manual (mục 3.0).  
- **Mở rộng bộ mã lỗi** từ toàn bộ mô tả của thang Phụ lục H và đặc tả task, không chỉ vài ví dụ (mục 3.6).  
- **Đổi tài liệu tham chiếu** sang đúng loại Technical Manual dùng: danh sách tần suất từ BNC-20 và Core Inventory của British Council/EAQUALS (mục 1.3).  
- **Bộ đối chứng do người dùng tự sinh bên ngoài**, độc lập với lúc chấm. Kế hoạch chỉ quy định định dạng nhập, độ phủ và cách chấm mù (mục 4).  
- Thêm yêu cầu thời gian: **mỗi bài chấm xong trong 1–2 phút** (mục 3.7).

---

## 0\. Tóm tắt

**Vấn đề:** bài toàn từ vựng A1–A2, miễn đúng chủ đề và đủ số từ, vẫn được AI chấm mức cao nhất (C).

**Nguyên nhân:** AI chọn điểm "tổng thể" theo thang Phụ lục H mà không phải chứng minh. Trong khi đó tài liệu chính thức yêu cầu rõ:

- Writing Task 4: "Responses must show control of B2-level grammar" (Phụ lục F, tr. 87–88).  
- Mức 3–4 trở lên của mọi task: "Demonstration of grammatical control at the \[mức mục tiêu\] level necessary for a rating of 3" (Phụ lục E, tr. 80–83).

AI hiện không bị buộc kiểm tra những điều này.

**Hướng sửa: chấm theo 4 lớp, mọi luật đều có nguồn**

1. **Lớp 1, máy chủ tự đo trong vài mili giây, không dùng AI:**  
   - số từ;  
   - phần chép đề và câu mẫu học thuộc;  
   - dấu hiệu văn phong;  
   - hồ sơ từ vựng theo BNC-20;  
   - các cấu trúc ngữ pháp nhận ra được, đối chiếu mức trong Core Inventory;  
   - thời lượng nói.  
2. **Lớp 2, AI nhận xét theo đúng "Areas assessed" của từng Part**, đánh giá từng câu hỏi có được trả lời đạt yêu cầu không, gắn mã lỗi, và đề xuất điểm. Mỗi nhận định đều có trích dẫn.  
3. **Lớp 3, máy chủ áp luật chính thức:**  
   - các điều kiện tối thiểu có ghi trong đặc tả task, ví dụ "phải trả lời đạt ít nhất 2 câu hỏi mới được từ 3 điểm";  
   - các trần theo số câu đúng chủ đề và theo văn phong trong Phụ lục H;  
   - điều kiện ngữ pháp bắt buộc ("necessary for a rating of 3") phải có dẫn chứng đã kiểm chứng; các mô tả còn lại AI chấm tổng thể (holistic).  
4. **Lớp 4:** quy đổi /50 như GĐ 0.5, máy chủ sinh lời giải thích, và gợi ý sửa lỗi lấy từ bộ mẫu câu.

**Kiểm định:**

- **Bộ đối chứng:** người dùng tự sinh bằng Codex bên ngoài hệ thống, rồi tự chấm tay mù từng Part. Bộ chỉ dùng để so sánh và đánh giá, không can thiệp vào quy trình chấm.  
- **Tầng phụ:** bài viết lại, bài bẫy, chấm lặp; dùng để kiểm tra hồi quy.

**Ước lượng:** 15–18 ngày công lập trình, chia 5 giai đoạn (GĐ 0–4), mỗi giai đoạn dừng để nghiệm thu. Gộp luôn A.13.1–A.13.5 của kế hoạch Full Test, để prompt chỉ đổi version một lần.

---

## 1\. Căn cứ chính thức

**TM** là *Aptis General Technical Manual v2.2*. Số trang theo bản PDF ở `/home/vmms/aptis_technical_manual_v_2.2_final.pdf`.

| \# | Tài liệu | Link | Dùng để làm gì |
| :---- | :---- | :---- | :---- |
| N1 | Aptis General Technical Manual v2.2 (O'Sullivan và cộng sự, British Council 2020\) | [PDF](https://www.britishcouncil.org/sites/default/files/aptis_technical_manual_v_2.2_final.pdf) · [trang giới thiệu](https://www.britishcouncil.org/exam/aptis/research/publications/technical/general-technical-manual-version-2-2) | **Cấu trúc đề:** Bảng 6 tr. 22, Bảng 7 tr. 23\. **Quy trình chấm:** mỗi giám khảo chấm một task của một thí sinh (tr. 28); control items (tr. 28–29); đào tạo giám khảo bằng bài mẫu chuẩn hóa (mục 4.4.3.2, tr. 30); thang 0–3/0–5/0–6 và trọng số theo task (mục 4.4.3.3, tr. 30); intra-rater reliability (mục 4.4.3.4, tr. 30). **Mức từ vựng theo BNC-20** (tr. 59). **Đặc tả task Speaking** (Phụ lục E, tr. 79–83). **Đặc tả task Writing** (Phụ lục F, tr. 84–88). Ngưỡng CEFR 0–50 (Bảng 13, tr. 36). **Thang mô tả** (Phụ lục H: Speaking tr. 90–93, Writing tr. 94–96) |
| N2 | Aptis Scoring System v2.0 / v2.1 | [v2.0](https://www.britishcouncil.org/sites/default/files/aptis_scoring_system_v2.0.pdf) · [v2.1](https://www.britishcouncil.org/sites/default/files/aptis_scoring_system_v2.1.pdf) | Điểm 0–50 là điểm quy đổi, bảng quy đổi không công bố (v2.0, tr. 3). Vì vậy điểm /50 của AptiMate luôn ghi là "ước tính" |
| N3 | Trang "What is the Aptis Writing Test like?" | [link](https://www.britishcouncil.org/exam/aptis/take-test/writing-video) | Task 4: email thân mật 40–50 từ, email trang trọng 120–150 từ |
| N4 | Aptis candidate guide | [PDF](https://www.britishcouncil.org/sites/default/files/aptis_candidate_guide-web_0.pdf) | Mô tả từng Part cho thí sinh |
| N5 | Aptis General guide for teachers 2023 | [PDF](https://www.britishcouncil.org/sites/default/files/aptis_general_guide_for_teachers_2023.pdf) | Hướng dẫn giáo viên. Chưa đọc được vì trang không phản hồi từ máy này |
| N6 | Đáp án đề luyện tập chính thức, bản 1/2024 | [Writing](https://www.britishcouncil.org/sites/default/files/aptis_general_-_practice_test_answer_key_writing.pdf) · [Speaking](https://www.britishcouncil.org/sites/default/files/aptis_general_-_practice_test_answer_key_speaking.pdf) | Đã đọc từ bản người dùng tải về `~/Downloads` (mục 1.1) |
| N7 | British Council / EAQUALS Core Inventory for General English (North, Ortega, Sheehan, 2010\) | [Eaquals](https://www.eaquals.org/resources/the-core-inventory-for-general-english/) · [nghiên cứu xác thực của British Council](https://www.britishcouncil.org/exam/aptis/research/publications/validating-core-inventory-general-english) | TM dẫn tài liệu này cho "Functions targeted" của từng task (Phụ lục E, F). Có danh mục ngữ pháp và chức năng ngôn ngữ theo mức A1–C1 (mục 1.3) |
| N8 | Danh sách tần suất BNC-20 (Paul Nation, Tom Cobb chỉnh lý) | [Lextutor: giới thiệu BNC-20](https://www.lextutor.ca/vp/comp/bnc_info.html) · [Lextutor: tải danh sách](https://www.lextutor.ca/freq/lists_download/) · [Paul Nation: vocabulary lists](https://www.wgtn.ac.nz/lals/resources/paul-nations-resources/vocabulary-lists) | TM dùng chính danh sách này để quy định mức từ vựng của đề và của câu trả lời kỳ vọng (tr. 59; Phụ lục F) |

\| N9 \| *Speaking and Writing Rating Scales Revision*, Technical Report TR/2017/001 (Fairbairn & Dunlea, British Council 2017\) \| [PDF](https://www.britishcouncil.org/sites/default/files/aptis_scale_revision_layout.pdf) \| Báo cáo về chính thang chấm hiện hành. **Quy trình chấm hai bước** của giám khảo: xếp mức CEFR theo best fit, rồi xét có duy trì được không; điều kiện cho mức 5 (tr. 5, 14–15, 19). Người dùng đã tải về `~/Downloads/aptis_scale_revision_layout.pdf` \|

**Quy ước:**

- **\[BC\]**: có trong tài liệu chính thức, kèm số trang.  
- **\[BC tham chiếu\]**: tài liệu do British Council phát hành hoặc được TM dẫn, nhưng không phải quy định chấm Aptis.  
- **\[AptiMate\]**: cách làm do hệ thống tự đặt. Phải ghi rõ trong giao diện và báo cáo.

### 1.1 Đáp án đề luyện tập chính thức (N6, bản 1/2024)

- **Nội dung:** cả hai file **chỉ chứa thang chấm** của từng Part ("Areas assessed" và mô tả từng mức). Không có bài mẫu, không có bài được chấm sẵn, không có nhận xét.  
- **Hệ quả:** không có bài chuẩn chính thức để làm mốc, nên cần tự sinh bộ đối chứng (mục 4).  
- Đây là xác nhận **mới hơn** (2024) rằng thang Phụ lục H năm 2020 vẫn còn dùng. Thang trong code (`aptis-writing-scales-v1.ts`, `aptis-speaking-scales-v1.ts`) lấy từ TM, không cần sửa.

**Những chỗ tài liệu chính thức tự mâu thuẫn. Kế hoạch giữ theo bản nhất quán với phần còn lại của thang:**

| Chỗ khác | Một nguồn ghi | Nguồn kia ghi | Giữ theo | Lý do |
| :---- | :---- | :---- | :---- | :---- |
| Writing Part 3, mức 5 | N6: "above **A2** level" (tr. 3\) | Phụ lục H: "above the **B1** level" (tr. 95\) | Phụ lục H | Part 3 nhắm B1, mức 4 đã là B1.2 |
| Speaking Part 2–3, mức 2 | N6: "**A1.2**" (tr. 3\) | Phụ lục H: "**A2.2**" (tr. 91–92) | Phụ lục H | Mức 1 là A2.1, mức 3 là B1.1 |
| Writing Part 4, "Areas assessed" | N6 có thêm "**fluency**" (tr. 4\) | Bảng 7 không có (tr. 23\) | Bảng 7 | Fluency là tiêu chí nói, thang Writing Part 4 không có mô tả nào dùng đến |
| Writing Part 4, thang | Phụ lục F: "6-point scale from 0–5" (tr. 88\) | Mục 4.4.3.3 (tr. 30), Phụ lục H (tr. 95–96), N6: thang 0–6 | 0–6 | Ba nguồn còn lại thống nhất là 0–6 |
| Email cho bạn | Phụ lục F: "Approximately 50 words" (tr. 87–88) | Bảng 7 (tr. 23), N3: 40–50 từ | 40–50 (đã chốt) | Hai cách ghi gần như nhau. Dùng khoảng có cận rõ ràng |

### 1.2 Đặc tả task chính thức (Phụ lục E, F): nguồn của các luật chấm

Đây là phần quan trọng nhất, mới tìm thấy ở bản 2\. Phụ lục E và F ghi rõ **câu trả lời kỳ vọng** của từng task, gồm cả các **điều kiện tối thiểu để được từ 3 điểm**.

| Part | Câu trả lời kỳ vọng (trích) | Ngữ pháp / từ vựng kỳ vọng (trích) | Trang |
| :---- | :---- | :---- | :---- |
| W1 | "5 short gaps which can be filled by responses of 1–5 words" | "K1 level lexis sufficient to complete task" | 84 |
| W2 | "**Responses need to be structured as sentences to receive a rating of 3 or more**"; 20–30 từ | "K1–K2 level lexis sufficient… Response needs to demonstrate control of A2-level grammar, writing at the sentence level" | 85 |
| W3 | "Each response needs to be structured as sentences, and **candidate must respond adequately to at least 2 questions to receive a rating of 3 or more**"; 30–40 từ mỗi câu. Đề có một câu hỏi yêu cầu nói về bối cảnh của mình "from a wider perspective" | "K1–K3 level lexis sufficient… control of B1-level grammar… with sufficient cohesion" | 86 |
| W4 | "Two separate emails: one in an informal register, one in a formal register"; khoảng 50 và 120–150 từ. Hướng dẫn của đề "will specify the intended reader and the purpose/function of the email (complaining, suggesting alternatives, giving advice, etc.)" | "K4–K5 lexis will be sufficient… **Responses must show control of B2-level grammar and cohesion and coherence across longer continuous writing texts**" | 87–88 |
| S1 | "Short responses… at the sentence / clause level. **Candidate must provide sufficient content in response to at least 2 questions to achieve a rating of 3**"; "Adequate responses will extend beyond word/phrase level" | "**Demonstration of grammatical control at the A2 level… necessary for a rating of 3**"; "A1/A2 lexis sufficient" | 80 |
| S2 | Câu 1 "Describe the picture"; câu 2 "an aspect of the photo relevant to the candidate's own context and experience"; câu 3 "talking about the same topic in more general terms and providing an opinion with reasons and justification". Phải đạt ít nhất 2 câu mới được 3; "Adequate responses will be beyond the single clause/sentence level" | "Demonstration of grammatical control at the B1 level necessary for a rating of 3"; "B1 lexis sufficient" | 81 |
| S3 | Câu 1 "A description of both pictures"; câu 2 "To contrast and compare some aspect of the pictures"; câu 3 "To provide an opinion and/or express a preference". Phải đạt ít nhất 2 câu mới được 3 | như S2 | 82 |
| S4 | Câu 1 "personal experience in relation to an abstract topic"; câu 2 "the candidate's impression/opinion"; câu 3 "a more objective discussion of the topic from the perspective of wider relevance to society/people in general". "**Candidate must provide a coherent and cohesive long turn which deals with at least 2 questions to achieve a rating of 3**". "Adequate length for B2-level performance will generally require the candidate to speak for the full two minutes or most of the full two minutes". Bức ảnh "is not referred to in the questions" | "Demonstration of grammatical control at the B2 level necessary for a rating of 3"; "B2 lexis sufficient" | 83 |

**Kết luận về "số câu phức tối thiểu":**

- Không tài liệu chính thức nào quy định **số lượng** câu phức hay từ khó. Đã tìm trong TM (gồm Phụ lục E, F, H), N2 và N6.  
- Cách Hội đồng Anh xử lý gồm ba việc:  
  1. Giám khảo **được đào tạo** chấm tổng thể theo mô tả, bằng bài mẫu chuẩn hóa (tr. 30).  
  2. Giám khảo được **giám sát** bằng control items (tr. 28–29).  
  3. Đặc tả task quy định **mức** ngữ pháp và từ vựng phải thể hiện (như "control of B2-level grammar"), cùng một số **điều kiện tối thiểu** viết thành câu (như "at least 2 questions").  
- Kế hoạch làm đúng như vậy: dùng các điều kiện viết thành câu làm luật cứng, dùng **mức** (không dùng số lượng) để kiểm dẫn chứng, và để AI chấm tổng thể trong khoảng còn lại (mục 3.3).

### 1.3 Tài liệu tham chiếu để máy kiểm tra dẫn chứng

| Tài liệu | Vì sao dùng | Dùng thế nào | Ghi chú |
| :---- | :---- | :---- | :---- |
| **BNC-20** (N8) | TM dùng chính danh sách này để quy định mức từ vựng: "The lexical levels of the input texts and expected response… are specified using the BNC-20 lists" (tr. 59\) | Lớp 1 tính tỉ lệ từ của bài theo từng dải K1, K2, K3…, rồi so với mức kỳ vọng của task (ví dụ W4 "K4–K5 lexis will be sufficient") | Chỉ là **dữ kiện**, không phải ngưỡng. Phụ lục F nói K4–K5 "sufficient" (đủ), không nói "bắt buộc". Cần kiểm tra điều khoản sử dụng trên Lextutor và trang của Paul Nation ở GĐ 1 |
| **Core Inventory for General English** (N7) | Do British Council và EAQUALS phát hành; TM dẫn cho "Functions targeted". Có danh mục **ngữ pháp theo mức** A1–C1 | Lập một file JSON các cấu trúc ngữ pháp kèm mức, làm thủ công từ PDF. Lớp 1 nhận diện cấu trúc trong bài. Lớp 3 kiểm tra cấu trúc AI dẫn chứng có đúng mức không | **\[BC tham chiếu\]**. Danh sách "Grammatical exponents" nội bộ của Aptis (TM nhắc "Guidelines on Adhering to Grammatical Level") **không được công bố**, nên Core Inventory là tài liệu gần nhất. **Người dùng đã tải bản poster cập nhật 2018** (`~/Downloads/Core-Inventory-Posters-2018-update.pdf`, 5 trang A1–C1). Xem mục 1.4 |
| NeoSCA / L2SCA (Lu, 2010\) | Công cụ học thuật đo độ phức tạp câu | Chỉ dùng **ngoài hệ thống** ở GĐ 4 để đối chiếu bộ nhận diện cấu trúc | Không nhúng vào backend (giấy phép GPL) |

### 1.4 Nội dung Core Inventory (bản poster 2018\) và cách dùng

- **Mỗi trang là một mức A1–C1**, gồm: "Communicative Objectives" (nói, nghe, đọc, viết, chiến lược), cột **GRAMMAR**, cột VOCABULARY, và các câu ví dụ "Language Work".  
- **Ví dụ cột GRAMMAR:**  
  - **B1:** Conditionals 2nd and 3rd; Connecting words expressing cause and effect, contrast; Future continuous; Modals of deduction (must/can't), might/may; should have/might have; Past perfect; Present perfect continuous; Reported speech; Simple passive.  
  - **B2:** Future perfect (continuous); Mixed conditionals; Modals can't have, needn't have; Modals of deduction and speculation; Narrative tenses; Passives; Past perfect continuous; Relative clauses; Reported speech; Wish; Would for past habits.  
  - **C1:** Inversion with negative adverbials; Mixed conditionals in past, present and future; Modals in the past; Passive forms, all; Wish/if only regrets.  
- **Cách lập JSON:**  
  - Mỗi cấu trúc lấy **mức thấp nhất mà nó xuất hiện**. Ví dụ "Past perfect" có ở cả B1 và B2 thì lấy B1.  
  - Ghi số trang poster làm nguồn cho từng mục.  
  - Mục quá chung, không nhận diện được bằng luật (ví dụ "Adjectives and adverbs", "Narrative tenses"), được **ghi lại nhưng không dùng để kiểm chứng**.  
  - Câu ví dụ "Language Work" dùng làm test cho bộ nhận diện.  
- **Giới hạn:** poster ghi đây là các mảng ngôn ngữ người học "will need to know most of" ở cuối khóa học của mức đó, tức là **mục tiêu giảng dạy**, không phải tiêu chí chấm Aptis. Kế hoạch dùng nó làm tham chiếu mức của cấu trúc. Phải ghi rõ trong báo cáo. Bản đầy đủ năm 2010 chi tiết hơn; nếu tìm được thì đối chiếu thêm.

**Bỏ so với bản 1:** danh sách CEFR-J/Octanove. Lý do: TM dùng BNC-20 chứ không dùng danh sách gắn nhãn CEFR, nên đi theo BNC-20 thì bám tài liệu chính thức hơn. Oxford 3000/5000 và English Vocabulary Profile chỉ còn dùng để đối chiếu tay khi cần.

---

## 2\. Đối chiếu file "Writing \- form viết email.docx" với tiêu chí chính thức

| Nội dung trong file | Tài liệu chính thức nói gì | Hệ thống xử lý thế nào |
| :---- | :---- | :---- |
| "Part 1: 5 điểm, Part 2: 7, Part 3: 13–15, Part 4: 20–25" | Không có. TM chỉ nói các task "are subsequently weighted automatically" (tr. 30); bảng quy đổi không công bố (N2, tr. 3\) **\[BC\]** | **Không dùng.** Giữ quy đổi `aptis-productive-scale-v1` |
| Email cho bạn 50–75 từ | 40–50 từ (Bảng 7 tr. 23; N3) **\[BC\]** | **Đã chốt: 40–50 từ.** Viết dài hơn không bị trừ máy móc, chỉ nhắc trong phần nhận xét |
| Thư cho quản lý 120–250 từ | 120–150 từ (Bảng 7 tr. 23; Phụ lục F tr. 88\) **\[BC\]** | **Đã chốt: 120–150 từ** |
| Mẫu câu chào, kết thư, văn phong | Task 4 chấm "appropriateness of register", "Two clearly different registers" (tr. 95–96) **\[BC\]** | Dùng làm **dấu hiệu nhận biết văn phong** và làm **gợi ý** trong nhận xét. Không tính là dẫn chứng ngữ pháp hay từ vựng |
| Câu "độn chữ cho đủ từ" | Thang không chấm theo độ dài **\[BC\]** | Đánh dấu là câu mẫu, không tính là dẫn chứng **\[AptiMate\]** |
| "Form 2 cho các bạn mất gốc", tự giới thiệu thay cho Part 4 Speaking | Mức 0: "memorised script, guessing" (tr. 90–96) **\[BC\]** | **Đã chốt: 0 điểm phần đó** |
| "Chép lại đề, đổi ngôi" | Không nói trực tiếp | Phần trùng đề không tính là dẫn chứng. Đổi ngôi đúng vẫn tính **\[AptiMate\]** |
| Mẫu tả tranh Speaking | Task 2–3 chấm task fulfilment, grammar, vocabulary, pronunciation, fluency, cohesion (tr. 91–92) **\[BC\]** | Câu mẫu dùng được, nhưng không tính là dẫn chứng mức cao |

Bộ mẫu câu trong file dùng cho ba việc, không trực tiếp cộng điểm: nhận diện văn phong; nhận diện câu học thuộc; gợi ý trong phần nhận xét qua RAG `PART_STRATEGY`.

---

## 3\. Cơ chế mới: 4 lớp

### 3.0 Thông tin task cố định (thay cho "hướng dẫn chấm theo từng đề")

**Đã chốt 07/12: bỏ hướng dẫn chấm theo từng đề.** Lý do:

- Cấu trúc và yêu cầu của mỗi Part **giống nhau ở mọi đề** và đã ghi trong Phụ lục E và F.  
- Phần riêng của từng đề (câu hỏi, thông báo của Task 4\) đã nằm sẵn trong đề bài AI nhận được.

Thay bằng một file tĩnh `aptis-task-specs-v1.ts`, mỗi Part một mục gồm:

- **"Areas assessed"** (N6) và thang Phụ lục H của Part đó;  
- **câu trả lời kỳ vọng** (mục 1.2): số câu hỏi, yêu cầu từng câu hỏi, độ dài, điều kiện tối thiểu;  
- **mức ngữ pháp và từ vựng kỳ vọng** (mục 1.2);  
- **danh sách mã lỗi** của Part (mục 3.6).

Hiệu quả:

- Mỗi lời gọi AI chỉ gửi đặc tả của **đúng một Part**, khoảng vài trăm token, giống nhau cho mọi bài nên có thể dùng prompt caching.  
- Không tốn token tạo 1.200 bản hướng dẫn, không phải duyệt, không cần migration.  
- **Đáp án mẫu của bộ đề không gửi cho AI chấm.** Giữ đúng test hiện tại `writing-assessment-validator.service.spec.ts:148`. Đáp án mẫu chỉ hiện cho học viên sau khi chấm.

### 3.1 Lớp 1: máy chủ tự đo (không dùng AI, chạy trong vài mili giây)

| Phép đo | Cách làm | Dùng để |
| :---- | :---- | :---- |
| Số từ từng câu/email | Đếm token | So với độ dài kỳ vọng |
| Thành câu hay chỉ là cụm từ | Câu có động từ chia | Luật W2 "structured as sentences", S1 "beyond word/phrase level" |
| Phần chép đề | So khớp n-gram (4–5 từ) với đề | Loại khỏi dẫn chứng |
| Câu mẫu và câu né đề | Khớp mờ với bộ mẫu câu từ file docx | Loại khỏi dẫn chứng; gắn cờ `MEMORISED_OFF_TOPIC` |
| Dấu hiệu văn phong | Mở và kết thư, dạng rút gọn, từ thân mật hay trang trọng | Hỗ trợ đánh giá văn phong Task 4 |
| **Hồ sơ từ vựng BNC-20** | Quy từ về word family, tính % token theo từng dải K1, K2, K3…; bỏ tên riêng và từ lấy từ đề | Dữ kiện cho AI và admin, so với mức kỳ vọng của task |
| **Cấu trúc ngữ pháp theo Core Inventory** | Luật nhận diện trên kết quả tách từ loại (thư viện NLP chạy trong Node), mỗi cấu trúc gắn mức | Dữ kiện cho AI; lớp 3 dùng để kiểm dẫn chứng |
| Thời lượng nói (Speaking) | Độ dài audio, thời gian có tiếng nói, số từ transcript | Dữ kiện cho S4 ("full two minutes or most") |

Toàn bộ danh sách BNC-20 và Core Inventory **nằm ở máy chủ, không gửi cho AI**, vì quá lớn và sẽ làm chậm. AI chỉ nhận **kết quả đo** của bài đang chấm, ví dụ: "K1: 82%, K2: 12%, K3+: 6%; nhận diện được: mệnh đề quan hệ (B1), bị động hiện tại (B1)".

### 3.2 Lớp 2: AI nhận xét theo từng Part, có trích dẫn

Mỗi lời gọi chỉ chấm **một Part**. Input gồm: đề, bài làm, đặc tả task của Part (3.0), kết quả lớp 1\. AI trả về:

- `questionAdequacy`: mỗi câu hỏi hoặc email được đánh giá `ADEQUATE` / `INADEQUATE` / `OFF_TOPIC` / `MISSING` theo đúng yêu cầu của câu đó trong đặc tả. Ví dụ S3 câu 2 phải có so sánh, đối chiếu. Kèm `evidenceIds`.  
- `register` (W4): văn phong của từng email có phù hợp và nhất quán không, kèm dẫn chứng.  
- `descriptorEvidence`: với **từng gạch đầu dòng** trong mô tả của mức đề xuất (ví dụ "Some complex grammar constructions used accurately"), trích dẫn câu chứng minh. Với ngữ pháp thì ghi tên cấu trúc; với từ vựng thì ghi từ.  
- `detectedIssues`: mã lỗi trong danh sách của Part (mục 3.6), kèm dẫn chứng hoặc lý do "không có nội dung".  
- Nhận xét theo "Areas assessed" của Part (N6).  
- `levelPlacement`, `sustained`, và khi xếp trên mục tiêu thì thêm `targetCriteriaMet` và `exceededAreas`: theo đúng hai bước chấm của giám khảo (mục 3.3(b)). Máy chủ tự quy ra điểm, AI không trả thẳng con số.

### 3.3 Lớp 3: máy chủ áp luật chính thức và kiểm tra dẫn chứng

**(a) Luật cứng, mỗi luật đều trích từ tài liệu chính thức \[BC\]:**

| Part | Luật | Nguồn |
| :---- | :---- | :---- |
| Mọi Part | Học thuộc lạc đề, đoán bừa hoặc không có ngôn ngữ có nghĩa thì cho 0 | Phụ lục H mức 0 (tr. 90–96) |
| W1 | Điểm \= số câu trả lời hiểu được: 5 câu → 3; 3–4 câu → 2; 1–2 câu → 1; không câu nào → 0 | Phụ lục H tr. 94; Phụ lục F tr. 84 |
| W2 | Không viết thành câu thì tối đa 2 | "Responses need to be structured as sentences to receive a rating of 3 or more" (tr. 85\) |
| W2 | Không đúng hẳn chủ đề thì tối đa 2 | Mức 2: "Not fully on topic" (tr. 94\) |
| W3 | Đạt dưới 2 câu hỏi thì tối đa 2\. Đúng chủ đề cả 3 câu mới có thể ≥ 4; 2 câu thì tối đa 3; 1 câu thì tối đa 1 | "must respond adequately to at least 2 questions to receive a rating of 3 or more" (tr. 86); Phụ lục H tr. 95 |
| W4 | Văn phong phù hợp và nhất quán ở cả hai email mới có thể ≥ 4; một email thì tối đa 3; không email nào thì tối đa 2; không có nhận thức văn phong thì tối đa 1; muốn 5–6 thì hai email phải có văn phong khác nhau rõ rệt | Phụ lục H tr. 95–96 |
| S1, S2, S3 | Đạt dưới 2 câu hỏi thì tối đa 2\. Đúng chủ đề cả 3 câu mới có thể ≥ 4; 2 câu thì tối đa 3; 1 câu thì tối đa 1 | "must provide sufficient content in response to at least 2 questions to achieve a rating of 3" (tr. 80–82); Phụ lục H tr. 90–92 |
| S4 | Không có lượt nói liền mạch, mạch lạc, xử lý được ít nhất 2 câu hỏi thì tối đa 2\. Đủ 3 câu mới có thể ≥ 4 | "coherent and cohesive long turn which deals with at least 2 questions to achieve a rating of 3" (tr. 83); Phụ lục H tr. 93 |
| Mọi Part (trừ W1) | Muốn ≥ 3 thì phải thể hiện được ngữ pháp ở **mức mục tiêu** của task (W2/S1: A2; W3/S2/S3: B1; W4/S4: B2) | Phụ lục E tr. 80–83; Phụ lục F tr. 85–88 |

"Câu hỏi đạt yêu cầu" dựa trên `questionAdequacy` của lớp 2, đối chiếu với yêu cầu từng câu trong đặc tả. Ví dụ S3 câu 2 không so sánh thì câu đó không đạt.

**(b) Có phải mọi gạch đầu dòng trong mô tả của mức đều bắt buộc không? Đã xác nhận bằng tài liệu chính thức ngày 07/12**

**Nguồn trả lời trực tiếp:** báo cáo kỹ thuật của Hội đồng Anh *Speaking and Writing Rating Scales Revision* (Fairbairn & Dunlea, TR/2017/001, N9), báo cáo mô tả chính thang chấm hiện hành. Người dùng đã tải về `~/Downloads/aptis_scale_revision_layout.pdf`.

**Quy trình chấm chính thức gồm hai bước** ("two-stage range-finding", tr. 14–15):

| Bước | Nguyên văn | Ý nghĩa |
| :---- | :---- | :---- |
| Kiểu thang | "a **guided holistic** scales approach, with analytic descriptions of performance at each level on the scale requiring raters to **arbitrate between the criteria** to decide on the CEFR level" (tr. 5\) | Giám khảo **cân nhắc giữa các tiêu chí**, không chấm như bảng kiểm |
| Bước 1: xếp mức CEFR | "The rater would place the test-taker at a CEFR level based on the overall language sample… The test-taker might have some features which are stronger or weaker than others and the rater would need to arbitrate between levels and linguistic features and decide which level the test-taker should be placed overall as a **best fit**" (tr. 15\) | Xếp bài vào **mức mục tiêu**, **mức dưới**, hoặc **dưới nữa** theo nguyên tắc "gần nhất" (best fit). **Không cần đủ mọi gạch đầu dòng** |
| Bước 2: có duy trì được không | "The rater then would decide if the test-taker has **sustained** the CEFR level across the response… marked at a lower B1 level if they are not able to sustain the B1 performance (i.e. B1.1 or a score of 3\) and a higher B1 level if they have been able to sustain (i.e. B1.2 or a score of 4)" (tr. 15\) | Cùng một mức CEFR: duy trì được suốt bài thì điểm cao (4 hoặc 2), không duy trì được thì điểm thấp (3 hoặc 1\) |
| Mức 3 và 4 khác nhau ở đâu | "B1.1 and B1.2 have the **same qualitative descriptions** of performance and differ only on the ability to sustain the performance" (tr. 15\) | Trong Phụ lục H, chỗ khác nhau chính là "all three questions" và "two questions" đúng chủ đề |
| Mức 5 (vượt mục tiêu) | "If they **meet all the criteria** for B1 level, and **exceed B1 level in at least one area**, they are awarded a 5" (tr. 15\) | **Chỉ ở mức 5 mới cần đủ mọi tiêu chí** của mức mục tiêu, cộng vượt ở ít nhất một mặt |
| Mức 0 | "A mark of zero means that the test-taker is below A2 level" (ví dụ Task 3, tr. 15\) | Dưới cả mức thấp hơn mục tiêu |
| Task 4 | "Bands 5 and 6 contain descriptions of performance relevant to C1 and C2 level" (tr. 19\) | 5 \= C1, 6 \= C2 |

**Trả lời câu hỏi:**

- **Mức 1–4: không bắt buộc đủ mọi gạch đầu dòng.** Giám khảo chọn mức CEFR gần nhất với toàn bài, cân nhắc giữa điểm mạnh và điểm yếu. Sau đó xét bài có duy trì được mức đó suốt bài không.  
- **Mức 5: bắt buộc đủ mọi tiêu chí** của mức mục tiêu, **và** vượt mức mục tiêu ở ít nhất một mặt.  
- Ngoài ra vẫn có các điều kiện bắt buộc trong đặc tả task. Tài liệu dùng chữ "must", "need to", "necessary", "required" (Phụ lục E, F của TM):

| Điều kiện bắt buộc | Nguyên văn | Trang |
| :---- | :---- | :---- |
| Số câu hỏi đạt yêu cầu | "must respond adequately / provide sufficient content… to at least 2 questions to receive a rating of 3" | 80–83, 86 |
| W2 phải viết thành câu | "Responses need to be structured as sentences to receive a rating of 3 or more" | 85 |
| Ngữ pháp ở mức mục tiêu | "Demonstration of grammatical control at the \[A2/B1/B2\] level **necessary** for a rating of 3"; W4 "Responses **must** show control of B2-level grammar" | 80–83, 85–88 |
| Mức mục tiêu cho mức 3–4 | "An \[A2/B1/B2\]-level performance is **required** to achieve score bands 3–4" | 80–88 |
| Mức 5 trở lên | "A score of 5 is awarded for performances **beyond** \[A2/B1/B2\] level" | 80–88 |
| W4 văn phong | Điều kiện văn phong đứng đầu mô tả của từng mức (tr. 95–96), không nằm trong danh sách "features" | 95–96 |

**Thiết kế: AI và máy chủ làm đúng hai bước của giám khảo**

AI (lớp 2\) trả về theo đúng hai bước, thay vì trả thẳng một con số:

1. `levelPlacement`: xếp bài vào `ABOVE_TARGET` / `TARGET` / `BELOW_TARGET` / `BELOW_LOWER` theo best fit, kèm dẫn chứng cho các tiêu chí đã cân nhắc. Ví dụ W3: trên B1 / B1 / A2 / dưới A2.  
2. `sustained`: bài có duy trì được mức đó suốt bài không, dựa trên từng câu hỏi hoặc email (`questionAdequacy`).  
3. Chỉ khi xếp `ABOVE_TARGET`: `targetCriteriaMet` cho **từng** tiêu chí của mức mục tiêu, kèm dẫn chứng; và `exceededAreas`, tức ít nhất một mặt vượt mục tiêu, kèm dẫn chứng.

Máy chủ (lớp 3\) quy ra điểm và kiểm tra:

| Kết quả hai bước | Điểm | Máy chủ kiểm tra thêm |
| :---- | :---- | :---- |
| `BELOW_LOWER` | 0 | — |
| `BELOW_TARGET`, không duy trì được | 1 | — |
| `BELOW_TARGET`, duy trì được | 2 | — |
| `TARGET`, không duy trì được | 3 | Phải có ít nhất một dẫn chứng **ngữ pháp mức mục tiêu** đã kiểm chứng, vì "Demonstration of grammatical control at the \[mức\] level necessary for a rating of 3" (Phụ lục E, F). Không có thì hạ xuống 2 (`GRAMMAR_TARGET_LEVEL_MISSING`) |
| `TARGET`, duy trì được | 4 | Như trên. Thêm điều kiện số câu đúng chủ đề ("all three questions") và văn phong W4, ở mục 3.3(a) |
| `ABOVE_TARGET` | 5 | **Mọi** tiêu chí mức mục tiêu đều có dẫn chứng, **và** ít nhất một `exceededAreas` có dẫn chứng (TR/2017/001 tr. 15). Nếu mặt vượt là ngữ pháp thì mức Core Inventory phải cao hơn mức mục tiêu. Thiếu thì hạ xuống 4 |
| Task 4, mức C2 | 6 | Như mức 5, và AI nêu dẫn chứng mức C2 ("Likely to be above C1 level") |

- Các luật cứng ở mục 3.3(a) vẫn áp dụng sau cùng: số câu đạt yêu cầu, W2 viết thành câu, văn phong W4, mức 0 cho bài học thuộc.  
- **Kiểm chứng một dẫn chứng** gồm: câu trích có thật trong bài, đúng `evidenceId`; không nằm trong phần chép đề hoặc câu mẫu; với ngữ pháp thì được lớp 1 nhận ra và có mức trong Core Inventory.  
- "Ít nhất một dẫn chứng ngữ pháp mức mục tiêu" là cách hiểu tối thiểu của chữ "demonstration". Tài liệu không cho con số, nên không đặt thêm. **\[AptiMate: cách kiểm chứng; luật gốc là BC\]**  
- Ở bản đầu, dẫn chứng ngữ pháp **máy không nhận diện được** chỉ gắn cờ `EVIDENCE_UNVERIFIED`, không tự hạ điểm, vì bộ nhận diện chắc chắn còn sót. Dẫn chứng **sai rõ ràng** thì bị loại: câu trích không có trong bài, nằm trong phần chép đề, hoặc cấu trúc được nhận diện nhưng mức thấp hơn yêu cầu.

**Tác dụng với lỗi "từ A2 vẫn được C":**

- Bài Task 4 toàn từ và cấu trúc A2 sẽ bị xếp `BELOW_TARGET` (B1) hoặc `BELOW_LOWER`, tức tối đa 2\.  
- Nếu AI vẫn xếp `TARGET` thì máy chủ không tìm được dẫn chứng ngữ pháp B2 hợp lệ, nên hạ xuống 2\.  
- Muốn được 5 (mức C) thì phải đủ mọi tiêu chí B2 cộng vượt ở ít nhất một mặt. Bài A2 không thể đạt.

**(c) Dữ kiện, không phải luật:**

- Hồ sơ BNC-20 so với mức kỳ vọng.  
- Độ dài so với yêu cầu.  
- Thời lượng nói của S4.

Các dữ kiện này đưa cho AI và hiện trên trang admin, **không tự hạ điểm**, vì tài liệu chính thức chỉ nói "sufficient" hay "generally require", không phải điều kiện bắt buộc.

**(d) Điểm cuối và cờ:**

- Điểm cuối là giá trị nhỏ nhất giữa: điểm AI đề xuất; các trần ở (a); mức cao nhất qua được (b).  
- Cờ cho admin: `RATING_CAPPED_RULE`, `RATING_CAPPED_EVIDENCE`, `EVIDENCE_REJECTED`, `MEMORISED_OFF_TOPIC`, `TEMPLATE_HEAVY`.

### 3.4 Lớp 4: quy đổi /50, lời giải thích, gợi ý

- Giữ nguyên `aptis-productive-scale-v1`.  
- Lời giải thích do máy chủ sinh (A.13.3), nêu luật nào đã giới hạn điểm, kèm trang tài liệu. Ví dụ: "Part 3 câu 2 chưa so sánh hai bức ảnh nên chỉ có 2/3 câu đạt yêu cầu, tối đa 3/5 (Phụ lục H)".  
- Mỗi mã lỗi có lời giải thích tiếng Việt và gợi ý từ bộ mẫu câu (RAG `PART_STRATEGY`).

### 3.5 Speaking

- **Đã chốt: chấm theo từng Part**, mỗi Part một lời gọi AI, chỉ gửi audio của Part đó. Tránh việc điểm Part này kéo điểm Part kia, giống quy trình mỗi giám khảo một task (TM tr. 28). Lỗi ở một Part không bắt chấm lại các Part khác.  
- Lớp 1 chạy trên transcript. Pronunciation và fluency do AI nhận định từ audio, vì không có phép đo máy nào trong tài liệu chính thức.

### 3.6 Bộ mã lỗi đặc trưng (`issue-taxonomy-v1`)

**Nguồn:** mọi mã đều được rút từ **mô tả tiêu cực** trong thang Phụ lục H (khớp với bản 2024, N6), hoặc từ **yêu cầu từng câu hỏi** trong đặc tả task (Phụ lục E, F). Chỉ hai mã cuối là của AptiMate.

**Cách đọc cột "Tác động":**

- **Trần** nghĩa là kéo theo một luật ở mục 3.3(a).  
- **Mức** nghĩa là đây là đặc điểm của một mức thấp trong thang, AI dùng khi chọn mức, và lớp 3(b) kiểm tra ngược lại.  
- **Nhận xét** nghĩa là chỉ hiện cho học viên.

#### A. Mã theo tiêu chí, dùng chung cho nhiều Part

| Mã | Lỗi (trích mô tả gốc) | Áp dụng | Nguồn | Phát hiện | Tác động |
| :---- | :---- | :---- | :---- | :---- | :---- |
| `MEMORISED_OFF_TOPIC` | "memorised script, guessing", "completely off-topic" | Mọi Part | Phụ lục H mức 0 | Luật (bộ mẫu) \+ AI | 0 điểm |
| `NO_MEANINGFUL_LANGUAGE` | "No meaningful language" | Mọi Part | Phụ lục H mức 0 | Luật \+ AI | 0 điểm |
| `QUESTION_OFF_TOPIC` | Câu trả lời không đúng chủ đề câu hỏi | W2–W4, S1–S4 | "on topic" ở các mức (tr. 90–96) | AI | Trần (đếm câu) |
| `QUESTION_INADEQUATE` | Không đủ nội dung cho câu hỏi | W3, S1–S4 | "respond adequately / sufficient content" (tr. 80–86) | AI | Trần (đếm câu) |
| `UNINTELLIGIBLE` | "Errors impede understanding", "meaning is unintelligible" | W1, W2 | tr. 94 | AI | Trần (W1) / Mức |
| `WORDS_PHRASES_ONLY` | "Grammatical structure is limited to words and phrases"; "Response limited to a few words or phrases" | W2, S1 | tr. 90, 94; tr. 80, 85 | Luật \+ AI | Trần ≤ 2 |
| `GRAMMAR_BASIC_ERRORS_IMPEDE` | "Errors in basic patterns and simple grammar structures impede understanding"; "Errors with simple structures common and sometimes impede understanding" | W2, W3, S1 | tr. 90, 94–95 | AI | Mức |
| `GRAMMAR_BASIC_ERRORS_SYSTEMATIC` | "basic mistakes systematically occur" | S1, S2, S3 | tr. 90–92 | AI | Mức |
| `GRAMMAR_COMPLEX_ERRORS` | "Errors occur when attempting complex structures" | W3, W4, S2–S4 | tr. 91–96 | AI | Nhận xét (đặc điểm của mức mục tiêu B1) |
| `GRAMMAR_TARGET_LEVEL_MISSING` | Không thể hiện ngữ pháp ở mức mục tiêu | W2–W4, S1–S4 | "Demonstration of grammatical control at the … level necessary for a rating of 3" (tr. 80–88) | Lớp 3(b) | Trần ≤ 2 |
| `LEXIS_INSUFFICIENT` | "Vocabulary is not sufficient to respond"; "Limitations in vocabulary make it difficult to deal fully with the task" | W2–W4, S4 | tr. 93–96 | AI \+ dữ kiện BNC-20 | Mức |
| `LEXIS_BASIC_ONLY` | "limited to very basic words related to personal information"; "limited to concrete topics and descriptions" | W2, S1–S3 | tr. 90–92, 94 | AI \+ dữ kiện BNC-20 | Mức |
| `LEXIS_INAPPROPRIATE` | "inappropriate lexical choices are noticeable (and sometimes impede understanding)" | W2, W3, S1–S3 | tr. 90–95 | AI | Mức |
| `PUNCT_SPELLING` | "Little or no use of accurate punctuation. Spelling mistakes common"; "Punctuation and spelling mistakes are noticeable" | W2, W3 | tr. 94–95 | Luật (chính tả) \+ AI | Mức |
| `COHESION_NONE` | "No use of cohesion"; "list of sentences with no use of connectors or cohesive devices" | W2 | tr. 94 | Luật (từ nối) \+ AI | Mức |
| `COHESION_LIST` | "lists of sentences and not organised as cohesive texts"; "Responses tend to be a list of points" | W3, S2, S3 | tr. 91–92, 95 | Luật \+ AI | Mức |
| `COHESION_SIMPLE_ONLY` | "Uses only simple cohesive devices. Links between ideas are not always clearly indicated" | W4, S2–S4 | tr. 91–96 | Luật \+ AI | Mức |
| `PRON_STRAIN` | "Mispronunciations… place/put a strain on the listener"; "Pronunciation is mostly unintelligible" | S1–S4 | tr. 90–93 | AI (audio) | Mức |
| `FLUENCY_PAUSING` | "Frequent / noticeable pausing, false starts and reformulations (and repetition)" | S1–S4 | tr. 90–93 | AI (audio) \+ thời lượng | Mức |

#### B. Mã theo yêu cầu riêng của từng Part

| Mã | Lỗi | Nguồn | Phát hiện | Tác động |
| :---- | :---- | :---- | :---- | :---- |
| `W1_MISSING_ANSWER` | Bỏ trống câu trong 5 câu | Phụ lục F tr. 84 | Luật | Trần (đếm câu) |
| `W2_NOT_SENTENCES` | Không viết thành câu | "structured as sentences to receive a rating of 3 or more" (tr. 85\) | Luật \+ AI | Trần ≤ 2 |
| `W3_NO_WIDER_PERSPECTIVE` | Câu hỏi về bối cảnh rộng chỉ được trả lời bằng chuyện cá nhân | "from a wider perspective than the candidate's personal experience" (tr. 86\) | AI | Câu đó không đạt yêu cầu → Trần (đếm câu) |
| `W4_INFORMAL_IN_FORMAL` | Email trang trọng dùng giọng thân mật | Phụ lục H tr. 95–96; Phụ lục F tr. 87 | Luật \+ AI | Trần (văn phong) |
| `W4_FORMAL_IN_INFORMAL` | Email cho bạn dùng giọng trang trọng | như trên | Luật \+ AI | Trần (văn phong) |
| `W4_REGISTER_INCONSISTENT` | Văn phong không nhất quán trong cùng một email | "register used consistently" (tr. 96\) | Luật \+ AI | Trần (văn phong) |
| `W4_SAME_REGISTER` | Hai email cùng một giọng | "Two clearly different registers" (tr. 95\) | Luật \+ AI | Không được 5–6 |
| `W4_MISSING_EMAIL` | Thiếu một email | "Two separate emails" (tr. 88\) | Luật | Trần (văn phong và chủ đề) |
| `W4_PURPOSE_NOT_ADDRESSED` | Không làm đúng mục đích đề yêu cầu (phàn nàn, đề xuất, khuyên…) hoặc không phản hồi thông báo | "specify the intended reader and the purpose/function of the email" (tr. 87); "on topic / partially on topic" (tr. 96\) | AI | Trần (chủ đề) |
| `S2_NO_PHOTO_DESCRIPTION` | Câu 1 không tả bức ảnh | "1) Describe the picture" (tr. 81\) | AI | Câu 1 không đạt yêu cầu |
| `S2_NO_PERSONAL_LINK` | Câu 2 không liên hệ bản thân | "relevant to the candidate's own context and experience" (tr. 81\) | AI | Câu 2 không đạt yêu cầu |
| `S2_NO_OPINION_REASON` | Câu 3 không nêu ý kiến kèm lý do | "providing an opinion with reasons and justification" (tr. 81\) | AI | Câu 3 không đạt yêu cầu |
| `S2S3_SINGLE_CLAUSE` | Trả lời chỉ một mệnh đề hoặc một câu | "Adequate responses will be beyond the single clause/sentence level" (tr. 81–82) | Luật \+ AI | Câu đó không đạt yêu cầu |
| `S3_ONE_PICTURE_ONLY` | Câu 1 chỉ tả một ảnh | "A description of both pictures" (tr. 82\) | Luật \+ AI | Câu 1 không đạt yêu cầu |
| `S3_NO_COMPARISON` | Câu 2 không so sánh, đối chiếu | "To contrast and compare some aspect of the pictures" (tr. 82\) | Luật (từ so sánh) \+ AI | Câu 2 không đạt yêu cầu → tối đa 3 (đã chốt) |
| `S3_NO_OPINION_PREFERENCE` | Câu 3 không nêu ý kiến hoặc lựa chọn | "To provide an opinion and/or express a preference" (tr. 82\) | AI | Câu 3 không đạt yêu cầu |
| `S4_QUESTION_MISSED` | Bỏ sót câu hỏi | "deals with at least 2 questions"; "Responses to all three questions" (tr. 83, 93\) | AI | Trần (đếm câu) |
| `S4_NO_PERSONAL_EXPERIENCE` | Câu 1 không kể trải nghiệm liên quan | "personal experience in relation to an abstract topic" (tr. 83\) | AI | Câu 1 không đạt yêu cầu |
| `S4_NO_OPINION` | Câu 2 không nêu cảm nhận hoặc quan điểm | "impression/opinion in relation to the topic" (tr. 83\) | AI | Câu 2 không đạt yêu cầu |
| `S4_NO_ABSTRACT_DISCUSSION` | Câu 3 chỉ kể chuyện cá nhân, không bàn ở góc độ xã hội | "a more objective discussion… wider relevance to society/people in general" (tr. 83\) | AI | Câu 3 không đạt yêu cầu (đã chốt: không trần riêng) |
| `S4_NOT_LONG_TURN` | Trả lời rời rạc, không liền mạch | "coherent and cohesive long turn" (tr. 83\) | AI \+ thời lượng | Trần ≤ 2 nếu không xử lý được 2 câu |
| `S4_SHORT_TURN` | Nói ngắn hơn nhiều so với 2 phút | "Adequate length for B2-level performance will generally require… the full two minutes or most" (tr. 83\) | Luật (thời lượng) | Nhận xét, kèm dữ kiện cho AI |
| `S4_DESCRIBES_PHOTO` | Tả bức ảnh thay vì trả lời câu hỏi | "is not referred to in the questions" (tr. 83\) | AI | Phần tả ảnh không tính là trả lời |
| `Wx_LENGTH` | Ngoài độ dài 20–30 / 30–40 / 40–50 / 120–150 | Phụ lục F tr. 85–88 | Luật | Nhận xét |

#### C. Mã của AptiMate (không có trong tài liệu chính thức)

| Mã | Lỗi | Tác động |
| :---- | :---- | :---- |
| `PROMPT_COPY` | Chép lại đề | Không tính là dẫn chứng |
| `TEMPLATE_HEAVY` | Phần lớn bài là câu mẫu hoặc chép đề | Gắn cờ, không tính là dẫn chứng |

**Ví dụ của giảng viên đều nằm trong bộ mã:** Writing Part 4 nhầm văn phong (`W4_INFORMAL_IN_FORMAL`, `W4_FORMAL_IN_INFORMAL`, `W4_REGISTER_INCONSISTENT`, `W4_SAME_REGISTER`); Speaking Part 3 thiếu so sánh (`S3_NO_COMPARISON`); Speaking Part 4 thiếu lập luận trừu tượng (`S4_NO_ABSTRACT_DISCUSSION`). So với bản 1, hai mã Speaking này giờ có căn cứ trực tiếp từ đặc tả câu hỏi (Phụ lục E tr. 82–83), không còn là chính sách AptiMate.

Danh sách khóa theo version và lưu cùng kết quả chấm. Mỗi lời gọi AI chỉ nhận mã của **đúng Part đang chấm** (khoảng 15–20 mã), nên token tăng ít.

### 3.7 Thời gian chấm: 1–2 phút mỗi bài

| Bước | Cách làm | Thời gian dự kiến |
| :---- | :---- | :---- |
| Lớp 1 | Tính ở máy chủ, dữ liệu tham chiếu nạp sẵn trong bộ nhớ | Dưới 1 giây |
| Lớp 2, Writing | 4 Part gọi **song song**, sau đó một lời gọi tổng hợp | Khoảng 30–60 giây |
| Lớp 2, Speaking | 4 Part gọi **song song**, mỗi lời gọi một đoạn audio | Khoảng 30–60 giây |
| Lớp 3, 4 | Tính ở máy chủ | Dưới 1 giây |

- Chỉ tiêu: 95% số bài chấm xong trong **120 giây**, tính từ lúc worker nhận job. Đo ở GĐ 2 và GĐ 3\.  
- Gọi song song phải tôn trọng giới hạn tốc độ của nhà cung cấp và cơ chế checkpoint hiện có. Mỗi Part lưu kết quả riêng nên vẫn khôi phục được khi lỗi.  
- Đặc tả task là phần cố định đầu prompt, nên dùng được prompt caching để giảm thời gian và chi phí.

---

## 4\. Kiểm định

### 4.0 Nguyên tắc: bộ đối chứng tách biệt hoàn toàn khỏi quy trình chấm

- **Bộ đối chứng do người dùng tự sinh bằng Codex, ở bên ngoài hệ thống**, dựa trên các đề đang có. Việc sinh không liên quan gì tới lúc chấm. Lúc chấm, mô hình chỉ dùng tài liệu tham chiếu và luật ở mục 3\.  
- **Chỉ dùng để so sánh và đánh giá.** Không chỉnh luật hay prompt dựa trên kết quả của bộ, không đưa mẫu vào prompt hay RAG, không dùng điểm chấm tay để sửa điểm của mô hình.  
- Kết quả chỉ được đọc **sau khi** đã khóa version prompt và bộ mã lỗi. Nếu sau đó phải sửa prompt vì một lỗi thấy được trong bộ, thì cần sinh bộ mới (`grading-gold-v2`) để có số liệu độc lập.

### 4.1 Bộ dữ liệu đối chứng

**Số lượng:** người dùng quyết định theo số đề đang có. Tối thiểu 5–8 mẫu mỗi Part theo góp ý của giảng viên, phủ mọi mức của thang Phụ lục H. Mỗi mã lỗi có tác động "Trần" nên có ít nhất 2 mẫu mắc lỗi, và có mẫu không mắc để đo báo nhầm.

**Khuyến nghị khi sinh** (người dùng làm bên ngoài, không bắt buộc):

- Codex khác nhà cung cấp với model chấm chính (Gemini), như vậy là tốt.  
- Ghi lại mức định sinh và lỗi định cài cho từng mẫu. Đây chỉ là thông tin phụ.  
- Không lọc mẫu bằng các phép đo của hệ thống chấm.  
- Speaking: kịch bản lời nói chuyển sang audio bằng TTS. Không đánh giá được phát âm và độ trôi chảy (mục 4.4).

**Định dạng nhập** (`grading-gold-v1.json`), mỗi mẫu gồm:

- mã mẫu;  
- Part và mã đề trong hệ thống;  
- bài làm (văn bản, hoặc file audio cho Speaking);  
- *tùy chọn:* mức định sinh, lỗi định cài, model sinh.

Script trong repo kiểm tra định dạng rồi nhập. Audio để ở storage, không commit vào git.

**Chấm tay (người dùng là người chấm duy nhất):**

1. **Tự hiệu chỉnh trước khi chấm:** đọc Phụ lục H và mục 1.2, chấm thử vài mẫu **ở tầng phụ** (TM mục 4.4.3.2, tr. 30).  
2. **Chấm mù, tách từng Part:** script xuất phiếu chỉ có đề và bài làm, xáo trộn thứ tự. Phiếu không có mức định sinh, không có điểm của mô hình, không có điểm các Part khác (TM tr. 28).  
3. **Phiếu ghi:**  
   - điểm và mức mô tả;  
   - đánh giá từng câu hỏi đạt hay không;  
   - mã lỗi theo mục 3.6;  
   - độ tự tin.  
4. **Đo độ ổn định của chính người chấm:** sau ít nhất 7 ngày, chấm lại mù khoảng 20% số mẫu (intra-rater reliability, TM mục 4.4.3.4, tr. 30). Điểm chuẩn vẫn là lần chấm đầu.

### 4.2 Chỉ số và chỉ tiêu (đã chốt 07/12)

- **Điểm số** (từng Part, rồi gộp Writing và gộp Speaking):  
  - khớp đúng, lệch ±1, sai số tuyệt đối trung bình, ma trận nhầm lẫn, QWK;  
  - so với cơ chế hiện tại và với độ ổn định của người chấm.  
- **Phát hiện lỗi:** với từng mã, đếm số đúng, số báo nhầm, số bỏ sót, cùng precision và recall. Báo riêng các trường hợp bỏ sót lỗi có tác động "Trần".  
- **Đánh giá từng câu hỏi:** tỉ lệ mô hình và người chấm cùng kết luận một câu hỏi đạt hay không đạt yêu cầu.  
- **Chỉ tiêu:**  
  - lệch ±1 ≥ 85% mỗi Part, ≥ 90% gộp, không mẫu nào lệch từ 3 trở lên;  
  - QWK gộp ≥ 0,70 (Williamson, Xi & Breyer, 2012, *Educational Measurement: Issues and Practice* 31(1));  
  - mã có tác động "Trần": precision ≥ 80% và recall ≥ 80%;  
  - tốt hơn cơ chế hiện tại trên cùng bộ;  
  - 95% số bài chấm xong trong 120 giây.  
- Cỡ mẫu nhỏ, nên báo cáo luôn kèm số đếm thô.

### 4.3 Tầng phụ: kiểm tra hồi quy

Dùng **đề khác** với bộ đối chứng. Chạy tự động mỗi khi sửa prompt hoặc luật.

| Bộ | Cách tạo | Kỳ vọng |
| :---- | :---- | :---- |
| Mốc trên | Bài mẫu trong bộ đề | Đạt mức mục tiêu của task trở lên |
| Thang viết lại | AI viết lại bài mẫu thành bản A2, B1, B2: giữ ý, chỉ hạ ngữ pháp và từ vựng | Điểm giảm dần. **Test đúng lỗi "từ A2 vẫn được C"** |
| Bài bẫy | Ghép câu mẫu; chép đề; câu né đề; A2 rất dài; nhầm văn phong; Part 3 không so sánh; Part 4 chỉ kể chuyện cá nhân; Part 2 không tả ảnh | Đúng trần điểm và đúng mã lỗi |
| Ổn định | Chấm lặp 3 lần | Lệch ≤ 1 ở ≥ 95% số bài |

Không còn ngưỡng tự đặt nào cần hiệu chỉnh. Tầng này chỉ để phát hiện hồi quy và lỗi cài đặt luật.

### 4.4 Giới hạn, phải ghi trong báo cáo đồ án

- Bộ đối chứng do AI sinh, không phải bài thật. Lỗi mô phỏng có thể "gọn" hơn lỗi thật.  
- Chỉ có một người chấm, là người phát triển, không phải giám khảo được Hội đồng Anh đào tạo. Người chấm cũng là người chạy bước sinh mẫu.  
- Speaking dùng giọng đọc máy, nên không đánh giá được phát âm và độ trôi chảy.  
- Core Inventory chỉ là tài liệu tham chiếu gần nhất, vì danh sách ngữ pháp nội bộ của Aptis không công bố.  
- Kết quả là mức khớp với **người chấm của dự án** theo thang Phụ lục H, không phải mức khớp với điểm Aptis chính thức.

---

## 5\. Giai đoạn triển khai

Mỗi giai đoạn dừng để nghiệm thu. Commit tiếng Việt theo từng việc nhỏ. Test DB chỉ chạy trên DB có đuôi `_test`.

| GĐ | Nội dung | Ước lượng | Nghiệm thu |
| :---- | :---- | :---- | :---- |
| 0 | Công cụ cho bộ đối chứng: script nhập và kiểm tra định dạng, xuất phiếu chấm mù, nhập điểm chấm tay, bộ chạy đánh giá theo mục 4.2. Chạy **cơ chế hiện tại** trên bộ để lấy số liệu ban đầu. Người dùng sinh mẫu và chấm tay song song | 1,5 ngày | Bộ đã nhập đủ; có số liệu của cơ chế hiện tại |
| 1 | Dữ liệu tham chiếu và lớp 1: kiểm tra điều khoản BNC-20; nạp BNC-20; lập JSON ngữ pháp từ Core Inventory; `aptis-task-specs-v1.ts`; bộ đo lớp 1; chuyển file docx thành bộ mẫu câu và nhập vào RAG `PART_STRATEGY` | 4 ngày | Unit test từng phép đo; hồ sơ BNC-20 của bài mẫu trong bộ đề |
| 2 | Writing: lớp 2 (prompt theo Part, `questionAdequacy`, `descriptorEvidence`, `detectedIssues`); lớp 3 (luật mục 3.3, kiểm dẫn chứng); lớp 4; gọi song song 4 Part; gộp A.13.1, A.13.3, A.13.7; `writing-prompt-v6-evidence-gated` | 4–5 ngày | Unit test từng luật và từng mã; integration test checkpoint; đo thời gian |
| 3 | Speaking: chấm theo từng Part song song, như GĐ 2 trên transcript; gộp A.13.2, A.13.4, A.13.5; `speaking-rubric-v8-evidence-gated` | 3–4 ngày | Như GĐ 2; `countTokens`; đo thời gian |
| 4 | Tầng phụ (mục 4.3); khóa version; chạy bộ đối chứng để đánh giá; báo cáo `docs/GRADING_V2_REPORT.md` | 2–3 ngày | Đạt chỉ tiêu mục 4.2, hoặc báo cáo rõ phần chưa đạt |

&nbsp;

---

## 6\. Chi phí AI

- **Không còn khoản tạo 1.200 hướng dẫn chấm.**  
- **Mỗi bài chấm:** token vào tăng khoảng vài trăm mỗi Part (đặc tả task, mã lỗi, kết quả lớp 1). Phần đặc tả cố định dùng được prompt caching. Bù lại: rubric Speaking rút gọn (A.13.5), bỏ việc chấm lại cả bài khi `hasLanguage` mâu thuẫn (A.13.4), và toàn bộ danh sách tham chiếu ở máy chủ, không gửi cho AI.  
- **Kiểm định:** tầng phụ khoảng 800 lượt chấm Part. Bộ đối chứng: số mẫu × 2 cơ chế × 3 lần chấm.

---

## 7\. Rủi ro

- **Bộ nhận diện cấu trúc ngữ pháp bỏ sót** khiến dẫn chứng đúng bị loại, và điểm bị hạ oan. Giảm thiểu: bắt đầu với các cấu trúc Core Inventory phổ biến ở B1–B2; dẫn chứng không nhận diện được thì gắn cờ `EVIDENCE_UNVERIFIED` cho ai xem và tự xử lý, **không tự hạ** ở bản đầu; đối chiếu với NeoSCA ở GĐ 4\.  
- **Lập JSON từ Core Inventory tốn công** và dễ sai. Làm thủ công có kiểm tra, ghi rõ trang nguồn của từng mục.  
- **Transcript Speaking sai** làm dẫn chứng bị loại. Gắn cờ khi transcript ngắn bất thường so với thời lượng audio.  
- **Học viên lách luật** bằng cách chèn cấu trúc khó nhưng dùng sai. Lớp 3 chỉ nhận cấu trúc được AI xác nhận là "used accurately" kèm ngữ cảnh.  
- **Gọi song song bị giới hạn tốc độ** của nhà cung cấp. Có hàng đợi và giới hạn số lời gọi đồng thời.  
- **Mã lỗi bị hiểu sai nguồn gốc.** Giao diện ghi nguồn và trang tài liệu cho từng mã.

---

**Xử lý dẫn chứng đã chốt ngày 07/12.** Kiểm tra riêng vị trí trích dẫn và khả năng xác minh cấu trúc. Loại từng dẫn chứng bị trích sai, chép đề hoặc dùng sai rồi xét những dẫn chứng độc lập còn lại. Khi câu trích có thật nhưng bộ nhận diện chưa hỗ trợ hoặc transcript thiếu tin cậy, ghi `EVIDENCE_UNVERIFIED`, giữ câu trích và lý do. Chỉ chuyển rà soát với điểm tạm tính nếu dẫn chứng này quyết định việc vượt ngưỡng 2. Khi đã có dẫn chứng độc lập đủ mạnh, tiếp tục chấm theo mục 3.3(b). Khi một luật độc lập đã giới hạn điểm ở 2 hoặc thấp hơn, chốt theo luật đó và ghi rõ nguyên nhân.

## 8\. Quyết định

**Đã chốt (07/12):**

1. Số từ: 40–50 và 120–150 theo Aptis General. Không dùng phân bổ điểm trong file docx.

2. Câu né đề kiểu "mất gốc": 0 điểm, theo thang chính thức.

3. Người chấm tay là người dùng; bộ đối chứng do người dùng tự sinh bằng Codex bên ngoài; chỉ dùng để so sánh và đánh giá.

4. Speaking chấm theo từng Part.

5. `S3_NO_COMPARISON` dẫn tới tối đa 3/5. `S4_NO_ABSTRACT_DISCUSSION` không có trần riêng, chỉ dùng để xét câu 3 có đạt yêu cầu hay không.

6. Không ghi âm giọng thật.

7. Chỉ tiêu ở mục 4.2: giữ như đề xuất.

8. Bỏ hướng dẫn chấm theo từng đề, thay bằng đặc tả task cố định từ Phụ lục E và F.

9. Không dùng con số tự đặt. Chỉ dùng luật có trong tài liệu chính thức; chỉ các điều kiện ghi "must / need / necessary / required" là bắt buộc, phần còn lại chấm tổng thể (mục 3.3(b), đã chốt tại quyết định 11).

10. Core Inventory: dùng bản poster 2018 người dùng đã tải (mục 1.4).

11. Cách chấm theo mức (đã chốt 07/12): theo đúng quy trình hai bước của Hội đồng Anh (TR/2017/001, tr. 14–15). Mức 1–4 xếp theo best fit rồi xét có duy trì được không, không bắt đủ mọi gạch đầu dòng. Mức 5 bắt buộc đủ mọi tiêu chí mức mục tiêu và vượt ở ít nhất một mặt. Muốn ≥ 3 phải có dẫn chứng ngữ pháp mức mục tiêu (mục 3.3(b)).

&nbsp;
### Kết quả triển khai GĐ 2 ngày 07/12/2026

- Job Writing mới dùng `writing-prompt-v6-evidence-gated`. Máy chủ gửi đặc tả riêng từng Part cùng phép đo BNC hiện có, cấu trúc ngữ pháp và các đoạn dẫn chứng. Máy chủ tính điểm theo mức, số câu đạt yêu cầu, chủ đề, văn phong và dẫn chứng. Trường hợp cấu trúc chưa xác minh quyết định việc vượt 2 điểm có cờ rà soát và thông báo điểm tạm tính.
- Bốn Part có thể chấm đồng thời, các lượt bắt đầu tuân thủ khoảng cách cấu hình. Mỗi Part hợp lệ được lưu checkpoint. Bước tổng hợp chỉ chạy sau khi đủ các Part. Kết quả gồm điểm quy đổi, giải thích trần điểm và gợi ý từ tài liệu PART_STRATEGY đã duyệt theo Part.
- Kiểm tra offline đạt 180/180 test trong 14 suite và TypeScript backend đạt. Test checkpoint dùng provider giả lập, bao gồm tình huống ba Part thành công trong khi một Part lỗi và lần tiếp theo chỉ gọi Part thiếu cùng bước tổng hợp.
- Phép đo thật trên bài tổng hợp đã gửi 4 request Gemini cho 4 Part, cả 4 trả HTTP 429. Dừng sau 45,402 giây, không retry và không gọi tổng hợp. Còn thiếu phép đo thành công và số liệu p95. Cần duyệt riêng trước khi gọi lại.
- Cần bổ sung nguyên văn A.13.1 và A.13.7 để đối chiếu nghiệm thu hai tham chiếu này.

### Kết quả triển khai và nghiệm thu offline GĐ3 Speaking

- Luồng chấm chính dùng `speaking-rubric-v8-evidence-gated`. S1–S4 chạy độc lập và có thể chạy đồng thời. S4 có một bản ghi và ba câu hỏi. Phần bỏ trống nhận điểm tại máy chủ. Khôi phục checkpoint theo model, phiên bản và Part trong cùng lượt làm.
- Mỗi Part chỉ gửi ảnh, audio, câu hỏi và dẫn chứng của Part đó. Máy chủ đo transcript với bộ BNC hiện có và Core Inventory, đánh dấu phần chép đề/câu mẫu, đo thời lượng và hoạt động âm thanh. Đếm token trên đúng payload rồi đặt trước ngân sách cho từng Part.
- Điểm do máy chủ tính từ mức tổng thể, số câu đúng chủ đề và đủ nội dung, cấu trúc có dẫn chứng, điều kiện so sánh ở S3 và lượt nói liền mạch ở S4. Trường hợp cần rà soát được ghi trong kết quả. Full test quy đổi sang /50 và CEFR trên máy chủ.
- Test offline bao gồm từng mã lỗi trong đặc tả, trần điểm, dẫn chứng chép hoặc sai ID, transcript chưa chắc chắn, điểm 5–6, ngân sách, khôi phục từng Part, luồng 4 Part với 10 bản ghi giả lập và kiểm tra âm thanh bằng FFmpeg. Bộ hồi quy Speaking, Writing, productive-evidence và aptis-productive-scale đạt 346/346 test trong 26 suite. TypeScript backend đạt.
- Full test giả lập kiểm tra 1 lượt kiểm tra model, 4 lượt đếm token và 4 lượt chấm, tất cả qua HTTP mock. Phép đo này kiểm tra điều phối, không xác lập độ trễ production hoặc p95. Số request thực tới Gemini và Groq trong đợt nghiệm thu bằng 0. Chưa đối chiếu được nguyên văn A.13.2 từ kế hoạch Full Test.

### GĐ4 · Tầng phụ và khóa version ngày 07/12/2026

Đã khóa `productive-grading-v2.0.0` và BNC hiện dùng. Tầng phụ có 8 mốc trên, 3 bản viết lại và 8 bài bẫy. Đã chạy 57 lượt phát lại offline, 407/407 test đạt trong 28 suite. Chưa đo độ ổn định của model bằng lượt chấm thật. Bộ đối chứng chờ yêu cầu riêng của người dùng. Chi tiết về dữ liệu, điểm từng nhóm, manifest và cách chạy ở [báo cáo GĐ4](GRADING_V2_REPORT.md).
