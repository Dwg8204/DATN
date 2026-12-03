import api from '../../../services/api';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import InfoTooltip from '../../../components/common/InfoTooltip';
import { useUiTranslation } from "../../../i18n/useUiTranslation.jsx";
import React, { useState, useEffect } from 'react';
import ProfileSidebar from '../components/ProfileSidebar';
import styles from './ChangePasswordPage.module.css';
import PasswordInput from '../../auth/components/PasswordInput';
import { useAuth } from '../../../context/AuthContext';
import ConfirmModal from '../../../components/common/ConfirmModal';
import { useToast } from '../../../context/ToastContext';
import { addPersonalNotification } from '../../../utils/notificationStorage';
import { useNavigate } from 'react-router-dom';
import { authApi, getApiError } from '../../auth/services/authApi';
import { validatePassword } from '../../auth/utils/passwordValidation';

export default function ChangePasswordPage() {
  const ui = useUiTranslation();
  const { i18n } = useTranslation();
  const vi = i18n.language?.startsWith('vi');
  const [hasPassword, setHasPassword] = useState(null);
  useEffect(() => { let active = true; api.get('/auth/identities', { notifyOnError: false }).then(({data}) => { if(active) setHasPassword(data.hasPassword); }).catch(()=>{}); return()=>{active=false;}; }, []);
  const { logout } = useAuth();
  const navigate = useNavigate();
  const { showError, showSuccess, dismissToast } = useToast();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showConfirm, setShowConfirm] = useState(false);
  const [busy, setBusy] = useState(false);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (busy) return;
    dismissToast();

    if (!currentPassword || !newPassword || !confirmPassword) {
      showError(ui("Please fill in all fields."));
      return;
    }

    const passwordError = validatePassword(newPassword, confirmPassword);
    if (passwordError) {
      showError(ui(passwordError));
      return;
    }

    setShowConfirm(true);
  };

  const executeSave = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await authApi.changePassword({ currentPassword, newPassword, confirmPassword });
      setShowConfirm(false);
      showSuccess(ui("Password changed successfully. Please sign in again."));
      try {
        addPersonalNotification('Password changed successfully.');
      } catch {
        // A full browser notification store must not turn a successful password change into an error.
      }
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      await logout({ remote: false });
      navigate('/login', { replace: true });
    } catch (requestError) {
      showError(getApiError(requestError, ui("Unable to update your password. Please try again.")));
      setShowConfirm(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={styles.page}>
      <div className={styles.container}>
        <ProfileSidebar activeTab="password" />

        <div className={styles.content}>
          <h1 className={styles.title}>{ui("Change password")}</h1>

          {hasPassword === false ? <p>{vi ? 'Tài khoản chưa có mật khẩu AptiMate.' : 'This account does not have an AptiMate password.'} <Link to="/forgot-password">{vi ? 'Xác minh email để thiết lập mật khẩu' : 'Verify email to set a password'}</Link></p> : <form className={styles.form} onSubmit={handleFormSubmit} noValidate>
            <div className={styles.inputCol}>
              <label htmlFor="change-current" className={styles.label}>{ui("Current password")} <span className={styles.requiredMark} aria-hidden="true">*</span></label>
              <PasswordInput
                className={styles.input}
                id="change-current"
                  required
                  value={currentPassword}
                onChange={e => setCurrentPassword(e.target.value)}
              />
            </div>

            <div className={styles.inputCol}>
              <label htmlFor="change-new" className={styles.label}>{ui("New Password")} <span className={styles.requiredMark} aria-hidden="true">*</span> <InfoTooltip compact label={ui("More information")} text={ui("Password must contain at least 8 characters, an uppercase letter (A-Z), a lowercase letter (a-z), a number and a special character.")} /></label>
              <PasswordInput
                className={styles.input}
                id="change-new"
                  required
                  value={newPassword}
                onChange={e => setNewPassword(e.target.value)}
              />
            </div>

            <div className={styles.inputCol}>
              <label htmlFor="change-confirm" className={styles.label}>{ui("Confirm New Password")} <span className={styles.requiredMark} aria-hidden="true">*</span></label>
              <PasswordInput
                className={styles.input}
                id="change-confirm"
                  required
                  value={confirmPassword}
                onChange={e => setConfirmPassword(e.target.value)}
              />
            </div>

            <div className={styles.actions}>
              <button type="button" disabled={busy} className={styles.exitBtn} onClick={() => navigate('/profile')}>{vi ? 'Thoát' : 'Exit'}</button>
              <button type="submit" disabled={busy} className={styles.saveBtn}>{ui("Save changes")}</button>
            </div>
          </form>}

          {hasPassword === false && <button type="button" disabled={busy} className={styles.exitBtn} onClick={() => navigate('/profile')}>{vi ? 'Thoát' : 'Exit'}</button>}
          {showConfirm && (
            <ConfirmModal
              title={ui("Change password")}
              message="Are you sure you want to change your password?"
              onConfirm={executeSave}
              onCancel={() => setShowConfirm(false)}
            />
          )}

        </div>
      </div>
    </div>
  );
}
