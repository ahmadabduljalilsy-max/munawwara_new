import React from 'react';
import { motion } from 'motion/react';
import { Bus, ShieldCheck, Activity, Users, MapPin, CheckCircle2 } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase';
import { useAuth } from '../lib/AuthContext';
import { DmtcLogo } from './DmtcLogo';

export const AuthPage: React.FC = () => {
  const { profile, loading: authLoading } = useAuth();
  const [localLoading, setLocalLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const handleSignIn = async () => {
    if (localLoading) return;
    setLocalLoading(true);
    setError(null);
    try {
      await signInWithGoogle();
    } catch (err: any) {
      console.error('Sign in error:', err);
      if (err.code === 'auth/popup-blocked') {
        setError('تعذر فتح نافذة تسجيل الدخول. يرجى السماح بالنوافذ المنبثقة.');
      } else if (err.code === 'auth/cancelled-popup-request' || err.code === 'auth/popup-closed-by-user') {
        // User closed the popup, don't show error
      } else if (err.code === 'auth/unauthorized-domain') {
        setError('هذا النطاق غير مصرح به في إعدادات Firebase. يرجى إضافة النطاق الحالي إلى قائمة النطاقات المصرح بها في وحدة تحكم Firebase (Authentication > Settings > Authorized domains).');
      } else {
        setError('حدث خطأ أثناء تسجيل الدخول. يرجى المحاولة مرة أخرى.');
      }
    } finally {
      setLocalLoading(false);
    }
  };

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background" dir="rtl">
        <div className="flex flex-col items-center gap-6">
          <motion.div 
            animate={{ scale: [1, 1.04, 1], opacity: [0.85, 1, 0.85] }}
            transition={{ duration: 2, repeat: Infinity }}
            className="flex items-center justify-center"
          >
            <DmtcLogo size="lg" variant="full" />
          </motion.div>
          <div className="text-xl font-black text-primary">جاري تحضير النظام...</div>
        </div>
      </div>
    );
  }

  // If user is logged in but not approved
  if (profile && !profile.approved) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background p-4 font-sans text-right" dir="rtl">
        <motion.div 
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          className="soft-panel p-10 max-w-md w-full text-center relative overflow-hidden shadow-2xl"
        >
          <div className="flex items-center justify-center mx-auto mb-6 relative z-10">
            <DmtcLogo size="lg" variant="full" />
          </div>
          <h1 className="text-2xl font-black text-text-main mb-3">الحساب قيد المراجعة</h1>
          <p className="text-slate-700 dark:text-slate-300 text-sm font-semibold leading-relaxed mb-8">
            شكراً لتسجيلك. حسابك حالياً بانتظار الاعتماد من قِبل إدارة التشغيل بشركة درة المنورة للنقليات.
          </p>
          <div className="p-4 bg-amber-50 dark:bg-amber-950/40 rounded-2xl border border-amber-200 dark:border-amber-800 flex items-center justify-center gap-3 text-amber-800 dark:text-amber-300 text-[13px] font-bold shadow-2xs">
            حالة الحساب: {profile.role === 'pending' ? 'بانتظار موافقة الإدارة' : 'غير مفعل'}
          </div>
        </motion.div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex flex-col md:flex-row font-sans text-right overflow-hidden" dir="rtl">
      {/* Left side - Login Form (Malwarebytes Clean Soft Panel) */}
      <div className="md:w-1/2 flex items-center justify-center p-6 md:p-14 relative z-10">
        <motion.div 
          initial={{ opacity: 0, scale: 0.95, y: 15 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          transition={{ duration: 0.5, ease: "easeOut" }}
          className="soft-panel p-8 md:p-12 w-full max-w-md shadow-2xl"
        >
          <div className="mb-7 text-center md:text-right">
            <div className="mb-4 flex justify-center md:justify-start">
              <DmtcLogo size="md" variant="full" />
            </div>
            <h3 className="text-2xl font-black text-text-main mt-2">تسجيل الدخول للمنظومة</h3>
            <p className="text-[13px] font-semibold text-slate-600 dark:text-slate-300 mt-1.5">قسم التشغيل والرقابة الميدانية · نقل العمال</p>
          </div>

          <button 
            onClick={handleSignIn}
            disabled={localLoading}
            className={`w-full flex items-center justify-center gap-2.5 py-3.5 px-4 sm:px-6 soft-btn-primary font-black text-[13px] sm:text-sm whitespace-nowrap transition-all duration-300 transform active:scale-98 cursor-pointer
              ${localLoading ? 'opacity-70 cursor-not-allowed' : ''}
            `}
          >
            {localLoading ? (
              <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin shrink-0" />
            ) : (
              <div className="bg-white p-1 rounded-md shadow-2xs shrink-0">
                <img src="https://www.google.com/favicon.ico" alt="Google" loading="lazy" decoding="async" className="w-4 h-4" />
              </div>
            )}
            <span className="whitespace-nowrap">
              {localLoading ? 'جاري التحقق...' : 'تسجيل الدخول عبر Google'}
            </span>
          </button>

          {error && (
            <div className="mt-4 p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 rounded-xl text-red-700 dark:text-red-300 text-[13px] font-bold text-center">
              {error}
            </div>
          )}

          <div className="mt-7 p-4 bg-blue-50/70 dark:bg-slate-800/70 rounded-2xl border border-blue-100/90 dark:border-slate-700 flex flex-col gap-2">
             <div className="flex items-center gap-2 text-primary font-black text-[13px]">
                <ShieldCheck className="w-4 h-4 shrink-0" />
                <span>دخول آمن وموثق - شركة درة المنورة للنقليات</span>
             </div>
             <p className="text-[13px] text-slate-700 dark:text-slate-300 leading-relaxed font-medium">
               منظومة سحابية مخصصة لفريق الإشراف، المتابعة اللحظية لأسطول الحافلات، وجداول تشغيل الكوادر.
             </p>
          </div>

          <div className="mt-6 text-center text-[13px] text-slate-600 dark:text-slate-400 font-semibold">
            © {new Date().getFullYear()} شركة درة المنورة للنقليات DMTC. جميع الحقوق محفوظة.
          </div>
        </motion.div>
      </div>

      {/* Right side - Branding & Feature Cards (Malwarebytes Aesthetic) */}
      <div className="md:flex-1 relative flex flex-col justify-between p-8 lg:p-16 overflow-hidden bg-gradient-to-br from-blue-100/40 via-white to-blue-50/60 dark:from-slate-900 dark:via-slate-900 dark:to-slate-950 border-r border-border">
        {/* Soft Radial Ambient Highlight */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-primary/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-0 w-96 h-96 bg-cyan-400/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 max-w-xl">
          <div className="mb-7">
            <h2 className="text-xl sm:text-2xl lg:text-[28px] font-black text-text-main leading-snug">
              شركة درة المنورة للنقليات
            </h2>
            <span dir="ltr" className="text-[13px] font-bold text-primary tracking-wide mt-1.5 inline-block text-left">
              Durrat Al-Munawwarah Transport Co. (DMTC)
            </span>
          </div>

          <p className="text-slate-700 dark:text-slate-300 text-base font-medium leading-relaxed mb-8">
            منظومة رقمية متقدمة مبنية على أحدث معايير المراقبة والتحكم اللحظي، تتيح إدارة شاملة لأسطول الحافلات والكوادر الميدانية ومسيرات الرواتب.
          </p>

          {/* Feature Highlights Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="soft-panel p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-blue-50 dark:bg-blue-950/60 text-primary flex items-center justify-center shrink-0">
                <Bus className="w-5 h-5" />
              </div>
              <div className="text-right">
                <h4 className="text-sm font-black text-text-main">إدارة الأسطول</h4>
                <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">جاهزية الحافلات وتوزيعها</p>
              </div>
            </div>

            <div className="soft-panel p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400 flex items-center justify-center shrink-0">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <div className="text-right">
                <h4 className="text-sm font-black text-text-main">الرقابة والمتابعة</h4>
                <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">سجل السائقين ومواقع العمل</p>
              </div>
            </div>

            <div className="soft-panel p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-[#4A148C] dark:text-purple-300 flex items-center justify-center shrink-0">
                <Activity className="w-5 h-5" />
              </div>
              <div className="text-right">
                <h4 className="text-sm font-black text-text-main">مسيرات الرواتب</h4>
                <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">حساب آلي وجبر الفواصل</p>
              </div>
            </div>

            <div className="soft-panel p-4 flex items-center gap-3.5 shadow-2xs">
              <div className="w-10 h-10 rounded-xl bg-amber-50 dark:bg-amber-950/60 text-amber-700 dark:text-amber-400 flex items-center justify-center shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div className="text-right">
                <h4 className="text-sm font-black text-text-main">تغطية جغرافية شاملة</h4>
                <p className="text-[13px] text-slate-600 dark:text-slate-300 font-medium mt-0.5">مواقع تشغيل متعددة بالمملكة</p>
              </div>
            </div>
          </div>
        </div>

        <div className="relative z-10 mt-10 pt-4 border-t border-border/60">
          <p className="text-slate-700 dark:text-slate-300 text-[13px] font-semibold">
            قسم التشغيل ونقل العمال · شركة درة المنورة لنقل الحجاج والمعتمرين
          </p>
        </div>
      </div>
    </div>
  );
};
