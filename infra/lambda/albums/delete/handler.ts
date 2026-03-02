import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";
import { deleteDiscoveryContent } from "../../shared/discoveryIndex";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,DELETE",
};

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (value instanceof Set) return Array.from(value).map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") return [value.trim()].filter(Boolean);
  return [];
}

function parseGroups(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).map((g) => g.trim()).filter(Boolean);
  if (typeof raw !== "string") return [];
  return raw.replace(/[\[\]]/g, "").split(",").map((g) => g.trim()).filter(Boolean);
}

function isAdmin(event: any): boolean {
  const claims =
    event?.requestContext?.authorizer?.claims ??
    event?.requestContext?.authorizer?.jwt?.claims ??
    {};
  const groups = parseGroups(claims["cognito:groups"]);
  return groups.includes("Admin");
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const albumId = event.pathParameters?.id;
    if (!albumId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing album id" }) };
    }

    const existing = await ddb.send(
      new GetCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
      })
    );

    if (!existing.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Album not found" }) };
    }

    const album = existing.Item as Record<string, unknown>;

    try {
      await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
        contentType: "ALBUM",
        contentId: String(album.albumId ?? albumId),
        title: String(album.title ?? "Untitled"),
        artistIds: normalizeStringList(album.artistIds),
        genreIds: normalizeStringList(album.genreIds),
        imageUrl: album.imageUrl ? String(album.imageUrl) : undefined,
        createdAt: String(album.createdAt ?? new Date().toISOString()),
      });
    } catch (discoveryErr) {
      console.warn("Discovery index cleanup failed for album delete", discoveryErr);
    }

    await ddb.send(
      new DeleteCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
      })
    );

    const tableName = process.env.TRACKS_TABLE!;
    const indexName = process.env.ALBUM_CREATED_AT_INDEX || "AlbumCreatedAtIndex";

    let items: Array<{ trackId?: string }> = [];
    let detachWarning: string | undefined;

    try {
      try {
        const trackRows = await ddb.send(
          new QueryCommand({
            TableName: tableName,
            IndexName: indexName,
            KeyConditionExpression: "albumId = :albumId",
            ExpressionAttributeValues: { ":albumId": albumId },
            ProjectionExpression: "trackId",
          })
        );
        items = (trackRows.Items ?? []) as Array<{ trackId?: string }>;
      } catch (queryErr: any) {
        const message = String(queryErr?.message ?? "");
        const canFallback =
          queryErr?.name === "ValidationException" ||
          message.includes("does not have the specified index") ||
          message.includes("Cannot do operations on a non-existent index");

        if (!canFallback) {
          throw queryErr;
        }

        console.warn("AlbumCreatedAtIndex unavailable during album delete, falling back to Scan", {
          indexName,
          message,
        });

        const scanRes = await ddb.send(
          new ScanCommand({
            TableName: tableName,
            FilterExpression: "albumId = :albumId",
            ExpressionAttributeValues: { ":albumId": albumId },
            ProjectionExpression: "trackId",
          })
        );

        items = (scanRes.Items ?? []) as Array<{ trackId?: string }>;
      }

      const updatedAt = new Date().toISOString();
      for (const item of items) {
        const trackId = item.trackId;
        if (!trackId) continue;

        await ddb.send(
          new UpdateCommand({
            TableName: process.env.TRACKS_TABLE!,
            Key: { trackId },
            UpdateExpression: "SET #updatedAt = :updatedAt REMOVE #albumId",
            ExpressionAttributeNames: {
              "#updatedAt": "updatedAt",
              "#albumId": "albumId",
            },
            ExpressionAttributeValues: {
              ":updatedAt": updatedAt,
            },
          })
        );
      }
    } catch (detachErr: any) {
      detachWarning = String(detachErr?.message ?? "Failed to detach album from tracks");
      console.warn("Album deleted, but detaching tracks failed", detachErr);
    }

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        detachedTracks: items.length,
        warning: detachWarning,
      }),
    };
  } catch (err) {
    console.error("Delete album failed", err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Delete album failed" }) };
  }
};
