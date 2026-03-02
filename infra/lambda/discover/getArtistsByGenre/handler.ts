import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { BatchGetCommand, DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const genre = event.queryStringParameters?.genre;
    if (!genre) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "genre is required" }) };
    }

    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.GENRES_TABLE!,
        KeyConditionExpression: "genreId = :g",
        ExpressionAttributeValues: { ":g": genre },
      })
    );

    const indexedArtists = (res.Items ?? [])
      .filter((i: any) => String(i.itemKey).startsWith("ARTIST#"))
      .map((i: any) => ({
        artistId: String(i.artistId ?? "").trim(),
        name: String(i.artistName ?? "Unknown"),
      }))
      .filter((a: any) => a.artistId.length > 0);

    const uniqueArtistIds = Array.from(new Set(indexedArtists.map((a) => a.artistId)));
    let artistMetaById: Record<string, { imageUrl?: string; name?: string }> = {};

    if (uniqueArtistIds.length > 0 && process.env.ARTISTS_TABLE) {
      const batchRes = await ddb.send(
        new BatchGetCommand({
          RequestItems: {
            [process.env.ARTISTS_TABLE]: {
              Keys: uniqueArtistIds.map((artistId) => ({ artistId })),
              ProjectionExpression: "artistId, imageUrl, #name",
              ExpressionAttributeNames: { "#name": "name" },
            },
          },
        })
      );

      const rows = (batchRes.Responses?.[process.env.ARTISTS_TABLE] ?? []) as Array<Record<string, unknown>>;
      const mapped: Record<string, { imageUrl?: string; name?: string }> = {};
      for (const row of rows) {
        const artistId = String(row.artistId ?? "").trim();
        if (!artistId) continue;
        mapped[artistId] = {
          imageUrl: row.imageUrl ? String(row.imageUrl) : undefined,
          name: row.name ? String(row.name) : undefined,
        };
      }
      artistMetaById = mapped;
    }

    const artists = indexedArtists.map((artist) => ({
      artistId: artist.artistId,
      name: artistMetaById[artist.artistId]?.name || artist.name,
      imageUrl: artistMetaById[artist.artistId]?.imageUrl,
    }));

    return { statusCode: 200, headers, body: JSON.stringify({ artists }) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to load artists" }) };
  }
};
