import { createFileRoute } from '@tanstack/react-router';

import { LoginForm } from '~/components/login-form';

export const Route = createFileRoute('/login')({
  component: LoginPage,
});

function LoginPage() {
  return (
    <div className="mx-auto mt-12 w-full max-w-md px-4">
      <LoginForm />
    </div>
  );
}
