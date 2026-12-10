import { useTranslation } from 'react-i18next';
import styles from './HeroBanner.module.css';
import { useEffect, useState } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../../../context/AuthContext';
import { personalizationApi as api } from '../../../features/personalization/services/personalizationApi';
import OnboardingDialog from '../../../features/personalization/components/OnboardingDialog';
import { reminderKey } from '../../../features/personalization/services/onboardingReminder';

export default function HeroBanner() {
  const { user } = useAuth();
  return <Banner key={user?.id ?? 'guest'} user={user}/>;
}

function Banner({ user }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const requestedPlan = new URLSearchParams(location.search).get('open') === 'study-plan';
  const [step,setStep] = useState(null);
  const [profile,setProfile] = useState(null);
  const [goal,setGoal] = useState(undefined);
  const pref = reminderKey(user?.id);
  const [never,setNever] = useState(()=>localStorage.getItem(pref+':hidden')==='1');
  useEffect(()=>{
    if(user?.role!=='STUDENT') return;
    let active=true;
    Promise.all([api.goal(),api.ability()]).then(([current,ability])=>{
      if(!active)return;
      setGoal(current.goal);setProfile(ability);
      if(requestedPlan){
        if(current.goal)navigate('/profile/dashboard',{replace:true});
        else {navigate('/',{replace:true});setStep('form')}
        return;
      }
      if(localStorage.getItem(pref+':hidden')==='1')return;
      const today = new Date().toLocaleDateString('en-CA');
      const lastShownKey = pref + ':lastShownDay';
      if(localStorage.getItem(lastShownKey)===today)return;
      if(!current.goal || ability.placement?.complete===false){
        localStorage.setItem(lastShownKey,today);
        setStep(previous=>previous??(current.goal?'placement':'welcome'));
      }
    }).catch(()=>{/* Manual access still opens the dashboard when status is unavailable. */});
    return ()=>{active=false};
  },[user?.role,pref,requestedPlan,navigate]);
  function close(){
    setStep(null);
  }
  function openPlan(){
    if(!user)return navigate('/login',{state:{from:'/?open=study-plan'}});
    if(goal===null&&user.role==='STUDENT')setStep('form');
    else navigate('/profile/dashboard');
  }
  return (
    <section className={styles.heroBanner} aria-labelledby="home-banner-title">
      <h1 id="home-banner-title">
        {t('onboard.hero')}
      </h1>
      <p>{t('onboard.heroText')}</p>
      <div className={styles.actions}><button onClick={openPlan}>{t('onboard.plan')}</button><Link to="/full-test/tests">{t('onboard.test')}</Link></div>
      {step && <OnboardingDialog step={step} setStep={setStep} close={close} profile={profile} never={never}
        setNever={value=>{setNever(value);if(value)localStorage.setItem(pref+':hidden','1');else localStorage.removeItem(pref+':hidden')}}
        onCreated={()=>navigate('/profile/dashboard',{state:{goalJustCreated:true}})}/>}
    </section>
  );
}
