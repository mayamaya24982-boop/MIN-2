/** Real-time events. The WebSocket hub delivers them to the matching audience. */
export type Audience = { server?: boolean; accounts?: string[]; characters?: string[]; broadcast?: boolean };
export type AppEvent = { event: string; data: unknown; to: Audience };

export class Bus {
  private listeners = new Set<(e: AppEvent) => void>();
  on(listener: (e: AppEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }
  emit(event: string, data: unknown, to: Audience): void {
    for (const listener of this.listeners) listener({ event, data, to });
  }
}
