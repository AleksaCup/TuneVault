import { SQSHandler } from "aws-lambda";
import { StepFunctions } from "aws-sdk";
import { randomUUID } from "crypto";

const sfn = new StepFunctions();

type QueueMessage = {
  contentId?: string;
  trackId?: string;
  s3Key?: string;
};

function parseMessage(rawBody: string): QueueMessage | null {
  try {
    const parsed = JSON.parse(rawBody);
    // SQS body can be SNS wrapped when needed.
    const message = typeof parsed?.Message === "string" ? JSON.parse(parsed.Message) : parsed;
    return {
      contentId: typeof message?.contentId === "string" ? message.contentId : undefined,
      trackId: typeof message?.trackId === "string" ? message.trackId : undefined,
      s3Key: typeof message?.s3Key === "string" ? message.s3Key : undefined,
    };
  } catch {
    return null;
  }
}

function buildExecutionName(contentId: string): string {
  const normalized = contentId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 50) || "content";
  return `tx-${normalized}-${Date.now()}-${randomUUID().slice(0, 8)}`;
}

export const handler: SQSHandler = async (event) => {
  const stateMachineArn = process.env.TRANSCRIPTION_STATE_MACHINE_ARN;
  if (!stateMachineArn) {
    throw new Error("TRANSCRIPTION_STATE_MACHINE_ARN is not configured");
  }

  for (const record of event.Records) {
    const msg = parseMessage(record.body);
    if (!msg?.contentId) {
      continue;
    }

    await sfn
      .startExecution({
        stateMachineArn,
        name: buildExecutionName(msg.contentId),
        input: JSON.stringify({
          contentId: msg.contentId,
          trackId: msg.trackId ?? msg.contentId,
          s3Key: msg.s3Key ?? "",
        }),
      })
      .promise();
  }
};
