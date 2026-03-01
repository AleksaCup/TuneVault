import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

type WorkflowFailureInput = {
  contentId?: string;
  trackId?: string;
  s3Key?: string;
  attempts?: number;
  jobResult?: {
    TranscriptionJob?: {
      FailureReason?: string;
    };
  };
  taskError?: {
    Error?: string;
    Cause?: string;
  };
};

function parseMaxAttempts(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 3;
}

export const handler = async (event: WorkflowFailureInput) => {
  const contentId = event.contentId?.trim();
  const transcriptionsTable = process.env.TRANSCRIPTIONS_TABLE;
  if (!contentId || !transcriptionsTable) {
    throw new Error("Missing contentId or TRANSCRIPTIONS_TABLE");
  }

  const maxAttempts = parseMaxAttempts(process.env.MAX_TRANSCRIPTION_ATTEMPTS);
  const attempts = Number(event.attempts ?? 0);
  const shouldRetry = attempts < maxAttempts;
  const taskErrorReason =
    event.taskError?.Cause || event.taskError?.Error || "";
  const failureReason =
    event.jobResult?.TranscriptionJob?.FailureReason ||
    taskErrorReason ||
    "Transcription job failed";

  await ddb
    .update({
      TableName: transcriptionsTable,
      Key: { contentId },
      UpdateExpression:
        "SET #status = :status, updatedAt = :updatedAt, lastError = :lastError REMOVE jobName",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":status": shouldRetry ? "PENDING" : "FAILED",
        ":updatedAt": new Date().toISOString(),
        ":lastError": failureReason,
      },
    })
    .promise();

  return {
    contentId,
    trackId: String(event.trackId ?? contentId),
    s3Key: String(event.s3Key ?? ""),
    attempts,
    maxAttempts,
    shouldRetry,
  };
};
