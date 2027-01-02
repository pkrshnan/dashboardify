import type { PushStore, Target } from "./push-store";
import { type SendOptions, send } from "./web-push";

export interface PushMessage {
  title: string;
  body: string;
  tag: string;
  url: string;
}

export interface Delivery {
  ttl: number;
  urgency?: SendOptions["urgency"];
}

export interface PushResult {
  sent: number;
  failed: number;
}

const ANNOUNCE_TTL_S = 86_400;

export class Notifier {
  constructor(
    readonly store: PushStore,
    private readonly fetchPush?: (request: Request) => Promise<Response>,
    private readonly log: (line: string) => void = console.warn,
  ) {}

  announce(title: string, body: string): Promise<PushResult> {
    return this.push(
      this.store.targets(),
      { title: title.slice(0, 120), body: body.slice(0, 240), tag: "", url: "/#/" },
      { ttl: ANNOUNCE_TTL_S, urgency: "high" },
    );
  }

  async push(targets: Target[], message: PushMessage, delivery: Delivery): Promise<PushResult> {
    const keys = this.store.keys();
    const payload = JSON.stringify(message);
    const results = await Promise.all(
      targets.map(async (target) => {
        const result = await send(target, payload, {
          keys,
          subject: target.subject,
          ttl: delivery.ttl,
          urgency: delivery.urgency,
          fetch: this.fetchPush,
        });
        if (result.status === "gone") {
          this.store.remove(target.id);
        } else if (result.status === "failed") {
          // why: the endpoint is a secret, so only the subscription's name is logged
          this.log(`push to ${target.displayName} failed: ${result.code} ${result.detail}`);
        }
        return result.status;
      }),
    );
    return {
      sent: results.filter((status) => status === "sent").length,
      failed: results.filter((status) => status !== "sent").length,
    };
  }
}
