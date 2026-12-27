'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useState } from 'react';
import { Button } from '@heroui/react/button';
import { Tabs } from '@heroui/react/tabs';
import { DetailDialog } from '../../components/dialogs/dialog';
import { SearchField } from '@heroui/react/search-field';
import resort from '../../../../website/src/assets/hero-resort-render.webp';
import wordmark from '../(staff)/fedenia-cove-wordmark.svg';
import mark from '../icon.svg';
import { StaffIcon } from '../(staff)/staff-icon';
import { moduleIcons } from '../(staff)/module-icons';
import s from './preview.module.css';

const menu = [
  ['Dashboard', '/dashboard-preview', 'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z'],
  ['Reservations', '/reservations', moduleIcons.reservations],
  ['Guests', '/guests', moduleIcons.team],
  ['Spaces', '/accommodations', moduleIcons.spaces],
  ['Activities', '/activities', 'M2 13h5l4-10 4 18 3-8h4'],
  ['Reports', '/reports', 'M4 20V10m8 10V4m8 16v-7'],
  ['Team', '/team', 'M12 3 3 7v5c0 5 9 10 9 10s9-5 9-10V7zM9 12l2 2 4-4'],
  ['Settings', '/settings', moduleIcons.settings],
];
function Icon({ path }: { path: string }) {
  return <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none"
    stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>;
}

