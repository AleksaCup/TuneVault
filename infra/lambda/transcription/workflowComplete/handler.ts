import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

type WorkflowCompleteInput = {
  contentId?: string;
  jobResult?: {
    TranscriptionJob?: {
      Transcript?: {
        TranscriptFileUri?: string;
      };
    };
  };
};

async function fetchTranscriptText(transcriptFileUri: string): Promise<string> {
  const response = await fetch(transcriptFileUri);
  if (!response.ok) {
    throw new Error(`Transcript fetch failed (${response.status})`);
  }
  const body = (await response.json()) as any;
  const transcript = body?.results?.transcripts?.[0]?.transcript;
  return typeof transcript === "string" ? transcript.trim() : "";
}

export const handler = async (event: WorkflowCompleteInput) => {
  const contentId = event.contentId?.trim();
  const transcriptionsTable = process.env.TRANSCRIPTIONS_TABLE;
  if (!contentId || !transcriptionsTable) {
    throw new Error("Missing contentId or TRANSCRIPTIONS_TABLE");
  }

  const transcriptFileUri =
    event.jobResult?.TranscriptionJob?.Transcript?.TranscriptFileUri ?? "";
  let transcriptText = "";
  let fetchError = "";

  if (transcriptFileUri) {
    try {
      transcriptText = await fetchTranscriptText(transcriptFileUri);
    } catch (error: any) {
      fetchError = String(error?.message ?? "Failed to fetch transcript");
    }
  } else {
    fetchError = "Transcribe result does not contain transcript file URI";
  }

  await ddb
    .update({
      TableName: transcriptionsTable,
      Key: { contentId },
      UpdateExpression:
        "SET #status = :status, updatedAt = :updatedAt, transcriptSourceUri = :transcriptSourceUri, transcriptText = :transcriptText, lastError = :lastError REMOVE jobName",
      ExpressionAttributeNames: {
        "#status": "status",
      },
      ExpressionAttributeValues: {
        ":status": "COMPLETED",
        ":updatedAt": new Date().toISOString(),
        ":transcriptSourceUri": transcriptFileUri || null,
        ":transcriptText": transcriptText,
        ":lastError": fetchError || null,
      },
    })
    .promise();

  return {
    contentId,
    status: "COMPLETED",
  };
};
