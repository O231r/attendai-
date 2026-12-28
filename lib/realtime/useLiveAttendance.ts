'use client';

/**
 * Live attendance (FR-6.1).
 *
 * Live Mode subscribes to Postgres changes on `attendance_logs`,
 * `breaks`, `employees`, `leave_requests`, `shift_assignments`,
 * `branches` and `shifts` — every table the manager dashboard and
 * attendance screens render from — and reports that something
 * company-scoped moved. It deliberately does NOT apply the change itself — the
 * row that arrives over the socket is a partial patch, and
 * recomputing the tiles from a patched row is how you end up with a
 * dashboard that says 4 present when the database says 3. Instead
 * it asks the caller to refresh, so the numbers always come from
 * one authoritative read.
 *
 * Demo Mode has no socket, so `simulateLiveUpdates` drives the
 * same "something changed" signal from the local store. That is
 * what makes the live path reviewable without a database.
 */
import { useEffect, useRef, useState } from 'react';
import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';

export type LiveStatus = 'connecting' | 'live' | 'offline' | 'disabled';

export interface LiveOptions {
  mode: 'demo' | 'live';
  /** undefined in demo mode: there is no Supabase client to use. */
  client: SupabaseClient | null;
  /** Called whenever a watched table changes. */
  onChange: () => void;
}

export interface LiveResult {
  status: LiveStatus;
  /** Ticks once per observed change; handy for a "updated" hint. */
  changes: number;
}

/** How often Demo Mode fakes a change, so the feature is visible. */
const DEMO_TICK_MS = 12_000;

export function useLiveAttendance({
  mode,
  client,
  onChange,
}: LiveOptions): LiveResult {
  const [status, setStatus] = useState<LiveStatus>(
    mode === 'demo' ? 'disabled' : 'connecting'
  );
  const [changes, setChanges] = useState(0);

  // Keep the latest callback without re-subscribing on every render:
  // the parent passes a new arrow function each time.
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    if (mode === 'demo') {
      const id = window.setInterval(() => {
        setChanges((n) => n + 1);
        onChangeRef.current();
      }, DEMO_TICK_MS);
      return () => window.clearInterval(id);
    }

    if (!client) {
      setStatus('offline');
      return;
    }

    let channel: RealtimeChannel | null = null;
    let cancelled = false;

    const subscribe = () => {
      // A fixed channel name collides when two live surfaces
      // mount in the same session (dashboard + attendance), so
      // each hook instance gets its own.
      const channelName = `attendance-live-${Math.random()
        .toString(36)
        .slice(2, 10)}`;
      const ch = client.channel(channelName);
      for (const table of [
        'attendance_logs',
        'breaks',
        'employees',
        'leave_requests',
        'shift_assignments',
        'branches',
        'shifts',
      ]) {
        ch.on(
          'postgres_changes',
          // Company scoping happens server-side; the filter can
          // only narrow on columns that are equal for a whole
          // company, and RLS on the replica still applies.
          { event: '*', schema: 'public', table },
          () => {
            if (cancelled) return;
            setChanges((n) => n + 1);
            onChangeRef.current();
          }
        );
      }

      // subscribe() resolves with the channel itself; the only
      // signal about the connection is the status callback.
      ch.subscribe((status) => {
        if (cancelled) return;
        // SUBSCRIBED means the socket is live; CHANNEL_ERROR and
        // TIMED_OUT mean it is not, and the UI should say so
        // rather than pretending the numbers are fresh.
        setStatus(
          status === 'SUBSCRIBED'
            ? 'live'
            : status === 'CHANNEL_ERROR' || status === 'TIMED_OUT'
              ? 'offline'
              : 'connecting'
        );
      });
      channel = ch;
    };

    subscribe();

    return () => {
      cancelled = true;
      if (channel) void client.removeChannel(channel);
    };
  }, [mode, client]);

  return { status, changes };
}

/** A short, honest description of the connection state. */
export function liveStatusLabel(status: LiveStatus): string {
  switch (status) {
    case 'live':
      return 'live';
    case 'connecting':
      return 'connecting';
    case 'offline':
      return 'offline';
    default:
      return 'disabled';
  }
}