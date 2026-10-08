/** Trusted server read binding. Implement with a committed primary/causal read session. */
export interface CommittedReadDatabase {
  prepare(sql: string): {
    bind(...values: (string | number)[]): {
      all(): Promise<{ success: boolean; results: unknown[] }>;
    };
  };
}

export interface CommittedTngoEnquiry {
  persisted: true;
  id: string;
  organizationId: 'org_tngo';
  publicReference: string;
  channelId: string;
  recipientLabel: string;
  senderName: string;
  replyEmail: string;
  /** Preserves the native optional value, including ''. */
  country: string;
  subject: string;
  message: string;
  consentConfirmed: true;
  createdAt: string;
  status: 'new' | 'reviewed' | 'forwarded';
  version: number;
  routing: { destination: 'tngo'; routeId: string; recordedAt: string };
}

export interface CommittedEnquirySource {
  /** Null means no row; invalid/missing consent or routing evidence throws CrmExportError. */
  get(id: string): Promise<CommittedTngoEnquiry | null>;
  /** Historical proof plus a complete eligible moderation chain; for explicit reconciliation only. */
  getHistorical(id: string, version: number): Promise<CommittedTngoEnquiry>;
}

/** Node server-only; configuration must never be supplied by a public request. */
export function createCommittedEnquirySource(options: {
  db: CommittedReadDatabase;
  allowedRouteIds: readonly string[];
}): Readonly<CommittedEnquirySource>;
