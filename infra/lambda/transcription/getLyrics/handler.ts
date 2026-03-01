import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDB, SQS } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();
const sqs = new SQS();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

async function loadTranscriptionByTrackOrContentId(
  transcriptionsTable: string,
  tracksTable: string,
  id: string
) {
  const byContentId = await ddb
    .get({
      TableName: transcriptionsTable,
      Key: { contentId: id },
    })
    .promise();

  if (byContentId.Item) {
    return byContentId.Item;
  }

  const trackRes = await ddb
    .get({
      TableName: tracksTable,
      Key: { trackId: id },
      ProjectionExpression: "contentId",
    })
    .promise();

  const contentId = typeof trackRes.Item?.contentId === "string" ? trackRes.Item.contentId : null;
  if (!contentId) {
    return null;
  }

  const byTrack = await ddb
    .get({
      TableName: transcriptionsTable,
      Key: { contentId },
    })
    .promise();

  return byTrack.Item ?? null;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing content id" }) };
    }

    const transcriptionsTable = process.env.TRANSCRIPTIONS_TABLE;
    const tracksTable = process.env.TRACKS_TABLE;
    const contentTable = process.env.CONTENT_TABLE;
    const transcriptionRequestsQueueUrl = process.env.TRANSCRIPTION_REQUESTS_QUEUE_URL;

    if (!transcriptionsTable || !tracksTable) {
      throw new Error("TRANSCRIPTIONS_TABLE or TRACKS_TABLE is not configured");
    }

    const item = await loadTranscriptionByTrackOrContentId(transcriptionsTable, tracksTable, id);

    if (!item) {
      // Backfill for content created before transcription pipeline existed.
      // This keeps transcription async and non-blocking for playback.
      try {
        const trackRes = await ddb
          .get({
            TableName: tracksTable,
            Key: { trackId: id },
            ProjectionExpression: "contentId",
          })
          .promise();
        const contentId =
          typeof trackRes.Item?.contentId === "string" ? trackRes.Item.contentId : id;

        let s3Key = "";
        if (contentTable) {
          const contentRes = await ddb
            .get({
              TableName: contentTable,
              Key: { contentId },
              ProjectionExpression: "s3Key",
            })
            .promise();
          s3Key = typeof contentRes.Item?.s3Key === "string" ? contentRes.Item.s3Key : "";
        }

        const now = new Date().toISOString();
        await ddb
          .put({
            TableName: transcriptionsTable,
            Item: {
              contentId,
              trackId: id,
              s3Key,
              status: "PENDING",
              attempts: 0,
              createdAt: now,
              updatedAt: now,
            },
            ConditionExpression: "attribute_not_exists(contentId)",
          })
          .promise()
          .catch(() => undefined);

        if (transcriptionRequestsQueueUrl && s3Key) {
          await sqs
            .sendMessage({
              QueueUrl: transcriptionRequestsQueueUrl,
              MessageBody: JSON.stringify({
                contentId,
                trackId: id,
                s3Key,
              }),
            })
            .promise();
        }
      } catch (kickoffError) {
        console.error("Failed to start background transcription from lyrics endpoint", kickoffError);
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          status: "PENDING",
          transcriptText: "",
          attempts: 0,
          updatedAt: null,
          lastError: null,
        }),
      };
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        status: String(item.status ?? "PENDING"),
        transcriptText: typeof item.transcriptText === "string" ? item.transcriptText : "",
        attempts: Number(item.attempts ?? 0),
        updatedAt: typeof item.updatedAt === "string" ? item.updatedAt : null,
        lastError: typeof item.lastError === "string" ? item.lastError : null,
      }),
    };
  } catch (error) {
    console.error("Failed to load lyrics", error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to load lyrics" }),
    };
  }
};
