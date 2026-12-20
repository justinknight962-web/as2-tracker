import { StrictMode, Suspense, lazy } from 'react';
import { createRoot } from 'react-dom/client';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { TooltipProvider } from '@radix-ui/react-tooltip';
import '@/styles/index.css';
import { api } from '@/services/api';

const App = lazy(() => import('@/App'));
const OverlayApp = lazy(() => import('@/features/overlays/OverlayApp'));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, refetchOnWindowFocus: false, staleTime: 5_000 },
  },
});

// Overlay windows load "index.html#/overlay/<kind>".
const overlayKind = /^#\/overlay\/([a-z]+)/.exec(location.hash)?.[1] ?? null;
if (overlayKind) document.documentElement.classList.add('overlay');

window.addEventListener('error', (e) => void api.logError('window', String(e.message)).catch(() => {}));
window.addEventListener('unhandledrejection', (e) => void api.logError('promise', String((e.reason as Error)?.message ?? e.reason)).catch(() => {}));

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Suspense fallback={null}>{overlayKind ? <OverlayApp kind={overlayKind} /> : <App />}</Suspense>
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
