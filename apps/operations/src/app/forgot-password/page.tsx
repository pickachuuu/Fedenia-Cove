import type { Metadata } from 'next';
import { AuthPage } from '../auth-page';
import { RecoveryForm } from './recovery-form';

export const metadata: Metadata = { title: 'Reset your password' };

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Reset your password" description="Enter the email address you use for Fedenia Cove Operations.">
      <RecoveryForm />
    </AuthPage>
  );
}
