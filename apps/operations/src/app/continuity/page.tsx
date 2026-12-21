import { notFound } from 'next/navigation';
import { requireStaffSession } from '../../lib/require-staff-session';
import { control } from './action';
import { Health, Daily } from './panels';
export const dynamic='force-dynamic';

export default async function Page({searchParams}:{searchParams:Promise<{manifest?:string}>}){
  const session=await requireStaffSession();
  const daily=(await searchParams).manifest==='1';
  if (daily ? !session.permissions.includes('reservations.view') || !session.permissions.includes('guests.view')
    : session.role!=='resort_admin') notFound();
  const data=await control({action:daily?'manifest':'health'}).catch(()=>null);
  if (!data) return <main className="p-8">Unable to verify current data. Use the latest secure paper copy and contact the duty manager.</main>;
  return daily?<Daily sheet={data}/>:<Health initial={data}/>;
}
