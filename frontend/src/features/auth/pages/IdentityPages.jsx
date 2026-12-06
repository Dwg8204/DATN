import GoogleEnrollment from './GoogleEnrollment';
import ProfileSidebar from '../../profile/components/ProfileSidebar';
import { validatePassword } from '../utils/passwordValidation';
import layout from '../../profile/pages/ChangePasswordPage.module.css';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import api from '../../../services/api';
import { useAuth } from '../../../context/AuthContext';
import { safeReturnPath } from '../utils/authorization';
import styles from './Identity.module.css';

const errors = {
  GMAIL_LINK_INVALID: ['Liên kết hết hạn hoặc sai trình duyệt. Mở thư mới nhất trong trình duyệt đã đăng ký.', 'Open the latest email in the browser used to sign up.'],
  GMAIL_ACCOUNT_MISMATCH: ['Hãy mở lại liên kết trong thư và chọn đúng tài khoản Gmail đã đăng ký.', 'Reopen the email link and choose the Gmail account used to sign up.'],
  EMAIL_ALREADY_EXISTS: ['Email đã có tài khoản. Hãy đăng nhập rồi mở Phương thức đăng nhập để liên kết.', 'This email already has an account. Sign in and open Sign-in methods to link it.'],
  ACCOUNT_ALREADY_EXISTS: ['Tài khoản đã tồn tại. Hãy đăng nhập.', 'Account already exists. Please sign in.'],
  OTP_INVALID_OR_EXPIRED: ['Mã không đúng hoặc đã hết hạn.', 'The code is incorrect or expired.'],
  ENROLLMENT_EXPIRED: ['Phiên đăng ký đã hết hạn. Hãy bắt đầu lại.', 'Registration expired. Please start again.'],
  VERIFICATION_RATE_LIMIT: ['Vui lòng chờ ít nhất 60 giây. Tối đa 5 email mỗi giờ.', 'Please wait at least 60 seconds. Maximum 5 emails per hour.'],
  EMAIL_DELIVERY_FAILED: ['Chưa gửi được email. Vui lòng thử lại sau.', 'Email delivery failed. Please try again later.'],
  EMAIL_SERVICE_DISABLED: ['Dịch vụ gửi email chưa sẵn sàng. Vui lòng liên hệ quản trị viên.', 'Email delivery is unavailable. Please contact an administrator.'],
  OAUTH_CANCELLED: ['Bạn đã hủy đăng nhập.', 'You cancelled sign-in.'],
  OAUTH_STATE_INVALID: ['Phiên đăng nhập đã hết hạn hoặc đã được sử dụng. Hãy thử lại.', 'Sign-in expired or was already used. Please start again.'],
  OAUTH_PROVIDER_FAILED: ['Chưa kết nối được nhà cung cấp. Vui lòng thử lại.', 'Unable to sign in with this provider. Please try again.'],
  ACCOUNT_UNAVAILABLE: ['Tài khoản không khả dụng.', 'This account is unavailable.'],
  SET_PASSWORD_REQUIRED: ['Hãy thiết lập mật khẩu qua xác minh email trước khi quản lý liên kết.', 'Set a password through email verification before managing linked accounts.'],
  CURRENT_PASSWORD_INCORRECT: ['Mật khẩu hiện tại không đúng.', 'Current password is incorrect.'],
  LINK_EMAIL_IN_USE: ['Email Google này thuộc một tài khoản AptiMate khác. Hãy chọn tài khoản Google khác.', 'This Google email belongs to another AptiMate account. Choose a different Google account.'],
  LINK_EMAIL_UNAVAILABLE: ['Không lấy được email từ Google. Hãy chọn lại tài khoản Google.', 'Google did not provide an email. Please choose your Google account again.'],
  IDENTITY_ALREADY_LINKED: ['Tài khoản nhà cung cấp đã được liên kết.', 'This provider account is already linked.'],
};
function useWords() {
  const { i18n } = useTranslation();
  const vi = i18n.language?.startsWith('vi');
  return { text: (vn, en) => vi ? vn : en, error: e => {
    const code = typeof e === 'string' ? e : e?.response?.data?.error?.code || e?.response?.data?.code;
    return errors[code]?.[vi ? 0 : 1] || (vi ? 'Không thể hoàn thành. Vui lòng thử lại.' : 'Unable to complete. Please try again.');
  } };
}
const options = { notifyOnError: false, skipAuthRefresh: true };

