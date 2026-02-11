import { DynamoDBClient, PutItemCommand } from "@aws-sdk/client-dynamodb";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { randomUUID } from "crypto";

const ddb = new DynamoDBClient({});

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}");
    const { title, s3Key, artistIds } = body;

    if (!title || !s3Key) {
      return { statusCode: 400, body: "Missing data" };
    }

    await ddb.send(
      new PutItemCommand({
        TableName: process.env.CONTENT_TABLE!,
        Item: {
          contentId: { S: randomUUID() },
          title: { S: title },
          s3Key: { S: s3Key },
          artistIds: { SS: artistIds ?? [] },
          createdAt: { S: new Date().toISOString() },
        },
      })
    );

    return {
      statusCode: 200,
      body: JSON.stringify({ success: true }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      body: JSON.stringify({ message: "Complete failed" }),
    };
  }
};
