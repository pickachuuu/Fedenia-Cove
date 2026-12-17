'use client';

import { Drawer } from '@heroui/react/drawer';
import { DevSettings } from './dev-tools';
import { useMobile } from './use-mobile';
import { Link } from '@heroui/react/link';
import NextLink from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { startTransition, useOptimistic, useState, type ComponentProps } from 'react';
import { activityAccess } from '../../../../../supabase/functions/_shared/activity';
import { staffPagePermissions } from '../../lib/staff-permissions';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { moduleIcons } from './module-icons';
import styles from './staff-layout.module.css';

const routes = [
  { label: 'Dashboard', href: '/', icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { label: 'Reservations', href: '/reservations', icon: moduleIcons.reservations },
  { label: 'Guests', href: '/guests', icon: 'M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 8h3m-3 8h3m9-7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 17a4.5 4 0 0 1 9 0' },
  { label: 'Spaces', href: '/accommodations', icon: moduleIcons.spaces },
  { label: 'Team', href: '/team', icon: moduleIcons.team },
  { label: 'Settings', href: '/settings', icon: moduleIcons.settings },
  { label: 'Activity log', href: '/activity', icon: 'M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4 0v4l3 2' },
] satisfies { label: string; href: keyof typeof staffPagePermissions; icon: string }[];

export function StaffNavigation({ isAdmin, empty }: { isAdmin: boolean; empty: boolean }) {
  const mobile = useMobile();
  const pathname = usePathname();
  const router = useRouter();
  const [destinationPath, highlight] = useOptimistic(pathname);
  const [moreOpen, setMoreOpen] = useState(false);
  const permissions = useStaffPermissions();
  const canViewRegister = permissions.includes('reservations.view');
  const canViewCalendar = permissions.includes('calendar.view');
  const canViewLog = activityAccess(permissions).length > 0;
  const availableRoutes = routes.filter(({ href }) => {
    if (href === '/settings' && !isAdmin) return false;
    if (href === '/activity' && !canViewLog) return false;
    if (href === '/reservations') return canViewRegister || canViewCalendar;
    return permissions.includes(staffPagePermissions[href]);
  });

  const primary = ['/', '/reservations', '/guests', '/accommodations'];
  const more = availableRoutes.filter(route => !primary.includes(route.href));
  const firstUtility = availableRoutes.find(({ href }) => href === '/settings' || href === '/activity');
  const tabs = availableRoutes.filter(route => primary.includes(route.href));
  const showMore = more.length > 0 || process.env.NODE_ENV === 'development';
  const active = (href: string, path = pathname) => path === href || path.startsWith(href + '/');
  const index = moreOpen || more.some(route => active(route.href, destinationPath))
    ? tabs.length
    : tabs.findIndex(route => active(route.href, destinationPath));

  function routeLink({ href, icon, label }: typeof routes[number], secondary = false) {
    const destination = href === '/reservations' && !canViewRegister ? '/reservations?view=calendar' : href;
    return (
      <Link aria-label={label} key={href} href={destination}
        aria-current={active(href) ? 'page' : undefined}
        className={secondary ? styles.moreLink : !mobile && href === firstUtility?.href ? `${styles.link} ${styles.utilityStart}` : styles.link}
        render={(props) => !mobile && process.env.NODE_ENV === 'development'
          ? <a {...props as ComponentProps<'a'>} href={destination} title={label} />
          : <NextLink {...props as ComponentProps<'a'>} href={destination} title={label} prefetch={mobile ? null : false}
              onNavigate={mobile ? event => {
                event.preventDefault();
                setMoreOpen(false);
                startTransition(() => {
                  highlight(href);
                  router.push(destination);
                });
              } : undefined} />}>
        <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
          <path d={icon} />
        </svg>
        <span>{label}</span>
      </Link>
    );
  }

  return (
    <nav aria-label="Operations" className={styles.navigation}>
      {mobile && tabs.length + Number(showMore) > 0 && (
        <span aria-hidden="true" className={styles.indicator}
          style={{ width: `${100 / (tabs.length + Number(showMore))}%`, transform: `translateX(${index * 100}%)`, opacity: index < 0 ? 0 : 1 }} />
      )}
      {(mobile ? tabs : availableRoutes).map(route => routeLink(route))}
      {mobile && showMore && (
        <Drawer isOpen={moreOpen} onOpenChange={setMoreOpen}>
          <Drawer.Trigger className={styles.link} data-active={more.some(route => active(route.href)) || undefined}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor">
              {[5, 12, 19].map(x => <circle key={x} cx={x} cy="12" r="2" />)}
            </svg>
            <span>More</span>
          </Drawer.Trigger>
          <Drawer.Backdrop>
            <Drawer.Content placement="bottom">
              <Drawer.Dialog className={styles.moreSheet}>
                <Drawer.Handle />
                <Drawer.CloseTrigger />
                <Drawer.Header><Drawer.Heading>More</Drawer.Heading></Drawer.Header>
                <Drawer.Body>
                  {more.map(route => routeLink(route, true))}
                  {process.env.NODE_ENV === 'development' && <DevSettings empty={empty} />}
                </Drawer.Body>
              </Drawer.Dialog>
            </Drawer.Content>
          </Drawer.Backdrop>
        </Drawer>
      )}
    </nav>
  );
}
