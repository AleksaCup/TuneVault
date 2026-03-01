import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

type WorkflowInput = {
  contentId?: string;
  trackId?: string;
  s3Key?: string;
};

type WorkflowOutput = {
  contentId: string;
  trackId: string;
  s3Key: string;
  attempts: number;
  maxAttempts: number;
  shouldProceed: boolean;
  languageCode?: string;
  jobName?: string;
  mediaFileUri?: string;
  reason?: string;
};

function parseAttempts(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? Math.floor(parsed) : 3;
}

function buildJobName(contentId: string, attempts: number): string {
  const normalized = contentId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40) || "content";
  return `tunevault__${normalized}__a${attempts}__${Date.now()}`;
}

async function resolveS3Key(
  contentTable: string | undefined,
  contentId: string,
  fallbackS3Key: string
): Promise<string> {
  if (fallbackS3Key) {
    return fallbackS3Key;
  }
  if (!contentTable) {
    return "";
  }
  const contentRes = await ddb
    .get({
      TableName: contentTable,
      Key: { contentId },
      ProjectionExpression: "s3Key",
    })
    .promise();
  return typeof contentRes.Item?.s3Key === "string" ? contentRes.Item.s3Key : "";
}

export const handler = async (event: WorkflowInput): Promise<WorkflowOutput> => {
  const contentId = event?.contentId?.trim();
  if (!contentId) {
    throw new Error("Missing contentId in workflow input");
  }

  const transcriptionsTable = process.env.TRANSCRIPTIONS_TABLE;
  const contentTable = process.env.CONTENT_TABLE;
  const bucketName = process.env.BUCKET_NAME;
  const languageCode = process.env.TRANSCRIPTION_LANGUAGE_CODE || "en-US";
  const maxAttempts = parseAttempts(process.env.MAX_TRANSCRIPTION_ATTEMPTS);

  if (!transcriptionsTable || !bucketName) {
    throw new Error("TRANSCRIPTIONS_TABLE or BUCKET_NAME is not configured");
  }

  const now = new Date().toISOString();
  const current = await ddb
    .get({
      TableName: transcriptionsTable,
      Key: { contentId },
    })
    .promise();

  const currentStatus = String(current.Item?.status ?? "").toUpperCase();
  if (currentStatus === "COMPLETED") {
    return {
      contentId,
      trackId: String(current.Item?.trackId ?? event.trackId ?? contentId),
      s3Key: String(current.Item?.s3Key ?? event.s3Key ?? ""),
      attempts: Number(current.Item?.attempts ?? 0),
      maxAttempts,
      shouldProceed: false,
      reason: "Already completed",
    };
  }

  const attempts = Number(current.Item?.attempts ?? 0) + 1;
  const trackId = String(event.trackId ?? current.Item?.trackId ?? contentId);
  const s3Key = await resolveS3Key(contentTable, contentId, String(event.s3Key ?? current.Item?.s3Key ?? ""));

  if (!s3Key) {
    await ddb
      .update({
        TableName: transcriptionsTable,
        Key: { contentId },
        UpdateExpression:
          "SET #status = :status, updatedAt = :updatedAt, attempts = :attempts, lastError = :lastError REMOVE jobName",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":status": "FAILED",
          ":updatedAt": now,
          ":attempts": attempts,
          ":lastError": "Missing s3Key for transcription",
        },
      })
      .promise();

    return {
      contentId,
      trackId,
      s3Key: "",
      attempts,
      maxAttempts,
      shouldProceed: false,
      reason: "Missing s3Key",
    };
  }

  if (attempts > maxAttempts) {
    await ddb
      .update({
        TableName: transcriptionsTable,
        Key: { contentId },
        UpdateExpression:
          "SET #status = :status, updatedAt = :updatedAt, attempts = :attempts, lastError = :lastError REMOVE jobName",
        ExpressionAttributeNames: {
          "#status": "status",
        },
        ExpressionAttributeValues: {
          ":status": "FAILED",
          ":updatedAt": now,
          ":attempts": attempts,
          ":lastError": "Maximum transcription attempts reached",
        },
      })
      .promise();

    return {
      contentId,
      trackId,
      s3Key,
      attempts,
      maxAttempts,
      shouldProceed: false,
      reason: "Max attempts reached",
    };
  }

  const jobName = buildJobName(contentId, attempts);
  await ddb
    .update({
      TableName: transcriptionsTable,
      Key: { contentId },
      UpdateExpression:
        "SET #status = :status, updatedAt = :updatedAt, attempts = :attempts, jobName = :jobName, trackId = :trackId, s3Key = :s3Key, lastError = :lastError",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":status": "IN_PROGRESS",
        ":updatedAt": now,
        ":attempts": attempts,
        ":jobName": jobName,
        ":trackId": trackId,
        ":s3Key": s3Key,
        ":lastError": null,
      },
    })
    .promise();

  return {
    contentId,
    trackId,
    s3Key,
    attempts,
    maxAttempts,
    shouldProceed: true,
    languageCode,
    jobName,
    mediaFileUri: `s3://${bucketName}/${s3Key}`,
  };
};
