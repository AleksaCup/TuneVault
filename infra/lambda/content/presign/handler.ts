import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { randomUUID } from "crypto";

const s3 = new S3Client({});

const corsHeaders = {
  "Access-Control-Allow-Origin": "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
};

export const handler: APIGatewayProxyHandlerV2 = async () => {
  try {
    const bucket = process.env.BUCKET_NAME!;
    const key = `uploads/${randomUUID()}.mp3`;

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: "audio/mpeg",
    });

    const uploadUrl = await getSignedUrl(s3, command, {
      expiresIn: 3600,
    });

    return {
      statusCode: 200,
      headers: corsHeaders,
      body: JSON.stringify({
        uploadUrl,
        s3Key: key,
      }),
    };
  } catch (err) {
    console.error(err);
    return {
      statusCode: 500,
      headers: corsHeaders,
      body: JSON.stringify({ message: "Presign failed" }),
    };
  }
};
