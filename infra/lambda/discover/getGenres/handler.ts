import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, QueryCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

export const handler: APIGatewayProxyHandlerV2 = async () => {
  try {
    const res = await ddb.send(
      new QueryCommand({
        TableName: process.env.GENRES_TABLE!,
        KeyConditionExpression: "genreId = :g",
        ExpressionAttributeValues: { ":g": "ALL_GENRES" },
      })
    );

    const genres = Array.from(
      new Set((res.Items ?? []).map((i: any) => String(i.itemKey)))
    );

    return { statusCode: 200, headers, body: JSON.stringify({ genres }) };
  } catch (e) {
    console.error(e);
    return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to load genres" }) };
  }
};
