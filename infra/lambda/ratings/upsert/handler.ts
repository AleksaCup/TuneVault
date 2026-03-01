import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

const headers = {
  "Access-Control-Allow-Origin": "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,PUT",
};

function extractUserId(event: any): string | null {
  const claims =
    event?.requestContext?.authorizer?.jwt?.claims ??
    event?.requestContext?.authorizer?.claims ??
    {};

  return typeof claims.sub === "string" && claims.sub ? claims.sub : null;
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const contentId = event.pathParameters?.id;
    if (!contentId) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing content id" }) };
    }

    const tableName = process.env.RATINGS_TABLE;
    if (!tableName) {
      throw new Error("RATINGS_TABLE is not configured");
    }

    const userId = extractUserId(event);
    if (!userId) {
      return { statusCode: 401, headers, body: JSON.stringify({ message: "Unauthorized" }) };
    }

    const body = JSON.parse(event.body ?? "{}");
    const ratingId = Number(body.ratingId);
    if (![1, 2, 3].includes(ratingId)) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "ratingId must be one of [1,2,3]" }),
      };
    }

    const now = new Date().toISOString();

    await ddb
      .update({
        TableName: tableName,
        Key: { contentId, userId },
        UpdateExpression:
          "SET ratingId = :ratingId, updatedAt = :updatedAt, createdAt = if_not_exists(createdAt, :createdAt)",
        ExpressionAttributeValues: {
          ":ratingId": ratingId,
          ":updatedAt": now,
          ":createdAt": now,
        },
      })
      .promise();

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true, ratingId }),
    };
  } catch (error) {
    console.error("Failed to save rating", error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to save rating" }),
    };
  }
};
