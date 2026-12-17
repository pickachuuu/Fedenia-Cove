'use client';

import { Link as HeroLink } from '@heroui/react/link';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { createContext, startTransition, useContext, useOptimistic, type ComponentProps, type ReactNode } from 'react';

type Route = {
  path: string;
  params: URLSearchParams;
  changing: boolean;
  update(params: URLSearchParams, mode: 'push' | 'replace', state?: object): void;
  navigate(href: string, scroll?: boolean): void;
};

const RouteContext = createContext<Route | null>(null);

export function StaffRouteProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const [target, select] = useOptimistic<URL | null>(null);

  function navigate(href: string, scroll = true) {
    const url = new URL(href, location.href);
    startTransition(() => {
      select(url);
      router.push(href, { scroll: false });
    });
    if (scroll) window.scrollTo({ top: 0, behavior: 'instant' });
  }

  return (
    <RouteContext.Provider value={{
      path: target?.pathname ?? pathname,
      params: target?.searchParams ?? search,
      changing: !!target,
      navigate,
      update(params, mode, state = {}) {
        const url = new URL(target ?? location.href);
        url.search = params.toString();
        url.hash = '';
        // A tap can arrive before Next has committed the new browser URL.
        if (target) navigate(url.pathname + url.search, false);
        else if (mode === 'push') history.pushState(state, '', url);
        else history.replaceState(state, '', url);
      },
    }}>
      {children}
    </RouteContext.Provider>
  );
}

export function useStaffRoute() {
  const route = useContext(RouteContext);
  if (!route) throw new Error('Staff routes require the staff layout.');
  return route;
}

// Keep native Link behaviour for modified clicks, new tabs and fragment targets.
export function StaffLink({ href, onNavigate, ...props }: ComponentProps<typeof Link>) {
  const { navigate } = useStaffRoute();
  return <Link {...props} href={href} onNavigate={event => {
    if (onNavigate) return onNavigate(event);
    if (typeof href !== 'string' || !href.startsWith('/') || href.includes('#')) return;
    event.preventDefault();
    navigate(href);
  }} />;
}

export function StaffRecordLink({ href, children, className }: { href: string; children: ReactNode; className?: string }) {
  return (
    <HeroLink href={href} className={className}
      render={props => <StaffLink {...props as ComponentProps<'a'>} href={href} />}>
      {children}
    </HeroLink>
  );
}
