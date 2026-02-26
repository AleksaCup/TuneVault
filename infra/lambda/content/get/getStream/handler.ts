import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { S3Client, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
const s3 = new S3Client({});

const headers = {
  "Access-Control-Allow-Origin": "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const id = event.pathParameters?.id;
    if (!id) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing content id" }),
      };
    }

    const res = await ddb.send(
      new GetCommand({
        TableName: process.env.CONTENT_TABLE!,
        Key: { contentId: id },
      })
    );

    if (!res.Item?.s3Key) {
      return {
        statusCode: 404,
        headers,
        body: JSON.stringify({ message: "Content not found" }),
      };
    }

    const streamUrl = await getSignedUrl(
      s3,
      new GetObjectCommand({
        Bucket: process.env.BUCKET_NAME!,
        Key: String(res.Item.s3Key),
      }),
      { expiresIn: 3600 }
    );

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ streamUrl }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to generate stream URL" }),
    };
  }
};