export function VerifyEmailPage() {
  const { text, error } = useWords();
  const { login } = useAuth();
  const navigate = useNavigate();
  const [details, setDetails] = useState(null), [otp, setOtp] = useState('');
  const [busy, setBusy] = useState(false), [message, setMessage] = useState(''), [failure, setFailure] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [password, setPassword] = useState('');
  const { hash } = useLocation();
  const proofParams = new URLSearchParams(hash.slice(1));
  const confirmProof = proofParams.get('confirm');
  const gmailProof = proofParams.get('gmail');
  const consumed = useRef(null);
  const [passwordBound, setPasswordBound] = useState(false);
  const validPassword = !details?.social || !validatePassword(password, password);
  const [sentDetails, setSentDetails] = useState('');
  useEffect(() => {
    let active = true;
    api.get('/auth/registration', options).then(({data}) => { if (active) { setDetails(data); if(data.codeSent) setSentDetails(JSON.stringify([data.email,data.firstName,data.lastName])); } })
      .catch(e => { if (active) setFailure(error(e)); });
    return () => { active = false; };
  }, []);
  useEffect(() => { if (!cooldown) return; const id = setTimeout(() => setCooldown(v => v - 1), 1000); return () => clearTimeout(id); }, [cooldown]);
  async function send() {
    setBusy(true); setFailure('');
    try { await api.post('/auth/registration/send-code', { email: details.email, firstName: details.firstName, lastName: details.lastName, ...(details.social && {password}) }, options);
      setPasswordBound(true); setSentDetails(JSON.stringify([details.email,details.firstName,details.lastName])); setCooldown(60); setMessage(details.googleRequired ? text('Hãy mở thư mới nhất trong trình duyệt này và nhấn nút xác nhận.', 'Open the latest email in this browser and click the confirmation button.') : text('Đã gửi mã. Vui lòng kiểm tra email và thư rác.', 'Code sent. Please check your inbox and spam folder.'));
    } catch(e) { setFailure(error(e)); } finally { setBusy(false); }
  }
  useEffect(() => {
    if (!details || consumed.current === hash || (!gmailProof && !confirmProof)) return;
    consumed.current = hash;
    setFailure('');
    setBusy(true);
    async function complete() {
      try {
        if (gmailProof && details.googleRequired) {
          const {data} = await api.post('/auth/registration/google', { proof: gmailProof }, options);
          window.location.replace(data.url);
        } else if (confirmProof && details.googleSocial) {
          const {data} = await api.post('/auth/registration/verify', { otp: confirmProof }, options);
          login(data);
          navigate('/', { replace: true });
        } else {
          setFailure(error('GMAIL_LINK_INVALID'));
        }
      } catch (e) {
        const code = e.response?.data?.error?.code || e.response?.data?.code;
        setFailure(error(confirmProof && code === 'OTP_INVALID_OR_EXPIRED' ? 'GMAIL_LINK_INVALID' : e));
      }
      finally { setBusy(false); }
    }
    void complete();
  }, [details, hash, gmailProof, confirmProof, login, navigate, error]);
  async function verify(e) {
    e.preventDefault(); if (busy || (details.social && !passwordBound)) return; setBusy(true); setFailure('');
    try { const {data} = await api.post('/auth/registration/verify', {otp, ...(details.social && {password})}, options); login(data); navigate('/', {replace:true}); }
    catch(e) { setFailure(error(e)); } finally { setBusy(false); }
  }
  if ((!details && !failure) || (details?.googleSocial && confirmProof && !failure)) {
    return <section className={styles.card} role="status">
      {confirmProof ? text('Đang xác minh liên kết…', 'Verifying your link…') : text('Đang tải thông tin đăng ký…', 'Loading your registration…')}
    </section>;
  }
  if (details?.googleSocial) {
    if (failure) return <section className={styles.card}>
      <h1>{text('Xác minh email', 'Verify email')}</h1>
      <p role="alert" className={styles.error}>{failure}</p>
      <a href="/auth/verify-email">{text('Quay lại trang xác minh', 'Back to verification')}</a>
    </section>;
    return <GoogleEnrollment registration={details} errorMessage={error} />;
  }
  return <section className={styles.card}>
    <h1>{text('Xác minh email', 'Verify email')}</h1>
    {details && !details.googleRequired && <p className={styles.notice}>{text('Tài khoản chỉ được tạo sau khi xác minh. Mã có hiệu lực 10 phút.', 'Your account is created only after verification. Codes expire in 10 minutes.')}</p>}
    {failure && <p role="alert" className={styles.error}>{failure}</p>}
    {message && <p role="status">{message}</p>}
    {details?.googleRequired && <div className={styles.fields}>
      <p>{text('Mở liên kết trong thư gửi tới', 'Open the link sent to')} <strong>{details.email}</strong> {text('trong trình duyệt này để hoàn tất đăng ký.', 'in this browser to complete registration.')}</p>
      <button type="button" disabled={busy || cooldown > 0} onClick={send}>{text('Gửi lại thư xác minh', 'Resend verification email')}</button>
    </div>}
    {details && !details.googleRequired && <>
      <div className={styles.fields}>
        {[['firstName',text('Tên','First name')],['lastName',text('Họ','Last name')],['email','Email']].map(([key,label]) =>
          <label key={key}>{label} *<input type={key==='email'?'email':'text'} value={details[key]} required
            maxLength={key==='email'?320:100} readOnly={!details.social || Boolean(sentDetails)}
            onChange={e=>setDetails({...details,[key]:e.target.value})}/></label>)}
        {details.social && <label>{text('Tạo mật khẩu AptiMate', 'Create an AptiMate password')} *
          <input type="password" autoComplete="new-password" required value={password} readOnly={busy || passwordBound}
            onChange={event => { setPassword(event.target.value); setPasswordBound(false); setOtp(''); setMessage(''); }} />
          <small>{text('Ít nhất 8 ký tự, gồm chữ hoa, chữ thường, số và ký tự đặc biệt. Mật khẩu sẽ được khóa sau khi gửi yêu cầu xác minh.', 'Use at least 8 characters including uppercase, lowercase, a number and a special character. Your password is locked after verification is requested.')}</small>
        </label>}
      </div>
      <div className={styles.actions}><button type="button" disabled={busy || !validPassword || cooldown>0 || !details.email || !details.firstName.trim() || !details.lastName.trim()} onClick={send}>
        {text('Gửi / gửi lại mã','Send / resend code')}{cooldown ? ` (${cooldown}s)` : ''}</button></div>
      <form onSubmit={verify}><label>{text('Mã xác minh','Verification code')}<input value={otp} onChange={e=>setOtp(e.target.value.replace(/\D/g,'').slice(0,6))}
        inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required /></label>
        <button disabled={busy || otp.length!==6 || !sentDetails || (details.social && !passwordBound)}>{text('Xác nhận và tạo tài khoản','Verify and create account')}</button></form>
    </>}
    <p className={styles.notice}><Link to="/login">{text('Đã có tài khoản? Đăng nhập','Already have an account? Sign in')}</Link></p>
    <Link to="/signup">{text('Bắt đầu đăng ký lại','Start registration again')}</Link>
  </section>;
}

