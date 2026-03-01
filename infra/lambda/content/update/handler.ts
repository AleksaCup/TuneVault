import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, UpdateCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,PUT",
};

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
      values[":artistIds"] = body.artistIds.map((x: unknown) => String(x).trim()).filter(Boolean);
      updates.push("#artistIds = :artistIds");
    }

    if (Array.isArray(body.genreIds)) {
      names["#genreIds"] = "genreIds";
      values[":genreIds"] = body.genreIds.map((x: unknown) => String(x).trim()).filter(Boolean);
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

    if (updates.length > 0) {
      names["#updatedAt"] = "updatedAt";
      values[":updatedAt"] = new Date().toISOString();
      updates.push("#updatedAt = :updatedAt");
    }

    const updateParts: string[] = [];
    if (updates.length > 0) {
      updateParts.push(`SET ${updates.join(", ")}`);
    }
    if (removes.length > 0) {
      updateParts.push(`REMOVE ${removes.join(", ")}`);
    }

    await ddb.send(
      new UpdateCommand({
        TableName: process.env.TRACKS_TABLE!,
        Key: { trackId },
        UpdateExpression: updateParts.join(" "),
        ExpressionAttributeNames: names,
        ExpressionAttributeValues: Object.keys(values).length ? values : undefined,
      })
    );

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err) {
    console.error(err);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Update failed" }) };
  }
};
