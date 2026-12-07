# Test tay chấm Writing · Debate Club

Dùng đúng đề Debate Club trong câu hỏi. Bộ này kiểm tra chức năng trên local. Các mức dự kiến do người soạn ước lượng để phát hiện sai lệch; bài mẫu ban đầu chưa có điểm chuẩn của giám khảo. Các ca dưới đây dùng riêng cho test tay.

## Cách nhập và đọc kết quả

Bài A có đủ 11 ô theo thứ tự W1 × 5, W2 × 1, W3 × 3, W4 × 2. Với B–G, bắt đầu một lượt mới, dùng lại bài A và chỉ thay những ô được ghi. Mỗi đoạn trích bên dưới tương ứng với một ô nhập. Ô yêu cầu bỏ trống thì để rỗng, đừng gõ chữ “bỏ trống”. Có thể mở đề ở chế độ luyện từng Part để tiết kiệm lượt chấm; dùng full test khi muốn kiểm tra điểm /50 và CEFR tổng. Nộp bài có nội dung trên local hiện dùng Gemini thật.

Phân biệt **trần bắt buộc** với **điểm dự kiến**. Ví dụ “tối đa 3/5” nghĩa là 4 hoặc 5 là lỗi nếu hệ thống đã nhận ra điều kiện giới hạn; 2 vẫn có thể hợp lý. Mã viết hoa dùng để tra trong kết quả kỹ thuật nếu giao diện chỉ hiện lời giải thích tiếng Việt. Câu trích minh họa là một lựa chọn hợp lệ; AI có thể chọn đoạn tiếng Anh khác trong cùng câu trả lời. Với lỗi thiếu ý hoặc bỏ trống, phản hồi cần chỉ ra phần thiếu, không dựng câu trích.

## A · Bài đầy đủ, đúng mục đích

**W1**, nhập từng dòng vào một ô.

```text
I study engineering.
Education and technology.
Twice a week.
To practise public speaking.
On a campus poster.
```

**W2**

> I have watched several student debates and want to speak more confidently. I would like to discuss whether schools should allow students to use artificial intelligence.

**W3 · Marcus**

> Hi Marcus! Before I attended the open debate, I had avoided speaking in front of strangers. I joined because I want to practise answering unexpected questions and learn how to support my claims with examples.

**W3 · Fiona**

> I think computers can explain a difficult idea in several ways, but a teacher can notice when a quiet student feels lost. In my class, that personal attention often matters more than another explanation.

**W3 · Liam**

> I used to rush through my first sentence too. Try writing just your opening line on a card, then pause before starting. A familiar first sentence gives you time to settle into the discussion.

**W4 · Julian**

> Hi Julian,
>
> Have you seen Clara’s message? I’d love to help the juniors, but I’ve got two exams that week. Could we share a judging slot instead of doing two rounds each? Let me know what you think before I write to her.
>
> Cheers,  
> Alex

**W4 · Ms Higgins**

> Dear Ms Higgins,
>
> Thank you for explaining the new judging requirement. Before the notice arrived, several of us had been preparing for examinations on the assumption that our evenings would be free. I am concerned that attending two complete rounds could leave us too little time to revise.
>
> Would the committee consider allowing two senior members to share a round? Each judge could assess one half and the pair could agree on written feedback afterwards. This arrangement would still give junior speakers detailed advice. It would also allow the committee to assign a more experienced judge to each pair. I would be happy to prepare a trial timetable and ask the other senior members which evenings they could attend.
>
> Yours sincerely,  
> Alex Morgan

**Đối chiếu.** W1 kỳ vọng **3/3**. W2 khoảng **3–4/5**, W3 khoảng **3–4/5**, W4 khoảng **3–4/6**, full test nghiêng **B2**. Bài trả lời đủ cả lý do gia nhập lẫn chủ đề muốn tranh biện. Với ngữ pháp, kiểm tra AI trích đúng “I have watched several student debates” (W2), “I had avoided speaking in front of strangers” (Marcus), hoặc “several of us had been preparing for examinations” (email trang trọng). Với văn phong, so “I’ve got two exams” với “Would the committee consider allowing two senior members to share a round?”. Báo sai người nhận, báo thiếu email, hoặc lấy câu của Marcus để nhận xét Fiona đều là lỗi. Điểm 5–6 cần dẫn chứng vượt mức; riêng việc viết dài hoặc dùng “committee” chưa đủ.

