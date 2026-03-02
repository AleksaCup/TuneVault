import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand, UpdateCommand } from "@aws-sdk/lib-dynamodb";
import { deleteDiscoveryContent, upsertDiscoveryContent } from "../../shared/discoveryIndex";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,PUT",
};

function normalizeStringList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  if (value instanceof Set) return Array.from(value).map((item) => String(item).trim()).filter(Boolean);
  if (typeof value === "string") return [value.trim()].filter(Boolean);
  return [];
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

    const albumId = event.pathParameters?.id;
    if (!albumId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing album id" }) };
    }

    const current = await ddb.send(
      new GetCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
      })
    );

    if (!current.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Album not found" }) };
    }

    const oldAlbum = current.Item as Record<string, unknown>;
    const oldCreatedAt = String(oldAlbum.createdAt ?? new Date().toISOString());

    const body = JSON.parse(event.body ?? "{}");

    const setParts: string[] = [];
    const removeParts: string[] = [];
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};

    if (typeof body.title === "string" && body.title.trim()) {
      names["#title"] = "title";
      values[":title"] = body.title.trim();
      setParts.push("#title = :title");
    }

    if (Array.isArray(body.artistIds)) {
      const artistIds = normalizeStringList(body.artistIds);
      if (artistIds.length === 0) {
        return { statusCode: 400, headers, body: JSON.stringify({ message: "artistIds cannot be empty" }) };
      }
      names["#artistIds"] = "artistIds";
      values[":artistIds"] = artistIds;
      setParts.push("#artistIds = :artistIds");
    }

    if (Array.isArray(body.genreIds)) {
      names["#genreIds"] = "genreIds";
      values[":genreIds"] = normalizeStringList(body.genreIds);
      setParts.push("#genreIds = :genreIds");
    }

    if (typeof body.releaseDate === "string") {
      const releaseDate = body.releaseDate.trim();
      names["#releaseDate"] = "releaseDate";
      if (releaseDate) {
        values[":releaseDate"] = releaseDate;
        setParts.push("#releaseDate = :releaseDate");
      } else {
        removeParts.push("#releaseDate");
      }
    }

    if (typeof body.imageUrl === "string") {
      const imageUrl = body.imageUrl.trim();
      names["#imageUrl"] = "imageUrl";
      if (imageUrl) {
        values[":imageUrl"] = imageUrl;
        setParts.push("#imageUrl = :imageUrl");
      } else {
        removeParts.push("#imageUrl");
      }
    }

    if (setParts.length === 0 && removeParts.length === 0) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Nothing to update" }) };
    }

    names["#updatedAt"] = "updatedAt";
    values[":updatedAt"] = new Date().toISOString();
    setParts.push("#updatedAt = :updatedAt");

    const updateSegments: string[] = [];
    if (setParts.length > 0) updateSegments.push(`SET ${setParts.join(", ")}`);
    if (removeParts.length > 0) updateSegments.push(`REMOVE ${removeParts.join(", ")}`);

    await ddb.send(
      new UpdateCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
        UpdateExpression: updateSegments.join(" "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: values,
      })
    );

    const refreshed = await ddb.send(
      new GetCommand({
        TableName: process.env.ALBUMS_TABLE!,
        Key: { albumId },
      })
    );
    const newAlbum = (refreshed.Item ?? oldAlbum) as Record<string, unknown>;

    try {
      await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
        contentType: "ALBUM",
        contentId: String(oldAlbum.albumId ?? albumId),
        title: String(oldAlbum.title ?? "Untitled"),
        artistIds: normalizeStringList(oldAlbum.artistIds),
        genreIds: normalizeStringList(oldAlbum.genreIds),
        imageUrl: oldAlbum.imageUrl ? String(oldAlbum.imageUrl) : undefined,
        createdAt: oldCreatedAt,
      });

      await upsertDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
        contentType: "ALBUM",
        contentId: String(newAlbum.albumId ?? albumId),
        title: String(newAlbum.title ?? "Untitled"),
        artistIds: normalizeStringList(newAlbum.artistIds),
        genreIds: normalizeStringList(newAlbum.genreIds),
        imageUrl: newAlbum.imageUrl ? String(newAlbum.imageUrl) : undefined,
        createdAt: String(newAlbum.createdAt ?? oldCreatedAt),
      });
    } catch (discoveryErr) {
      console.warn("Album updated but discovery index sync failed", discoveryErr);
    }

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error("Update album failed", err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Update album failed" }) };
  }
};
