import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, PutCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

function extractUserId(event: any): string | null {
  const claims = event?.requestContext?.authorizer?.jwt?.claims ?? event?.requestContext?.authorizer?.claims ?? {};
  return typeof claims.sub === "string" && claims.sub ? claims.sub : null;
}

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String).filter(Boolean);
  if (typeof value === "string") return [value];
  return [];
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing content id" }) };
    }

    const contentRes = await ddb.send(
      new GetCommand({
        TableName: process.env.CONTENT_TABLE!,
        Key: { contentId: id },
      })
    );

    if (!contentRes.Item?.s3Key) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Content not found" }) };
    }

    const streamUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: process.env.BUCKET_NAME!,
        Key: String(contentRes.Item.s3Key),
      }),
      { expiresIn: 3600 }
    );

    const userId = extractUserId(event);
    if (userId && process.env.LISTENING_HISTORY_TABLE && process.env.TRACKS_TABLE) {
      try {
        const trackRes = await ddb.send(
          new GetCommand({
            TableName: process.env.TRACKS_TABLE,
            Key: { trackId: id },
          })
        );
        const track = trackRes.Item ?? {};
        const listenedAt = new Date().toISOString();

        await ddb.send(
          new PutCommand({
            TableName: process.env.LISTENING_HISTORY_TABLE,
            Item: {
              userId,
              listenedAt,
              contentId: String(id),
              trackId: String(track.trackId ?? id),
              title: String(track.title ?? "Untitled"),
              artistIds: normalizeStringList(track.artistIds),
              genreIds: normalizeStringList(track.genreIds),
            },
          })
        );
      } catch (historyErr) {
        console.error("Failed to write listening history", historyErr);
      }
    }

    return { statusCode: 200, headers, body: JSON.stringify({ streamUrl }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to generate stream URL" }) };
  }
};
