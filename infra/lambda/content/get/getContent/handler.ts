import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";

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
    const id = event.pathParameters?.id;
    if (!id) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing track id" }),
      };
    }

    // 1) Read domain metadata from TracksTable by trackId
    const trackRes = await ddb.send(
      new GetCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId: id },
      })
    );

    if (!trackRes.Item) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ message: "Track not found" }),
      };
    }

    const track = trackRes.Item as Record<string, any>;
    const contentId = String(track.contentId ?? "");

    // 2) Read file/storage metadata from ContentTable by contentId
    let content: Record<string, any> = {};
    if (contentId) {
      const contentRes = await ddb.send(
        new GetCommand({
          TableName: process.env.CONTENT_TABLE!,
          Key: { contentId },
        })
      );
      content = (contentRes.Item as Record<string, any>) ?? {};
    }

    // 3) Return merged object for frontend details page
    const item = {
      trackId: String(track.trackId ?? id),
      contentId,
      title: String(track.title ?? "Untitled"),
      artistIds: normalizeStringList(track.artistIds),
      genreIds: normalizeStringList(track.genreIds),
      albumId: track.albumId ? String(track.albumId) : undefined,
      imageUrl: track.imageUrl ? String(track.imageUrl) : undefined,
      createdAt: track.createdAt ? String(track.createdAt) : undefined,

      filename: content.filename ? String(content.filename) : undefined,
      fileType: content.fileType ? String(content.fileType) : undefined,
      fileSize: typeof content.fileSize === "number" ? content.fileSize : undefined,
      fileLastModified: content.fileLastModified ? String(content.fileLastModified) : undefined,
      s3Key: content.s3Key ? String(content.s3Key) : undefined,
    };

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ item }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to fetch content" }),
    };
  }
};
