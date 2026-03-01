import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { randomUUID } from "crypto";
import { SNS, SQS } from "aws-sdk";
import { DynamoDBDocumentClient } from "@aws-sdk/lib-dynamodb";
import { upsertDiscoveryContent } from "../../shared/discoveryIndex";

const ddb = new DynamoDBClient({});
const ddbDoc = DynamoDBDocumentClient.from(ddb);
const sns = new SNS();
const sqs = new SQS();

const corsHeaders = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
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
    const trackId = contentId;
    const now = new Date().toISOString();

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

    const trackItem: Record<string, any> = {
      trackId: { S: trackId },
      contentId: { S: contentId },
      title: { S: String(title) },
      artistIds: { SS: normalizedArtistIds },
      genreIds: { SS: normalizedGenreIds.length ? normalizedGenreIds : ["unknown"] },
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

    await upsertDiscoveryContent(ddbDoc, process.env.DISCOVERY_CONTENT_TABLE, {
      contentType: "TRACK",
      contentId: trackId,
      title: String(title),
      artistIds: normalizedArtistIds,
      genreIds: normalizedGenreIds.length ? normalizedGenreIds : ["unknown"],
      imageUrl: imageUrl ? String(imageUrl) : undefined,
      createdAt: now,
    });

    const transcriptionTable = process.env.TRANSCRIPTIONS_TABLE;
    const transcriptionQueueUrl = process.env.TRANSCRIPTION_REQUESTS_QUEUE_URL;
    if (transcriptionTable && transcriptionQueueUrl) {
      try {
        await ddb.send(
          new PutItemCommand({
            TableName: transcriptionTable,
            Item: {
              contentId: { S: contentId },
              trackId: { S: trackId },
              s3Key: { S: String(s3Key) },
              status: { S: "PENDING" },
              attempts: { N: "0" },
              createdAt: { S: now },
              updatedAt: { S: now },
            },
          })
        );

        await sqs
          .sendMessage({
            QueueUrl: transcriptionQueueUrl,
            MessageBody: JSON.stringify({ contentId, trackId, s3Key: String(s3Key) }),
          })
          .promise();
      } catch (transcriptionError) {
        console.error("Failed to schedule transcription job", transcriptionError);
      }
    }

    const topicArn = process.env.NEW_CONTENT_TOPIC_ARN;
    if (topicArn) {
      try {
        await sns
          .publish({
            TopicArn: topicArn,
            Subject: "New content published",
            Message: JSON.stringify({
              eventType: "NEW_TRACK_PUBLISHED",
              contentId,
              trackId,
              title: String(title),
              artistIds: normalizedArtistIds,
              genreIds: normalizedGenreIds,
              createdAt: now,
            }),
          })
          .promise();
      } catch (publishError) {
        console.error("Failed to publish new content notification event", publishError);
      }
    }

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
