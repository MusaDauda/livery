import type { IncomingMessage, ServerResponse } from 'node:http';
import type { RoundMode, SseEvent, SseEventType } from '@livery/shared';

const MAX_RECENT_EVENTS = 80;

export class SseHub {
  private clients = new Set<ServerResponse>();
  private recent: SseEvent[] = [];
  private seq = 0;
  private heartbeatTimer: NodeJS.Timeout | null = null;

  startHeartbeat(intervalMs = 15_000): void {
    if (this.heartbeatTimer) return;
    this.heartbeatTimer = setInterval(() => {
      this.broadcast('HEARTBEAT', { clients: this.clients.size });
    }, intervalMs);
    this.heartbeatTimer.unref?.();
  }

  stop(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    for (const res of this.clients) {
      try {
        res.end();
      } catch {
        // Ignore already-closed stream
      }
    }
    this.clients.clear();
  }

  addClient(res: ServerResponse, req?: IncomingMessage): void {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      Connection: 'keep-alive',
      'X-Accel-Buffering': 'no',
      'Access-Control-Allow-Origin': '*',
    });
    res.write(`retry: 3000\n\n`);
    this.clients.add(res);

    const welcome: SseEvent = {
      id: `evt_${++this.seq}`,
      type: 'HEARTBEAT',
      timestampIso: new Date().toISOString(),
      payload: { connected: true, recentCount: this.recent.length },
    };
    this.writeEvent(res, welcome);

    for (const evt of this.recent.slice(-12)) {
      this.writeEvent(res, evt);
    }

    const cleanup = () => {
      if (!this.clients.delete(res)) return;
      if (!res.writableEnded) {
        try {
          res.end();
        } catch {
          // Ignore already-closed stream
        }
      }
    };

    res.on('close', cleanup);
    res.on('error', cleanup);
    req?.on('close', cleanup);
    req?.on('aborted', cleanup);
  }

  broadcast<T>(
    type: SseEventType,
    payload: T,
    meta?: { roundId?: string; mode?: RoundMode; stage?: number },
  ): SseEvent<T> {
    const event: SseEvent<T> = {
      id: `evt_${++this.seq}`,
      type,
      roundId: meta?.roundId,
      mode: meta?.mode,
      stage: meta?.stage,
      timestampIso: new Date().toISOString(),
      payload,
    };

    if (type !== 'HEARTBEAT') {
      this.recent.push(event);
      if (this.recent.length > MAX_RECENT_EVENTS) {
        this.recent.splice(0, this.recent.length - MAX_RECENT_EVENTS);
      }
    }

    for (const res of this.clients) {
      this.writeEvent(res, event);
    }
    return event;
  }

  getRecentEvents(): SseEvent[] {
    return [...this.recent];
  }

  getClientCount(): number {
    return this.clients.size;
  }

  private writeEvent(res: ServerResponse, event: SseEvent): void {
    try {
      res.write(`id: ${event.id}\nevent: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }
}

export const sseHub = new SseHub();