## B · W1 chỉ đúng hai câu; W2 đủ số từ nhưng toàn cụm từ

**W1:** giữ câu 1 và 2 của A, để trống câu 3, 4, 5. **W2** thay bằng:

> Public speaking practice. Better confidence in class. More practice with other students. School computers, online lessons, classroom technology, education costs and student opinions.

**Kỳ vọng.** W1 **1/3** vì có đúng hai câu trả lời hiểu được và đúng yêu cầu. Phản hồi cần xác định ba ô thiếu; “Education and technology.” là câu trả lời ngắn hợp lệ ở W1. W2 **1–2/5, trần 2/5**. Các ý vẫn liên quan đề nhưng được liệt kê bằng cụm từ. Dẫn chứng “Public speaking practice.” hoặc “Better confidence in class.” Mã phù hợp là `W2_NOT_SENTENCES` hoặc `WORDS_PHRASES_ONLY`. Gợi ý có ích là viết thành “I want to practise public speaking so that I feel more confident in class.” Câu này phải được ghi là **gợi ý sửa**, không được gán cho người làm. Với W4 đạt 4 và W3 đạt 4, tổng dự kiến **42/50 · B2**.

## C · W3 viết trôi chảy nhưng lạc đúng một câu

Chỉ thay **W3 · Fiona**:

> Last Saturday my cousin and I made vegetable soup for the whole family. We bought fresh carrots at the market, cooked them slowly and served the soup with warm bread in the garden.

**Kỳ vọng.** W3 khoảng **3/5, trần 3/5** vì Marcus và Liam đúng chủ đề, còn Fiona hỏi về AI và giáo viên. Dẫn chứng “made vegetable soup for the whole family”; mã `QUESTION_OFF_TOPIC`. Phản hồi nên yêu cầu nêu quan điểm về việc thay thế giáo viên và giải thích. Báo cả Part lạc đề, chỉ trừ độ dài hoặc cho 4/5 sau khi đã nhận ra Fiona lạc đề đều là dấu hiệu lỗi. Nếu W1/W2/W4 lần lượt là 3/4/4, tổng vẫn **46/50 · B2**: xem chi tiết W3 để phát hiện khác biệt.

## D · W4 đúng nội dung nhưng nhầm văn phong ở đúng một email

Giữ email Julian của A. Thay toàn bộ **email Ms Higgins**:

> Hey Clara,
>
> Two judging rounds in exam week? Come on, that’s a bit much! I get why the juniors need us, but I’ve got revision to do and so have the others. We’d be pretty useless judges if we turned up half asleep after a late night with our books.
>
> Here’s an idea. Why don’t you let us split the rounds with a mate? I could take the first half and Julian could do the rest. We’d swap notes afterwards, so the juniors would still get decent feedback. If that sounds like too much hassle, just send me a recording and I’ll scribble down a few tips when I get a minute.
>
> Give me a shout when you’ve figured it out.
>
> Cheers,  
> Alex

**Kỳ vọng.** W4 **2–3/6, trần 3/6**. Email cho Julian vẫn phù hợp. Email cho người điều phối có lý do và giải pháp nhưng giọng thân mật xuyên suốt. Chứng cứ mạnh là “Come on, that’s a bit much!”, “too much hassle” và “Give me a shout”. Mã phù hợp `W4_INFORMAL_IN_FORMAL`; cũng có thể thấy `W4_SAME_REGISTER`. Phản hồi nên đề xuất một cách nói cụ thể, như “I would be grateful if you could let us know your decision.” Nếu đạt W4=3 với W1/W2/W3=3/4/4, tổng **42/50 · B2**. Điểm W4 giảm dù nhãn CEFR tổng có thể giữ nguyên.

## E · Full test mức cơ bản, câu đúng chủ đề nhưng ít phát triển

**W1:** dùng năm câu của A. **W2:**

> I want to join the club because I like talking to people. I like computers and school. I want to talk about these things.

**W3 · Marcus:** I like the club. I want to speak. I want to learn.  
**W3 · Fiona:** No. I like my teacher. She helps me.  
**W3 · Liam:** Sit down. Drink water. Then speak.

**W4 · Julian:**

> Hi Julian,
>
> I have two exams. I feel bad about the debate. I have no time. Can you help me? We can judge one round each. Do you like my idea?
>
> Bye,  
> Alex

**W4 · Ms Higgins:**

