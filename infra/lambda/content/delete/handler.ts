import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { deleteDiscoveryContent } from "../../shared/discoveryIndex";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,DELETE",
};

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function isAdmin(event: any): boolean {
  const claims = event?.requestContext?.authorizer?.claims ?? event?.requestContext?.authorizer?.jwt?.claims ?? {};
  const raw = claims["cognito:groups"];
  const groups = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",").map((g: string) => g.trim())
      : [];
  return groups.includes("Admin");
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const trackId = event.pathParameters?.id;
    if (!trackId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing track id" }) };
    }

    const trackRes = await ddb.send(
      new GetCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
      })
    );

    if (!trackRes.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Track not found" }) };
    }

    const track = trackRes.Item as Record<string, unknown>;
    const contentId = String(track.contentId ?? "");
    if (!contentId) {
      return { statusCode: 500, headers, body: JSON.stringify({ message: "Track has no contentId" }) };
    }

    const contentRes = await ddb.send(
      new GetCommand({
        TableName: process.env.CONTENT_TABLE!,
        Key: { contentId },
      })
    );

    const s3Key = contentRes.Item?.s3Key ? String(contentRes.Item.s3Key) : "";

    await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
      contentType: "TRACK",
      contentId: String(track.trackId ?? trackId),
      title: String(track.title ?? "Untitled"),
      artistIds: normalizeStringList(track.artistIds),
      genreIds: normalizeStringList(track.genreIds),
      imageUrl: track.imageUrl ? String(track.imageUrl) : undefined,
      createdAt: String(track.createdAt ?? new Date().toISOString()),
    });

    await ddb.send(
      new DeleteCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
      })
    );

    await ddb.send(
      new DeleteCommand({
        TableName: process.env.CONTENT_TABLE!,
        Key: { contentId },
      })
    );

    if (s3Key) {
      await s3.send(
        new DeleteObjectCommand({
          Bucket: process.env.BUCKET_NAME!,
          Key: s3Key,
        })
      );
    }

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Delete failed" }) };
  }
};
