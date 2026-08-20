// ============================================================
//  phase3-transpiler/adapters/in-memory.adapters.ts
//  In-memory adapters for IPayrollEventPublisher and
//  ICheckNumberService — replaces PAYFILE WRITE + WS-CHECK-NUMBER
// ============================================================

import { PayrollResultDTO } from '../../phase2-ddd/zod-schemas';
import { IPayrollEventPublisher, ICheckNumberService } from '../ports';

export interface PublishedEvent {
  eventId: string;
  occurredAt: string;
  programId: string;
  payload: PayrollResultDTO;
}

// ─── In-memory event store (replaces PAYFILE VSAM output) ─

export class InMemoryPayrollEventPublisher implements IPayrollEventPublisher {
  public readonly events: PublishedEvent[] = [];

  async publish(event: PublishedEvent): Promise<void> {
    this.events.push({ ...event });
  }
}

// ─── Sequential check number (replaces WS-CHECK-NUMBER) ───

export class InMemoryCheckNumberService implements ICheckNumberService {
  private counter: number;

  constructor(initialCounter = 1000000000) {
    this.counter = initialCounter;
  }

  async nextCheckNumber(): Promise<string> {
    return String(++this.counter).padStart(10, '0');
  }
}
