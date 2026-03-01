import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  PutCommand,
  QueryCommand,
  UpdateCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,PUT",
};

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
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

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const artistId = event.pathParameters?.artistId;
    if (!artistId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing artist id" }) };
    }

    const body = JSON.parse(event.body ?? "{}");
    const name = String(body.name ?? "").trim();
    const biography = String(body.biography ?? "").trim();
    const genres = normalizeStringList(body.genres);
    const imageUrl = String(body.imageUrl ?? "").trim();

    if (!name || !biography || genres.length === 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing required fields: name, biography, or genres" }),
      };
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

    const oldGenres = normalizeStringList(artistRes.Item.genres);

    await ddb.send(
      new UpdateCommand({
        TableName: process.env.ARTISTS_TABLE!,
        Key: { artistId },
        UpdateExpression: "SET #name = :name, biography = :bio, genres = :genres, imageUrl = :imageUrl, updatedAt = :updatedAt",
        ExpressionAttributeNames: {
          "#name": "name",
        },
        ExpressionAttributeValues: {
          ":name": name,
          ":bio": biography,
          ":genres": genres,
          ":imageUrl": imageUrl || null,
          ":updatedAt": new Date().toISOString(),
        },
      })
    );

    const oldSet = new Set(oldGenres);
    const newSet = new Set(genres);

    for (const oldGenre of oldSet) {
      if (newSet.has(oldGenre)) continue;

      await ddb.send(
        new DeleteCommand({
          TableName: process.env.GENRES_TABLE!,
          Key: {
            genreId: oldGenre,
            itemKey: `ARTIST#${artistId}`,
          },
        })
      );

      await cleanupGenreIfUnused(oldGenre);
    }

    for (const genre of newSet) {
      await ddb.send(
        new PutCommand({
          TableName: process.env.GENRES_TABLE!,
          Item: {
            genreId: genre,
            itemKey: `ARTIST#${artistId}`,
            artistId,
            artistName: name,
          },
        })
      );

      await ddb.send(
        new PutCommand({
          TableName: process.env.GENRES_TABLE!,
          Item: {
            genreId: "ALL_GENRES",
            itemKey: genre,
          },
        })
      );
    }

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Update failed" }) };
  }
};
