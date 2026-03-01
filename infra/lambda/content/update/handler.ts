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
  if (!Array.isArray(value)) return [];
  return value.map((item) => String(item).trim()).filter(Boolean);
}

function isAdmin(event: any): boolean {
  const claims = event?.requestContext?.authorizer?.claims ?? event?.requestContext?.authorizer?.jwt?.claims ?? {};
  const raw = claims["cognito:groups"];
  const groups = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",").map((g: string) => g.trim())
      : [];
  return groups.includes("Admin");
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    if (!isAdmin(event)) {
      return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
    }

    const trackId = event.pathParameters?.id;
    if (!trackId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing track id" }) };
    }

    const oldRes = await ddb.send(
      new GetCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
      })
    );

    if (!oldRes.Item) {
      return { statusCode: 404, headers, body: JSON.stringify({ message: "Track not found" }) };
    }

    const oldTrack = oldRes.Item as Record<string, unknown>;
    const oldCreatedAt = String(oldTrack.createdAt ?? new Date().toISOString());

    const body = JSON.parse(event.body || "{}");
    const updates: string[] = [];
    const removes: string[] = [];
    const names: Record<string, string> = {};
    const values: Record<string, unknown> = {};

    if (typeof body.title === "string" && body.title.trim()) {
      names["#title"] = "title";
      values[":title"] = body.title.trim();
      updates.push("#title = :title");
    }

    if (Array.isArray(body.artistIds)) {
      names["#artistIds"] = "artistIds";
      values[":artistIds"] = normalizeStringList(body.artistIds);
      updates.push("#artistIds = :artistIds");
    }

    if (Array.isArray(body.genreIds)) {
      names["#genreIds"] = "genreIds";
      values[":genreIds"] = normalizeStringList(body.genreIds);
      updates.push("#genreIds = :genreIds");
    }

    if (typeof body.albumId === "string") {
      const albumId = body.albumId.trim();
      names["#albumId"] = "albumId";
      if (albumId) {
        values[":albumId"] = albumId;
        updates.push("#albumId = :albumId");
      } else {
        removes.push("#albumId");
      }
    }

    if (typeof body.imageUrl === "string") {
      const imageUrl = body.imageUrl.trim();
      names["#imageUrl"] = "imageUrl";
      if (imageUrl) {
        values[":imageUrl"] = imageUrl;
        updates.push("#imageUrl = :imageUrl");
      } else {
        removes.push("#imageUrl");
      }
    }

    if (!updates.length && !removes.length) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Nothing to update" }) };
    }

    names["#updatedAt"] = "updatedAt";
    values[":updatedAt"] = new Date().toISOString();
    updates.push("#updatedAt = :updatedAt");

    const updateParts: string[] = [];
    if (updates.length > 0) updateParts.push(`SET ${updates.join(", ")}`);
    if (removes.length > 0) updateParts.push(`REMOVE ${removes.join(", ")}`);

    await ddb.send(
      new UpdateCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
        UpdateExpression: updateParts.join(" "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: Object.keys(values).length ? values : undefined,
      })
    );

    const newRes = await ddb.send(
      new GetCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
      })
    );
    const newTrack = (newRes.Item ?? oldTrack) as Record<string, unknown>;

    await deleteDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
      contentType: "TRACK",
      contentId: String(oldTrack.trackId ?? trackId),
      title: String(oldTrack.title ?? "Untitled"),
      artistIds: normalizeStringList(oldTrack.artistIds),
      genreIds: normalizeStringList(oldTrack.genreIds),
      imageUrl: oldTrack.imageUrl ? String(oldTrack.imageUrl) : undefined,
      createdAt: oldCreatedAt,
    });

    await upsertDiscoveryContent(ddb, process.env.DISCOVERY_CONTENT_TABLE, {
      contentType: "TRACK",
      contentId: String(newTrack.trackId ?? trackId),
      title: String(newTrack.title ?? "Untitled"),
      artistIds: normalizeStringList(newTrack.artistIds),
      genreIds: normalizeStringList(newTrack.genreIds),
      imageUrl: newTrack.imageUrl ? String(newTrack.imageUrl) : undefined,
      createdAt: String(newTrack.createdAt ?? oldCreatedAt),
    });

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Update failed" }) };
  }
};
