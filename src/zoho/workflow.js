import { WorkflowEntrypoint } from "cloudflare:workers";
import { runJob } from "./jobs.js";

export class ZohoChatJob extends WorkflowEntrypoint {
  run(event, step) { return runJob(event, step, this.env); }
}
