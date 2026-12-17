'use client';

import { Link } from '@heroui/react/link';
import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';
import { activityAccess } from '../../../../../supabase/functions/_shared/activity';
import { staffPagePermissions } from '../../lib/staff-permissions';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import { moduleIcons } from './module-icons';
import styles from './staff-layout.module.css';

const routes = [
  { label: 'Dashboard', href: '/', icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { label: 'Reservations', href: '/reservations', icon: moduleIcons.reservations },
  { label: 'Guests', href: '/guests', icon: 'M6 3h13a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM3 8h3m-3 8h3m9-7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM8 17a4.5 4 0 0 1 9 0' },  { label: 'Spaces', href: '/accommodations', icon: moduleIcons.spaces },
  { label: 'Team', href: '/team', icon: moduleIcons.team },
  { label: 'Settings', href: '/settings', icon: moduleIcons.settings },
  { label: 'Activity log', href: '/activity', icon: 'M3 12a9 9 0 1 0 2.6-6.4L3 8m0-5v5h5m4 0v4l3 2' },
] satisfies { label: string; href: keyof typeof staffPagePermissions; icon: string }[];

export function StaffNavigation({ isAdmin }: { isAdmin: boolean }) {
  const pathname = usePathname();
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

  const firstUtility = availableRoutes.find(({ href }) => href === '/settings' || href === '/activity');

  return (
    <nav aria-label="Operations" className={styles.navigation}>
      {availableRoutes.map(({ label, href, icon }) => {
        const destination = href === '/reservations' && !canViewRegister ? '/reservations?view=calendar' : href;
        return (
          <Link aria-label={label} key={href} href={destination}
            aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined}
            className={href === firstUtility?.href ? `${styles.link} ${styles.utilityStart}` : styles.link}
            // Use native links in development to bypass the Next 16.5 router's use() warning.
            render={(props) => process.env.NODE_ENV === 'development'
              ? <a {...props as ComponentProps<'a'>} href={destination} title={label} />
              : <NextLink {...props as ComponentProps<'a'>} href={destination} title={label} prefetch={false} />}>
            <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round">
              <path d={icon} />
            </svg>
            <span>{label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
