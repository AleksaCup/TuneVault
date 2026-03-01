import { Handler } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { v4 as uuidv4 } from "uuid";

const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Methods": "POST,OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

function isAdmin(event: any): boolean {
  const claims =
    event?.requestContext?.authorizer?.claims ??
    event?.requestContext?.authorizer?.jwt?.claims ??
    {};
  const raw = claims["cognito:groups"];
  const groups = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.replace(/[\[\]]/g, "").split(",").map((g) => g.trim()).filter(Boolean)
      : [];

  return groups.includes("Admin");
}

export const handler: Handler = async (event: any) => {
  try {
    if (!isAdmin(event)) {
      return {
        statusCode: 403,
        headers,
        body: JSON.stringify({ message: "Forbidden: Admin only" }),
      };
    }

    const body = JSON.parse(event.body || "{}");
    const name = String(body.name || "").trim();
    const biography = String(body.biography || "").trim();
    const imageUrl = String(body.imageUrl || "").trim();
    const genres = Array.isArray(body.genres)
      ? body.genres.map((g: unknown) => String(g).trim()).filter(Boolean)
      : [];

    if (!name || !biography || genres.length === 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing required data" }),
      };
    }

    const artistId = uuidv4();
    const createdAt = new Date().toISOString();

    // Main artist row
    await ddb.send(
      new PutCommand({
        TableName: process.env.ARTISTS_TABLE!,
        Item: { artistId, name, biography, genres, imageUrl, createdAt },
      })
    );

    // Genre index rows (for discover)
    for (const genre of genres) {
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
            itemKey: genre, // must be string
          },
        })
      );
    }

    return {
      statusCode: 201,
      headers,
      body: JSON.stringify({
        message: "Artist created successfully",
        artistId,
      }),
    };
  } catch (error) {
    console.error("create artist error:", error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Error creating artist" }),
    };
  }
};
