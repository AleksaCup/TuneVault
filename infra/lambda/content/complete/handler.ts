import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { randomUUID } from "crypto";

const ddb = new DynamoDBClient({});

const corsHeaders = {
  "Access-Control-Allow-Origin": "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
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
      ? raw.replace(/[\[\]]/g, "").split(",").map((g: string) => g.trim()).filter(Boolean)
      : [];
  return groups.includes("Admin");
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return {
        statusCode: 403,
        headers: corsHeaders,
        body: JSON.stringify({ message: "Forbidden: Admin only" }),
      };
    }

    const body = JSON.parse(event.body || "{}");

    const {
      title,
      s3Key,
      artistIds,
      genreIds,
      albumId,
      imageUrl,
      filename,
      fileType,
      fileSize,
      fileLastModified,
      fileCreatedAt,
    } = body;

    const normalizedArtistIds = Array.isArray(artistIds)
      ? artistIds.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];

    const normalizedGenreIds = Array.isArray(genreIds)
      ? genreIds.map((x: unknown) => String(x).trim()).filter(Boolean)
      : [];

    if (
      !title ||
      !s3Key ||
      !filename ||
      !fileType ||
      typeof fileSize !== "number" ||
      !fileLastModified ||
      normalizedArtistIds.length === 0
    ) {
      return {
        statusCode: 400,
        headers: corsHeaders,
        body: JSON.stringify({ message: "Missing or invalid required data" }),
      };
    }

    const contentId = randomUUID();
    // keep trackId == contentId for compatibility with current frontend routes
    const trackId = contentId;
    const now = new Date().toISOString();

    // 1) ContentTable: file metadata + storage info
    const contentItem: Record<string, any> = {
      contentId: { S: contentId },
      filename: { S: String(filename) },
      fileType: { S: String(fileType) },
      fileSize: { N: String(fileSize) },
      fileLastModified: { S: String(fileLastModified) },
      s3Key: { S: String(s3Key) },
      createdAt: { S: now },
    };

    if (fileCreatedAt) contentItem.fileCreatedAt = { S: String(fileCreatedAt) };

    await ddb.send(
      new PutItemCommand({
        TableName: process.env.CONTENT_TABLE!,
        Item: contentItem,
      })
    );

    // 2) TracksTable: music/domain metadata
    const trackItem: Record<string, any> = {
      trackId: { S: trackId },
      contentId: { S: contentId },
      title: { S: String(title) },
      artistIds: { SS: normalizedArtistIds },
      genreIds: {
        SS: normalizedGenreIds.length ? normalizedGenreIds : ["unknown"],
      },
      createdAt: { S: now },
    };

    if (albumId) trackItem.albumId = { S: String(albumId) };
    if (imageUrl) trackItem.imageUrl = { S: String(imageUrl) };

    await ddb.send(
      new PutItemCommand({
        TableName: process.env.TRACKS_TABLE!,
        Item: trackItem,
      })
    );

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({ success: true, contentId, trackId }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: "Complete failed" }),
    };
  }
};
