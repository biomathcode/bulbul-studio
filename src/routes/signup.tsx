import { createFileRoute } from '@tanstack/react-router';

import { SignupForm } from '~/components/signup-form';

export const Route = createFileRoute('/signup')({
  component: SignupPage,
});

function SignupPage() {
  return (
    <div className="mx-auto mt-12 w-full max-w-md px-4">
      <SignupForm />
    </div>
  );
}
