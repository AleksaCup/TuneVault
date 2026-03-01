import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

const normalizeStringList = (value: unknown): string[] => {
  if (Array.isArray(value)) return value.map(String);
  if (value instanceof Set) return Array.from(value).map(String);
  if (typeof value === "string") return [value];
  return [];
};

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const artistId = event.queryStringParameters?.artistId;
    if (!artistId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "artistId is required" }) };
    }

    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.DISCOVERY_CONTENT_TABLE!,
        KeyConditionExpression: "discoveryKey = :key",
        ExpressionAttributeValues: { ":key": `ARTIST#${artistId}` },
        ScanIndexForward: false,
        Limit: 100,
      })
    );

    const tracks = (res.Items ?? [])
      .filter((item: any) => String(item.contentType ?? "") === "TRACK")
      .map((t: any) => ({
        trackId: String(t.contentId ?? ""),
        contentId: String(t.contentId ?? ""),
        title: String(t.title ?? "Untitled"),
        artistIds: normalizeStringList(t.artistIds),
        imageUrl: t.imageUrl ? String(t.imageUrl) : undefined,
      }));

    return { statusCode: 200, headers, body: JSON.stringify({ tracks }) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to load tracks" }) };
  }
};
