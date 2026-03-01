import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";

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
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing album id" }),
      };
    }

    const res = await ddb.send(
      new GetCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
      })
    );

    if (!res.Item) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ message: "Album not found" }),
      };
    }

    const item = {
      albumId: String(res.Item.albumId),
      title: String(res.Item.title ?? "Untitled album"),
      artistIds: normalizeStringList(res.Item.artistIds),
      genreIds: normalizeStringList(res.Item.genreIds),
      releaseDate: res.Item.releaseDate ? String(res.Item.releaseDate) : undefined,
      imageUrl: res.Item.imageUrl ? String(res.Item.imageUrl) : undefined,
      createdAt: res.Item.createdAt ? String(res.Item.createdAt) : undefined,
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ item }),
    };
  } catch (err) {
    console.error("Get album failed", err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to fetch album" }),
    };
  }
};
