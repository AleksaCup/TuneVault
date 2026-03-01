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
    const artistId = event.pathParameters?.artistId;
    if (!artistId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing artistId parameter" }) };
    }

    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.DISCOVERY_CONTENT_TABLE!,
        KeyConditionExpression: "discoveryKey = :key",
        ExpressionAttributeValues: { ":key": `ARTIST#${artistId}` },
        ScanIndexForward: false,
        Limit: 200,
      })
    );

    const items = (res.Items ?? [])
      .filter((item: any) => String(item.contentType ?? "") === "TRACK")
      .map((t: any) => ({
        trackId: String(t.contentId ?? ""),
        contentId: String(t.contentId ?? ""),
        title: String(t.title ?? "Untitled"),
        artistIds: normalizeStringList(t.artistIds),
        genreIds: normalizeStringList(t.genreIds),
        imageUrl: t.imageUrl ? String(t.imageUrl) : undefined,
        createdAt: t.createdAt ? String(t.createdAt) : undefined,
      }));

    return { statusCode: 200, headers, body: JSON.stringify(items) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to fetch tracks for artist" }) };
  }
};
