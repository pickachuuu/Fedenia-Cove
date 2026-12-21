import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';

export function continuity(admin: SupabaseClient, property: string, actor: string | null) {
  return async (input: object) => {
    const {data,error} = await admin.rpc('demo_continuity', {
      p_property_id: property, p_actor_id: actor, p_input: input,
    });
    if (error || !data) throw new Error('Service status unavailable');
    return data;
  };
}

export function notice(status: {paused:boolean;start:string|null;end:string|null;state:string}) {
  const at = status.paused ? status.end : status.start;
  const minutes = at ? Math.ceil((Date.parse(at)-Date.now())/60000) : 0;
  if (status.paused) return 'Scheduled maintenance. Booking resumes in about ' + Math.max(1,minutes) + ' min.';
  if (minutes>0 && minutes<=60) return 'Scheduled maintenance starts in ' + minutes + ' min.';
  return status.state === 'Operational' ? undefined : 'Service update • ' + status.state;
}