export function OAuthCompletePage() {
  const [params] = useSearchParams();
  const { login } = useAuth(); const navigate = useNavigate(); const {text,error}=useWords();
  const [failure,setFailure]=useState(params.get('error') ? error(params.get('error')) : '');
  useEffect(()=> {
    if(params.get('error')) return;
    let active=true;
    api.get('/auth/me',{notifyOnError:false}).then(({data})=>{if(active){login({profile:data});navigate(safeReturnPath(params.get('returnTo'),data.role),{replace:true});}})
      .catch(e=>{if(active)setFailure(error(e));});
    return ()=>{active=false;};
  },[]);
  return <section className={styles.card}><h1>{text('Đăng nhập','Sign in')}</h1>
    <p role={failure?'alert':'status'}>{failure || text('Đang hoàn tất đăng nhập…','Completing sign-in…')}</p>
    <Link to="/login">{text('Quay lại đăng nhập','Back to sign in')}</Link></section>;
}

export function ConnectionsPage() {
  const {text,error}=useWords(); const {logout}=useAuth(); const navigate=useNavigate();
  const [data,setData]=useState(null),[providers,setProviders]=useState({});
  const [params] = useSearchParams();
  const [busy,setBusy]=useState(false),[failure,setFailure]=useState(() => params.get('error') ? error(params.get('error')) : '');
  useEffect(()=>{let active=true; Promise.all([api.get('/auth/identities',{notifyOnError:false}),api.get('/auth/providers',options)])
    .then(([a,b])=>{if(active){setData(a.data);setProviders(b.data);}}).catch(e=>{if(active)setFailure(error(e));});return()=>{active=false;};},[]);
  async function manage(provider,remove) {
    if(remove && !window.confirm(text('Gỡ liên kết và đăng xuất các phiên hiện tại?','Unlink and sign out current sessions?')))return;
    setBusy(true);setFailure('');
    try {
      if(remove){await api.delete(`/auth/identities/${provider}`,{notifyOnError:false});await logout({remote:false});navigate('/login');}
      else {const {data}=await api.post(`/auth/identities/${provider}/link`,{},{notifyOnError:false});window.location.assign(data.url);}
    }catch(e){setFailure(error(e));setBusy(false);}
  }
  return <div className={layout.page}>
    <div className={layout.container}>
      <ProfileSidebar activeTab="info" />
      <main className={layout.content}>
        <h1 className={layout.title}>{text('Liên kết tài khoản', 'Account connections')}</h1>
        <div className={layout.form}>
          {failure && <p role="alert" className={styles.error}>{failure}</p>}
          {data && !data.hasPassword && <p>{text('Xác minh email để thiết lập mật khẩu trước khi thay đổi liên kết.', 'Verify your email to set a password before changing account connections.')} <Link to="/forgot-password">{text('Thiết lập mật khẩu','Set password')}</Link></p>}
          {data && ['google', 'facebook'].map(provider => {
            const linked = data.identities.some(identity => identity.provider === provider);
            return <div key={provider} className={layout.providerRow}>
              <div><strong>{provider === 'google' ? 'Google' : 'Facebook'}</strong><div>{linked ? text('Đã liên kết','Linked') : text('Chưa liên kết','Not linked')}</div></div>
              <button type="button" disabled={busy || !data.hasPassword || (!linked && !providers[provider])} onClick={() => manage(provider, linked)}>
                {linked ? text('Gỡ liên kết','Unlink') : text('Liên kết','Link')}
              </button>
            </div>;
          })}
          <div className={layout.actions}>
            <button type="button" className={`${layout.exitBtn} ${layout.connectionsExit}`} disabled={busy} onClick={() => navigate('/profile')}>{text('Thoát','Exit')}</button>
          </div>
        </div>
      </main>
    </div>
  </div>;
}
