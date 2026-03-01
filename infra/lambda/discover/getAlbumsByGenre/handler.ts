import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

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
    const genre = event.queryStringParameters?.genre;
    if (!genre) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "genre is required" }) };
    }

    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.DISCOVERY_CONTENT_TABLE!,
        KeyConditionExpression: "discoveryKey = :k",
        ExpressionAttributeValues: { ":k": `GENRE#${genre}` },
        ScanIndexForward: false,
        Limit: 200,
      })
    );

    const seen = new Set<string>();
    const albums = (res.Items ?? [])
      .filter((x: any) => String(x.contentType ?? "") === "ALBUM")
      .map((x: any) => ({
        albumId: String(x.contentId ?? ""),
        title: String(x.title ?? "Untitled album"),
        artistIds: normalizeStringList(x.artistIds),
        imageUrl: x.imageUrl ? String(x.imageUrl) : undefined,
        createdAt: x.createdAt ? String(x.createdAt) : undefined,
      }))
      .filter((a) => !!a.albumId && (seen.has(a.albumId) ? false : (seen.add(a.albumId), true)));

    return { statusCode: 200, headers, body: JSON.stringify({ albums }) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to load albums" }) };
  }
};
