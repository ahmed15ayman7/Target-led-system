'use client';

import { useActionState } from 'react';
import { loginAction, type LoginState } from './actions';

export default function LoginForm({ localMode }: { localMode: boolean }) {
  const [state, action, pending] = useActionState<LoginState, FormData>(loginAction, {});

  return (
    <form action={action} className="box">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/assets/logo-on-blue.png" alt="تارجت" />
      <h1>دخول السيستم</h1>
      <p>موبايل وباسورد. مفيش تسجيل من هنا، المستخدمين بيتضافوا من صفحة المستخدمين.</p>
      <div className="field">
        <label htmlFor="phone">الموبايل</label>
        <input
          id="phone"
          name="phone"
          inputMode="tel"
          autoComplete="username"
          placeholder="01xxxxxxxxx"
          dir="ltr"
          required
        />
      </div>
      <div className="field">
        <label htmlFor="password">الباسورد</label>
        <input id="password" name="password" type="password" autoComplete="current-password" required />
      </div>
      {state.error ? <div className="note bad">{state.error}</div> : null}
      {localMode ? (
        <div className="note info">
          نسخة تطوير محلية: الدخول على قاعدة البيانات المحلية. على السيرفر بيتحوّل لدخول Supabase تلقائياً
          لما تتظبط مفاتيح المشروع.
        </div>
      ) : null}
      <button className="btn primary" type="submit" disabled={pending}>
        {pending ? 'بيدخل…' : 'دخول'}
      </button>
    </form>
  );
}