const schedule = [
  { title: 'Arrivals', rows: [
    ['1:00 PM', 'Ari Gomez', 'Pearl Garden Room', 'Checked in'],
    ['2:00 PM', 'Sam Reyes', 'Bougainvillea Suite', 'Checked in'],
    ['2:30 PM', 'Alex Cruz', 'Sunset Cove Villa', 'Expected'],
    ['3:30 PM', 'Selina Chua', 'Pearl Garden Room +1', 'Expected'],
    ['4:30 PM', 'Nica Quiroz', 'Habagat Pool Villa', 'Expected'],
    ['4:40 PM', 'Pia Sandoval', 'Coral Family Loft', 'Deposit due'],
  ] },
  { title: 'Departures', rows: [
    ['9:00 AM', 'Toni Villanueva', 'Pearl Garden Room', 'Checked out'],
    ['10:30 AM', 'Jessa Lim', 'Coral Family Loft', 'Checked out'],
    ['12:00 PM', 'Kai dela Cruz', 'Sunset Cove Villa', 'Overdue'],
  ] },
  { title: 'Day visits', rows: [
    ['8:00 AM', 'Mara Bautista', 'Cottage 101', 'Checked in'],
    ['9:30 AM', 'Milo Flores', 'Cottage 102', 'Checked in'],
  ] },
];
const issues = [
  ['clock', 'Overdue checkout', '1', 'Kai dela Cruz was due to leave Sunset Cove Villa at noon.'],
  ['deposits', 'Deposits due', '3', 'Pia Sandoval · ₱3,400\nLea Mendoza · ₱1,250\nBen Feliciano · ₱3,750'],
  ['maintenance', 'Room maintenance', '1', 'Suite 302 is closed for air conditioning service until tomorrow.'],
] as const;
const nights = [8, 9, 7, 8, 11, 7, 6];
const capacity = [10, 11, 11, 11, 11, 11, 11];
const days = ['Today', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function DashboardPreview({ empty }: { empty: boolean }) {
  const [detail, show] = useState<string[]>();
  const [query, setQuery] = useState('');
  const matches = empty ? [] : schedule.flatMap(group => group.rows).filter(row =>
    row.slice(1, 3).join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  const metrics = [
    ['arrival', 'Arrivals', 6, '2 checked in'],
    ['departure', 'Departures', 3, '2 checked out'],
    ['rooms', 'Available tonight', empty ? 11 : 2, empty ? 'All rooms available' : 'Of 10 open rooms'],
    ['deposits', 'Deposits due', '₱8,400', '3 reservations'],
  ] as const;
  return <div className={s.shell}>
    <aside className={s.side}>
      <div className={s.brand}><Image src={mark} alt="" width={52} height={52} unoptimized /></div>
      <nav aria-label="Operations">{menu.map(([label, href, path], i) =>
        <a key={label} href={!i && empty ? '?state=empty' : href} aria-current={!i ? 'page' : undefined}>
          <Icon path={path} />{label}</a>)}</nav>
      <div className={s.preview}><small>Preview</small>
        <div>{['With data', 'Empty'].map((label, i) => <Link key={label}
          href={i ? '?state=empty' : '?state=filled'} aria-current={!!i === empty ? 'true' : undefined}>{label}</Link>)}</div>
        <a href="/"><StaffIcon name="back" />Original</a>
      </div>
    </aside>
    <div className={s.workspace}>
      <header className={s.mast}>
        <div className={s.identity}>
          <Image src={wordmark} width={166} height={16} alt="Fedenia Cove" unoptimized />
          <span>Booking system</span>
        </div>
        <div className={s.art}><Image src={resort} alt="" fill sizes="360px" loading="eager" /></div>
        <div className={s.tools}>
          <Button variant="outline" aria-label="Find reservation" className={s.find}
            onPress={() => { setQuery(''); show(['Find reservation']); }}>
            <Icon path="M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6" /><span>Find reservation</span>
          </Button>
          <Button isIconOnly variant="outline" aria-label="Notifications" className={s.bell}
            onPress={() => show(['Notifications', empty ? 'No notifications.' : issues.map(item => item[1] + ' · ' + item[2]).join('\n')])}>
            <Icon path="M5 10a7 7 0 0 1 14 0c0 5 2 5 2 7H3c0-2 2-2 2-7M10 20q2 3 4 0" />
            {!empty && <i />}
          </Button>
          <Button isIconOnly aria-label="Staff profile" className={s.profile}
            onPress={() => show(['Staff profile', 'Dani Reyes · Front desk'])}>DR</Button>
        </div>
      </header>
    <main className={s.main}>
      <header><div><h1>Dashboard</h1><p>Sunday, December 27, 2026</p></div>
        <Button className={s.primary} onPress={() => show(['New reservation', 'This preview uses fictional guests. To create a reservation, open the current dashboard and select New reservation.'])}>
          <Icon path={moduleIcons.reservations} />New reservation</Button>
      </header>
      <section className={s.metrics} aria-label="Today’s totals">{metrics.map(([icon,label,value,hint]) =>
        <div key={label}><span><StaffIcon name={icon} />{label}</span>
          <strong>{empty && icon !== 'rooms' ? icon === 'deposits' ? '₱0' : 0 : value}</strong>
          <small>{empty && icon !== 'rooms' ? icon === 'deposits' ? 'Nothing outstanding' : 'None scheduled' : hint}</small>
        </div>)}</section>
      <div className={s.grid}>
        <section className={s.schedule}>
          <h2>Today’s schedule</h2>
          <Tabs variant="secondary" className={s.tabs}>
            <Tabs.ListContainer><Tabs.List aria-label="Today's schedule" className={s.list}>
              {schedule.map(({ title, rows }) => <Tabs.Tab key={title} id={title} className={s.tab}>
                {title} <span>{empty ? 0 : rows.length}</span></Tabs.Tab>)}
            </Tabs.List></Tabs.ListContainer>
            {schedule.map(({ title, rows }) => <Tabs.Panel key={title} id={title} className={s.panel}>
              {empty ? <div className={s.blank}><Icon path={moduleIcons.reservations} />
                <h3>No {title.toLowerCase()} today</h3><p>Scheduled {title.toLowerCase()} will appear here.</p></div>
                : rows.map(([time, name, space, status]) =>
                <Button key={name} variant="ghost" className={s.row} onPress={() => show([name, [title, time, space, status].join(' · ')])}>
                  <span className={s.time}>{time}</span><span className={s.avatar}>{name.split(' ').map(n => n[0]).join('')}</span>
                  <span className={s.guest}>{name}<small>{space}</small></span>
                  <span className={s.status} data-status={status}>{status}</span><StaffIcon name="next" />
                </Button>)}
            </Tabs.Panel>)}
          </Tabs>
        </section>
        <div className={s.right}>
          <section><h2>Needs attention</h2>
            {empty ? <div className={s.clear}><StaffIcon name="service" />You’re all caught up.</div> :
              issues.map(([icon,label,count,text]) => <Button key={label} variant="ghost" className={s.issue} onPress={() => show([label,text])}>
                <StaffIcon name={icon} />{label}<span>{count}</span><StaffIcon name="next" /></Button>)}
          </section>
          <section><h2>Occupancy forecast</h2>
            <p className={s.forecast}><strong>{empty ? 0 : 74}%</strong>Next 7 nights</p>
            <div className={s.chart}>{days.map((day, i) => {
              const percent = empty ? 0 : Math.round(100 * nights[i] / capacity[i]);
              return <div key={day} title={empty ? '0 of 11 rooms' : nights[i] + ' of ' + capacity[i] + ' rooms'}>
                {percent}%<div><span style={{ height: percent + '%' }} /></div>{day}</div>;
            })}</div>
            <small>{empty ? 'All 77 room nights available' : '56 of 76 room nights booked or held'}</small>
          </section>
        </div>
      </div>
    </main>
    </div>
    {detail && <DetailDialog title={detail[0]} subtitle="Preview" icon="reservations" close={() => show(undefined)}>
      {detail[1] ? <p style={{ whiteSpace: 'pre-line' }}>{detail[1]}</p> : <>
        <SearchField fullWidth value={query} onChange={setQuery} aria-label="Guest or room">
          <SearchField.Group><SearchField.SearchIcon /><SearchField.Input autoFocus placeholder="Guest or room" />
            <SearchField.ClearButton /></SearchField.Group>
        </SearchField>
        {matches.length ? matches.map(([time, name, room, status]) =>
          <Button key={name} variant="outline" onPress={() => show([name, [time, room, status].join(' · ')])}>
            {name} · {room}
          </Button>) : <p>{empty ? 'No reservations yet.' : 'No matching reservations.'}</p>}
      </>}
    </DetailDialog>}
  </div>;
}