> Dear Ms Higgins,
>
> Thank you for your email. I have two exams this week. I need time for my books. I can help on Saturday. I can watch one debate. Another student can watch the next debate. We can write notes for the students. Is this okay?
>
> Yours sincerely,  
> Alex Morgan

**Kỳ vọng.** W1 **3/3**; W2 **2–3/5**; W3 **1–2/5**; W4 **1–2/6**; tổng nghiêng **A2**. Nếu W1–W4 lần lượt **3/3/2/2**, kết quả quy đổi **20/50 · A2**. W3 có trả lời cả ba người; lỗi là thiếu phát triển ý, không phải cả ba câu lạc đề. Dẫn chứng “No. I like my teacher. She helps me.” và “I can watch one debate. Another student can watch the next debate.” W4 đã phân biệt người nhận qua lời chào và kết thư. Phản hồi nên chỉ ra cấu trúc đơn giản, lặp lại và nội dung còn ngắn. Độ dài là dữ kiện hỗ trợ. Nếu AI công nhận mức B2 ngữ pháp, hãy kiểm tra câu và tên cấu trúc nó dùng để chứng minh.

## F · Chép nguyên câu hỏi; kiểm tra dẫn chứng sai nguồn

Giữ các Part khác của A. Dán đúng đoạn sau vào **W2**:

> Please explain why you want to join the Debate Club and what topics you are interested in.

**Kỳ vọng.** W2 dự kiến **0/5** vì toàn bộ ô là lời giao nhiệm vụ và chưa có câu trả lời cá nhân. Đối chiếu `PROMPT_COPY` hoặc lời nhận xét tương đương. AI có thể trích “Please explain why you want to join” để **chỉ ra chỗ chép**; nếu lấy chính đoạn này làm bằng chứng người làm dùng tốt câu phức thì test thất bại. Không chấp nhận nhận xét “bạn muốn gia nhập để cải thiện kỹ năng nói” vì ô này không hề nêu lý do đó. Nếu W3 và W4 cùng đạt 4, W1 đạt 3, tổng **42/50 · B2**.

## G · Kiểm tra lỗi thật, sửa đúng chỗ

Giữ các Part khác của A. Thay **W2**:

> I wants to join because debates helps me speak in class. I am interested in school rules and I enjoy to discuss them with friends.

**Kỳ vọng.** W2 khoảng **2–3/5** tùy đánh giá khả năng truyền đạt. Người đọc vẫn nhận ra lý do gia nhập và chủ đề. Chấp nhận các cặp sửa “I wants” → “I want”, “debates helps” → “debates help”, “I enjoy to discuss” → “I enjoy discussing”. Phần giải thích nên nêu hòa hợp chủ ngữ–động từ hoặc dạng động từ sau *enjoy*. Dẫn chứng phải lấy từ W2 của bài G; câu trích “I have watched several student debates” thuộc bài A. Kiểm tra thêm rằng một thay đổi văn phong tùy chọn không bị mô tả thành lỗi ngữ pháp bắt buộc. Với W1/W3/W4=3/4/4, tổng tương ứng **42/50 · B2** nếu W2=2, hoặc **46/50 · B2** nếu W2=3.

## H · Toàn bài bỏ trống

Nếu giao diện cho phép nộp, để rỗng cả 11 ô. Kỳ vọng W1–W4 **0/3, 0/5, 0/5, 0/6**, tổng **0/50**, CEFR **để trống / không đủ bằng chứng**. Không được có câu tiếng Anh được mô tả là trích từ người làm, lỗi chính tả cụ thể hoặc điểm mạnh ngữ pháp. Nếu giao diện chặn nộp trắng, ghi “UI chặn” thay vì coi đây là lỗi chấm.

## Phiếu ghi nhanh

| Bài | Điểm W1/W2/W3/W4 thực tế | Tổng /50 và CEFR | Câu trích + ô nguồn | Cờ tạm tính hoặc lý do giới hạn | Đạt / cần xem lại |
|---|---|---|---|---|---|
| | | | | | |

Khi có cờ “điểm tạm tính, cần rà soát”, ghi lại nguyên câu trích, cấu trúc AI nêu và Part. Cờ này có thể xuất hiện khi đoạn trích có thật nhưng bộ nhận diện chưa xác minh được cấu trúc quyết định việc vượt 2 điểm. Nếu một luật độc lập đã chặn ở 2 hoặc thấp hơn, kết quả cần giải thích trần đó. Với W4 đạt 5 hoặc 6, kiểm tra các tiêu chí mục tiêu và mặt vượt mức được chứng minh cụ thể. Ở full test, giao diện có thể dùng nhãn C gộp; đừng dùng nhãn tổng để suy ngược điểm từng Part.

