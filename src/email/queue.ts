// Simple in-memory FIFO queue with typed jobs.
// Swap the backing store for Redis + BullMQ when you need persistence/retries.

export interface EmailJob {
  id: string;
  messageId: string;       // Gmail message ID
  from: string;            // sender address
  senderDomain: string;    // extracted from `from`
  subject: string;
  receivedAt: Date;
}

type JobHandler = (job: EmailJob) => Promise<void>;

class EmailQueue {
  private queue: EmailJob[] = [];
  private handler: JobHandler | null = null;
  private processing = false;

  enqueue(job: EmailJob): void {
    this.queue.push(job);
    if (!this.processing) this.drain();
  }

  consume(handler: JobHandler): void {
    this.handler = handler;
  }

  size(): number {
    return this.queue.length;
  }

  private async drain(): Promise<void> {
    if (!this.handler) return;
    this.processing = true;

    while (this.queue.length > 0) {
      const job = this.queue.shift()!;
      try {
        await this.handler(job);
      } catch (err) {
        // Dead-letter: log and continue so one bad job doesn't block the queue
        console.error(`[queue] job ${job.id} failed:`, err);
      }
    }

    this.processing = false;
  }
}

// Singleton shared across the app
export const emailQueue = new EmailQueue();
