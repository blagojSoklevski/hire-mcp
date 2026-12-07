import type { ApplicationPayload, CompanyConfig, JobRole, SinkResult, SubmissionReceipt } from "../types.js";

export interface SinkContext {
  company: CompanyConfig;
  role: JobRole;
  application: ApplicationPayload;
  receipt: SubmissionReceipt;
}

export interface ApplicationSink {
  name: string;
  enabled(): boolean;
  deliver(ctx: SinkContext): Promise<SinkResult>;
}
