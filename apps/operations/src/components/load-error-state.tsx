'use client';

import { Button } from '@heroui/react/button';
import { useRouter } from 'next/navigation';
import { useTransition } from 'react';
import { EmptyState } from './empty-state';

export function LoadErrorState({ title, description = 'Check your connection and try again.', onRetry, isRetrying }: {
  title: string;
  description?: string;
  onRetry?: () => void;
  isRetrying?: boolean;
}) {
  const router = useRouter();
  const [refreshing, startTransition] = useTransition();

  return (
    <EmptyState scene="disconnected" title={title} description={description}>
      <Button isPending={refreshing || isRetrying} onPress={onRetry ?? (() => startTransition(() => router.refresh()))}>
        Retry
      </Button>
    </EmptyState>
  );
}
