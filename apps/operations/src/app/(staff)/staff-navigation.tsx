'use client';

import { Link } from '@heroui/react/link';
import NextLink from 'next/link';
import { usePathname } from 'next/navigation';
import type { ComponentProps } from 'react';
import { staffPagePermissions } from '../../lib/staff-permissions';
import { useStaffPermissions } from '../../lib/staff-permissions-context';
import styles from './staff-layout.module.css';

const routes = [
  { label: 'Dashboard', href: '/', icon: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z' },
  { label: 'Reservations', href: '/reservations', icon: 'M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2ZM4 9h16M8 2v4m8-4v4m-7 8 2 2 4-4' },
  { label: 'Spaces', href: '/accommodations', icon: 'M2 20v-8a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v8M2 17h20M4 10V6a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v4M12 4v6' },
  { label: 'Team', href: '/team', icon: 'M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75M13 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0Z' },
] satisfies { label: string; href: keyof typeof staffPagePermissions; icon: string }[];

export function StaffNavigation() {
  const pathname = usePathname();
  const permissions = useStaffPermissions();
  const canViewRegister = permissions.includes('reservations.view');
  const canViewCalendar = permissions.includes('calendar.view');
  const availableRoutes = routes.filter(({ href }) => href === '/reservations'
    ? canViewRegister || canViewCalendar : permissions.includes(staffPagePermissions[href]));

  return (
    <nav aria-label="Operations" className={styles.navigation}>
      {availableRoutes.map(({ label, href, icon }) => {
        const destination = href === '/reservations' && !canViewRegister ? '/reservations?view=calendar' : href;
        return (
          <Link aria-label={label} key={href} href={destination}
            aria-current={pathname === href || pathname.startsWith(href + '/') ? 'page' : undefined} className={styles.link}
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
