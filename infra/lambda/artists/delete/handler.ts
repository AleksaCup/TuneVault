import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
  ScanCommand,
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
  return raw
    .replace(/[\[\]]/g, "")
    .split(",")
    .map((g) => g.trim())
    .filter(Boolean);
}

function isAdmin(event: any): boolean {
  const claims =
    event?.requestContext?.authorizer?.claims ??
    event?.requestContext?.authorizer?.jwt?.claims ??
    {};
  const groups = parseGroups(claims["cognito:groups"]);
  return groups.includes("Admin");
}

async function cleanupGenreIfUnused(genreId: string): Promise<void> {
  const rows = await ddb.send(
    new QueryCommand({
      TableName: process.env.GENRES_TABLE!,
      KeyConditionExpression: "genreId = :genreId",
      ExpressionAttributeValues: { ":genreId": genreId },
    })
  );

  const hasAnyArtist = (rows.Items ?? []).some((row: Record<string, unknown>) =>
    String(row.itemKey ?? "").startsWith("ARTIST#")
  );

  if (!hasAnyArtist) {
    await ddb.send(
      new DeleteCommand({
        TableName: process.env.GENRES_TABLE!,
        Key: {
          genreId: "ALL_GENRES",
          itemKey: genreId,
        },
      })
    );
  }
}

async function deleteSubscriptionsById(subscriptionId: string): Promise<number> {
  const table = process.env.SUBSCRIPTIONS_TABLE;
  if (!table) return 0;

  const res = await ddb.send(
    new QueryCommand({
      TableName: table,
      IndexName: process.env.SUBSCRIPTIONS_CONTENT_INDEX || "ContentIndex",
      KeyConditionExpression: "subscriptionId = :sid",
      ExpressionAttributeValues: { ":sid": subscriptionId },
      ProjectionExpression: "userId, subscriptionId",
    })
  );

  const items = (res.Items ?? []) as Array<{ userId?: string; subscriptionId?: string }>;
  for (const item of items) {
    if (!item.userId || !item.subscriptionId) continue;
    await ddb.send(
      new DeleteCommand({
        TableName: table,
        Key: { userId: item.userId, subscriptionId: item.subscriptionId },
      })
    );
  }

  return items.length;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const artistId = event.pathParameters?.artistId;
    if (!artistId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing artist id" }) };
    }

    const artistRes = await ddb.send(
      new GetCommand({
        TableName: process.env.ARTISTS_TABLE!,
        Key: { artistId },
      })
    );

    if (!artistRes.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Artist not found" }) };
    }

    const artist = artistRes.Item as Record<string, unknown>;
    const genres = normalizeStringList(artist.genres);

    const albumsRes = await ddb.send(
      new ScanCommand({
        TableName: process.env.ALBUMS_TABLE!,
        FilterExpression: "contains(artistIds, :artistId)",
        ExpressionAttributeValues: { ":artistId": artistId },
      })
    );
    const albums = (albumsRes.Items ?? []) as Array<Record<string, unknown>>;

    const tracksRes = await ddb.send(
      new ScanCommand({
        TableName: process.env.TRACKS_TABLE!,
        FilterExpression: "contains(artistIds, :artistId)",
        ExpressionAttributeValues: { ":artistId": artistId },
      })
    );
    const tracks = (tracksRes.Items ?? []) as Array<Record<string, unknown>>;

    await ddb.send(
      new DeleteCommand({
        TableName: process.env.ARTISTS_TABLE!,
        Key: { artistId },
      })
    );

    for (const genre of genres) {
      await ddb.send(
        new DeleteCommand({
          TableName: process.env.GENRES_TABLE!,
          Key: {
            genreId: genre,
            itemKey: `ARTIST#${artistId}`,
          },
        })
      );

      await cleanupGenreIfUnused(genre);
    }

    let deletedAlbums = 0;
    let deletedTracks = 0;
    let deletedSubscriptions = 0;

    for (const album of albums) {
      const albumId = String(album.albumId ?? "").trim();
      if (!albumId) continue;

      try {
        await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
          contentType: "ALBUM",
          contentId: albumId,
          title: String(album.title ?? "Untitled"),
          artistIds: normalizeStringList(album.artistIds),
          genreIds: normalizeStringList(album.genreIds),
          imageUrl: album.imageUrl ? String(album.imageUrl) : undefined,
          createdAt: String(album.createdAt ?? new Date().toISOString()),
        });
      } catch (discoveryErr) {
        console.warn("Album discovery cleanup failed during artist delete", { albumId, discoveryErr });
      }

      await ddb.send(
        new DeleteCommand({
          TableName: process.env.ALBUMS_TABLE!,
          Key: { albumId },
        })
      );

      deletedSubscriptions += await deleteSubscriptionsById(`ALBUM#${albumId}`);
      deletedAlbums += 1;
    }

    for (const track of tracks) {
      const trackId = String(track.trackId ?? "").trim();
      if (!trackId) continue;

      try {
        await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
          contentType: "TRACK",
          contentId: trackId,
          title: String(track.title ?? "Untitled"),
          artistIds: normalizeStringList(track.artistIds),
          genreIds: normalizeStringList(track.genreIds),
          imageUrl: track.imageUrl ? String(track.imageUrl) : undefined,
          createdAt: String(track.createdAt ?? new Date().toISOString()),
        });
      } catch (discoveryErr) {
        console.warn("Track discovery cleanup failed during artist delete", { trackId, discoveryErr });
      }

      const contentId = String(track.contentId ?? "").trim();

      await ddb.send(
        new DeleteCommand({
          TableName: process.env.TRACKS_TABLE!,
          Key: { trackId },
        })
      );

      if (contentId) {
        await ddb.send(
          new DeleteCommand({
            TableName: process.env.CONTENT_TABLE!,
            Key: { contentId },
          })
        );
      }

      deletedSubscriptions += await deleteSubscriptionsById(`TRACK#${trackId}`);
      deletedTracks += 1;
    }

    deletedSubscriptions += await deleteSubscriptionsById(`ARTIST#${artistId}`);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        success: true,
        deletedAlbums,
        deletedTracks,
        deletedSubscriptions,
      }),
    };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Delete failed" }) };
  }
};
