import { Suspense, lazy } from 'react';
import { useSettings } from '@/hooks/data';
import { useApplySettings, useBackendEvents } from '@/hooks/events';
import { AppShell } from '@/layouts/AppShell';
import { ConfirmHost, Toaster } from '@/components/ui/dialog';
import { Button, Spinner } from '@/components/ui';
import { recoveryHint, toAppError } from '@/services/ipc';

const Onboarding = lazy(() => import('@/features/onboarding/Onboarding'));

export default function App() {
  const { data: settings, error, refetch, isLoading } = useSettings();
  useBackendEvents({ main: true });
  useApplySettings(settings);

  let body;
  if (isLoading) body = <Spinner label="Starting AS2 Tracker" />;
  else if (error || !settings) {
    const e = toAppError(error);
    body = (
      <div role="alert" className="mx-auto mt-24 max-w-md rounded-lg border border-danger/50 bg-danger/10 p-5">
        <h1 className="font-display text-lg font-semibold">Settings could not be loaded</h1>
        <p className="mt-1 text-sm text-muted">{e.message} {recoveryHint(e)}</p>
        <Button className="mt-3" onClick={() => void refetch()}>Try again</Button>
      </div>
    );
  } else if (!settings.onboarded) {
    body = (
      <Suspense fallback={<Spinner />}>
        <Onboarding />
      </Suspense>
    );
  } else body = <AppShell />;

  return (
    <>
      {body}
      <Toaster />
      <ConfirmHost />
    </>
  );
}
