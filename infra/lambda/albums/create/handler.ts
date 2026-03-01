import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import { v4 as uuidv4 } from "uuid";
import { upsertDiscoveryContent } from "../../shared/discoveryIndex";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
};

function normalizeStringList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function parseGroups(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.map(String).map((g) => g.trim()).filter(Boolean);
  if (typeof raw !== "string") return [];
  return raw.replace(/[\[\]]/g, "").split(",").map((g) => g.trim()).filter(Boolean);
}

function isAdmin(event: any): boolean {
  const claims = event?.requestContext?.authorizer?.claims ?? event?.requestContext?.authorizer?.jwt?.claims ?? {};
  const groups = parseGroups(claims["cognito:groups"]);
  return groups.includes("Admin");
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const body = JSON.parse(event.body ?? "{}");
    const title = String(body.title ?? "").trim();
    const artistIds = normalizeStringList(body.artistIds);
    const genreIds = normalizeStringList(body.genreIds);
    const releaseDate = String(body.releaseDate ?? "").trim();
    const imageUrl = String(body.imageUrl ?? "").trim();

    if (!title || artistIds.length === 0) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "title and artistIds are required" }) };
    }

    const albumId = uuidv4();
    const now = new Date().toISOString();

    const item: Record<string, unknown> = {
      albumId,
      title,
      artistIds,
      genreIds,
      createdAt: now,
    };

    if (releaseDate) item.releaseDate = releaseDate;
    if (imageUrl) item.imageUrl = imageUrl;

    await ddb.send(
      new PutCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Item: item,
      })
    );

    await upsertDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
      contentType: "ALBUM",
      contentId: albumId,
      title,
      artistIds,
      genreIds,
      imageUrl: imageUrl || undefined,
      createdAt: now,
    });

    return { statusCode: 201, headers, body: JSON.stringify({ success: true, albumId }) };
  } catch (err) {
    console.error("Create album failed", err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Create album failed" }) };
  }
};
