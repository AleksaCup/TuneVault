import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,DELETE",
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

    await ddb
      .delete({
        TableName: tableName,
        Key: { contentId, userId },
      })
      .promise();

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true }),
    };
  } catch (error) {
    console.error("Failed to delete rating", error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to delete rating" }),
    };
  }
};
