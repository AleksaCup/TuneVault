import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDB } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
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

    let lastEvaluatedKey: DynamoDB.DocumentClient.Key | undefined;
    let dislikeCount = 0;
    let likeCount = 0;
    let loveCount = 0;
    let userRatingId: number | null = null;

    do {
      const res = await ddb
        .query({
          TableName: tableName,
          KeyConditionExpression: "contentId = :contentId",
          ExpressionAttributeValues: {
            ":contentId": contentId,
          },
          ProjectionExpression: "userId, ratingId",
          ExclusiveStartKey: lastEvaluatedKey,
        })
        .promise();

      for (const row of res.Items ?? []) {
        const ratingId = Number(row.ratingId);
        if (ratingId === 1) dislikeCount += 1;
        if (ratingId === 2) likeCount += 1;
        if (ratingId === 3) loveCount += 1;

        if (userId && row.userId === userId && Number.isFinite(ratingId)) {
          userRatingId = ratingId;
        }
      }

      lastEvaluatedKey = res.LastEvaluatedKey;
    } while (lastEvaluatedKey);

    const total = dislikeCount + likeCount + loveCount;
    const weightedScore =
      total === 0 ? 0 : Number(((dislikeCount * 1 + likeCount * 2 + loveCount * 3) / total).toFixed(2));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        summary: {
          dislikeCount,
          likeCount,
          loveCount,
          total,
          weightedScore,
        },
        userRatingId,
      }),
    };
  } catch (error) {
    console.error("Failed to load ratings", error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to load ratings" }),
    };
  }
};
