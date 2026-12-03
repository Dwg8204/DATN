import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../../services/api';
import styles from './Identity.module.css';

export default function AuthPrivacyPage({deletion=false}) {
  const {i18n}=useTranslation(); const vi=i18n.language?.startsWith('vi');
  const text=(a,b)=>vi?a:b; const [email,setEmail]=useState('');
  useEffect(()=>{let active=true;api.get('/auth/providers',{notifyOnError:false,skipAuthRefresh:true}).then(({data})=>{if(active)setEmail(data.supportEmail||'');}).catch(()=>{});return()=>{active=false;};},[]);
  return <article className={styles.card}>
    <h1>{deletion?text('Yêu cầu xóa dữ liệu','Request data deletion'):text('Quyền riêng tư khi sử dụng AptiMate','Privacy when using AptiMate')}</h1>
    {deletion?<>
      <p>{text('Bạn có thể yêu cầu xóa liên kết Google/Facebook hoặc yêu cầu xóa tài khoản và dữ liệu cá nhân liên quan. Đây là hai phạm vi khác nhau.','You may request removal of a Google/Facebook connection or deletion of your account and associated personal data. These are different requests.')}</p>
      <p>{text('Gửi yêu cầu từ email của tài khoản, ghi rõ phạm vi cần xóa và nhà cung cấp đã liên kết. Quản trị viên sẽ xác minh quyền sở hữu trước khi xử lý và thông báo kết quả qua email. Không gửi mật khẩu, mã OTP hoặc khóa truy cập.','Send your request from your account email, specifying what to delete and the linked provider. An administrator will verify ownership before processing and notify you by email. Do not send passwords, OTPs or access tokens.')}</p>
      <p><Link to="/account/connections">{text('Bạn cũng có thể tự gỡ liên kết trong Phương thức đăng nhập. Gỡ liên kết không xóa lịch sử học tập.','You can also unlink providers in Sign-in methods. Unlinking does not delete learning history.')}</Link></p>
    </>:<>
      <p>{text('AptiMate xử lý thông tin tài khoản và dữ liệu học tập để cung cấp các chức năng luyện thi, xem kết quả và hỗ trợ học tập.','AptiMate processes account and learning data to provide practice, results and learning assistance.')}</p>
      <p>{text('Khi bạn chọn Google hoặc Facebook, hệ thống nhận mã định danh nhà cung cấp, tên và email nếu được cung cấp. Thông tin này được dùng để xác thực và liên kết tài khoản; AptiMate không yêu cầu quyền đọc bài đăng, danh sách bạn bè hoặc hộp thư.','When you choose Google or Facebook, the system receives a provider identifier, name and email if available. These are used for authentication and account linking. AptiMate does not request access to posts, friends lists or mailboxes.')}</p>
      <p>{text('Cookie phiên được dùng để duy trì đăng nhập. Token nhà cung cấp được xử lý trên backend trong giao dịch đăng nhập, không lưu vào localStorage của trình duyệt. Hồ sơ đăng ký chưa hoàn tất chỉ tồn tại tạm thời; tài khoản mới được tạo sau khi xác minh email.','Session cookies maintain sign-in. Provider tokens are processed on the backend during sign-in and are not stored in browser localStorage. Unfinished registration profiles are temporary; new accounts are created after email verification.')}</p>
      <p>{text('Khi sử dụng chức năng AI, bài làm và ngữ cảnh cần thiết được gửi tới dịch vụ AI phục vụ xử lý. Ảnh và âm thanh có thể được lưu qua dịch vụ lưu trữ của hệ thống. Quy trình này độc lập với việc lựa chọn phương thức đăng nhập.','When using AI features, your answers and necessary context are sent to AI services for processing. Images and audio may be stored through the system’s storage service. This processing is separate from your choice of sign-in method.')}</p>
      <p><Link to="/data-deletion">{text('Xem cách yêu cầu xóa dữ liệu','How to request data deletion')}</Link></p>
    </>}
    <p>{text('Liên hệ phụ trách dữ liệu:','Data contact:')} {email?<a href={`mailto:${email}`}>{email}</a>:text('Chưa được cấu hình. Các phương thức đăng nhập mạng xã hội cần được cấu hình đầy đủ trước khi phát hành.','Not configured. Social sign-in must be fully configured before release.')}</p>
  </article>;
}
