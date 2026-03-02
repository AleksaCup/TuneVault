import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand, ScanCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(String);
  if (value instanceof Set) return Array.from(value).map(String);
  if (typeof value === "string") return [value];
  return [];
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const albumId = event.pathParameters?.albumId;
    if (!albumId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing albumId parameter" }) };
    }

    let itemsFromDb: Record<string, unknown>[] = [];
    const tableName = process.env.TRACKS_TABLE!;
    const indexName = process.env.ALBUM_CREATED_AT_INDEX || "AlbumCreatedAtIndex";

    try {
      const queryRes = await ddb.send(
        new QueryCommand({
          TableName: tableName,
          IndexName: indexName,
          KeyConditionExpression: "albumId = :albumId",
          ExpressionAttributeValues: { ":albumId": albumId },
          ScanIndexForward: false,
        })
      );
      itemsFromDb = (queryRes.Items ?? []) as Record<string, unknown>[];
    } catch (queryErr: any) {
      const message = String(queryErr?.message ?? "");
      const canFallback =
        queryErr?.name === "ValidationException" ||
        message.includes("does not have the specified index") ||
        message.includes("Cannot do operations on a non-existent index");

      if (!canFallback) {
        throw queryErr;
      }

      console.warn("AlbumCreatedAtIndex unavailable, falling back to Scan filter by albumId", {
        indexName,
        message,
      });

      const scanRes = await ddb.send(
        new ScanCommand({
          TableName: tableName,
          FilterExpression: "albumId = :albumId",
          ExpressionAttributeValues: { ":albumId": albumId },
        })
      );

      itemsFromDb = ((scanRes.Items ?? []) as Record<string, unknown>[])
        .sort((a, b) => String(b.createdAt ?? "").localeCompare(String(a.createdAt ?? "")));
    }

    const items = itemsFromDb.map((t: Record<string, unknown>) => ({
      trackId: String(t.trackId ?? ""),
      contentId: String(t.contentId ?? ""),
      title: String(t.title ?? "Untitled"),
      artistIds: normalizeStringList(t.artistIds),
      genreIds: normalizeStringList(t.genreIds),
      albumId: t.albumId ? String(t.albumId) : undefined,
      imageUrl: t.imageUrl ? String(t.imageUrl) : undefined,
      createdAt: t.createdAt ? String(t.createdAt) : undefined,
    }));

    return { statusCode: 200, headers, body: JSON.stringify(items) };
  } catch (err: any) {
    console.error("getTracksByAlbum failed", {
      name: err?.name,
      message: err?.message,
    });
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to fetch tracks for album" }) };
  }
};
