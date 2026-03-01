import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {
  DeleteCommand,
  DynamoDBDocumentClient,
  GetCommand,
  QueryCommand,
} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,DELETE",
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

    const artistRes = await ddb.send(
      new GetCommand({
        TableName: process.env.ARTISTS_TABLE!,
        Key: { artistId },
      })
    );

    if (!artistRes.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Artist not found" }) };
    }

    const genres = normalizeStringList(artistRes.Item.genres);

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

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Delete failed" }) };
  }
};