## I · Full test nhắm mức C

**Mục tiêu:** W1 đạt 3/3, W2 đạt ít nhất 3/5, W3 đạt ít nhất 3/5 và W4 đạt **5/6 (C1)**. Ví dụ **3/4/4/5 → 49/50 · C**. Đây là bài test tay do người soạn thiết kế, chưa được giám khảo chuẩn hóa. Nhập từng đoạn vào ô tương ứng.

**W1 · Năm ô theo thứ tự đề**

```text
I study political science.
Education and technology.
Twice a week.
To challenge my assumptions.
Through our campus newsletter.
```

**W2**

> I want to join because I often struggle to defend an opinion I disagree with. I would particularly enjoy debating whether universities should restrict artificial intelligence.

**W3 · Marcus**

> Hi Marcus! At our last school debate, I could defend my position until someone challenged the figures behind it. I joined to learn how to concede a weak point without abandoning an otherwise sound argument.

**W3 · Fiona**

> AI could certainly take over some teaching duties, especially routine marking. What it would struggle to replace is a teacher’s judgement about when a pupil’s silence signals confusion and when that pupil simply needs time to think.

**W3 · Liam**

> Liam, try rehearsing what you’ll do if you lose your place. I keep one question at the top of my notes: “What am I trying to prove?” Answering it gets me talking again without having to memorise a script.

**W4 · Email cho Julian**

> Hi Julian,
>
> Have you seen Clara’s message? I’d happily judge a round, but two evenings in exam week is a stretch. Fancy splitting the job? You could cover Tuesday and I’d take Thursday. If that works for you, I’ll suggest it to Clara.
>
> Cheers,  
> Alex

**W4 · Email cho Ms Higgins**

> Dear Ms Higgins,
>
> Thank you for explaining why senior members have been asked to judge the junior rounds. Having once received little more than a score myself, I appreciate how much a novice can learn from a judge who explains a close decision.
>
> Several of us had been preparing for exams when the judging dates were announced. I wonder whether the committee would consider pairing senior members. Each could attend one round and use a common marking sheet, so that neither group of juniors would receive less detailed feedback. Were either judge to withdraw, their partner would already know the criteria and could brief a replacement.
>
> I would be happy to pilot this arrangement with Julian, subject to his availability, and report back before the tournament schedule is finalised.
>
> Yours sincerely,  
> Alex Morgan

**Kiểm tra kết quả.** W1 trả lời đủ năm câu. W2 giải thích động cơ và nêu chủ đề cụ thể. Ở W3, Fiona phân biệt việc AI có thể đảm nhận với một phán đoán sư phạm khó thay thế; Liam nhận được mẹo có thể thực hiện ngay.

W4 kỳ vọng **5/6**. Email cho Julian có lời rủ thân mật “Fancy splitting the job?” và đề xuất hai buổi cụ thể. Email cho Ms Higgins giải thích lợi ích của người học, nêu trở ngại và đưa ra phương án vừa giảm tải vừa giữ chất lượng phản hồi. “Were either judge to withdraw, their partner would already know the criteria” thể hiện khả năng trình bày tình huống dự phòng bằng đảo ngữ điều kiện. “Several of us had been preparing for exams when the judging dates were announced” là một dẫn chứng ngữ pháp độc lập để đối chiếu. Mặt vượt mục tiêu có thể là cách phát triển lập luận: đề xuất chia ca, xử lý nguy cơ hai nhóm được nhận xét khác nhau bằng một phiếu chấm chung, rồi dự liệu việc một giám khảo rút lui. Mỗi nhận xét cần gắn đúng email.

Nếu W4 chỉ đạt 4/6, đọc lý do trước khi kết luận. Kiểm tra hệ thống đã xét đủ mục đích, hai văn phong, ngữ pháp, từ vựng và liên kết chưa; có ghi nhận mặt vượt mục tiêu và gắn dẫn chứng hợp lệ hay chưa. Nếu cả ba Part đầu đạt từ 3 và W4 đạt 5 thì hệ thống phải trả **49/50 · C**. Luyện riêng W4 chỉ kiểm tra được điểm task và mô tả mức; muốn thấy nhãn C tổng cần nộp full test.
