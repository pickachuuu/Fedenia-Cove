export type EventData = {
  action: string;
  id?: string;
  phase?: string;
  state?: string;
  impact?: string;
  step?: string;
  cause?: string;
  prevention?: string;
  start?: string;
  end?: string;
  rows?: number;
  day?: string;
  result?: string;
  actor?: string;
  note?: string;
  verified?: boolean;
};
export type HealthData = {
  status: { state: string; paused: boolean; start?: string; end?: string };
  incidents: {
    id: string;
    detected: string;
    acknowledged?: string;
    resolved?: string;
    seconds: number;
    latest: EventData;
  }[];
  incident?: EventData;
  backup?: EventData;
  events: { event: EventData; at: string; actor_id: string }[];
  review: {
    id: string;
    reference?: string;
    started: string;
    result: string;
    actor_id: string;
    action: string;
  }[];
  mail: {
    id: string;
    reference: string;
    attempt_no: number;
    status: string;
    at: string;
    retry_at?: string;
    superseded: boolean;
  }[];
};
