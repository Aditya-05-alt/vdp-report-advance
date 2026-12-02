import { Suspense } from 'react';
import AuthLayout from '@/components/auth/AuthLayout';
import LoginForm from '@/components/auth/LoginForm';
import { isDemoMode, DEMO_EMAIL, DEMO_PASSWORD } from '@/lib/auth/demo';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

export const metadata = {
  title: 'Sign in · SmartAnalytics',
  description: 'Sign in to your SmartAnalytics dealer dashboard.',
};

export default function LoginPage() {
  const demo = isDemoMode();
  return (
    <AuthLayout>
      <Suspense fallback={null}>
        <LoginForm
          demoMode={demo}
          demoEmail={DEMO_EMAIL}
          demoPassword={DEMO_PASSWORD}
        />
      </Suspense>
    </AuthLayout>
  );
}
