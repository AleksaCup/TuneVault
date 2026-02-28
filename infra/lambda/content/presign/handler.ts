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

export const handler = async (event:any) => {
  try {
    console.log("Event received:", JSON.stringify(event));
    const bucket = process.env.BUCKET_NAME!;

    let body = {};

    // API Gateway RestApi (v1) nekada šalje body kao string, nekada enkodovan
    if (event.body) {
      try {
        const rawBody = event.isBase64Encoded
            ? Buffer.from(event.body, 'base64').toString()
            : event.body;
        body = JSON.parse(rawBody);
      } catch (parseErr) {
        console.error("JSON Parse error:", parseErr);
        body = {};
      }
    }
    const extension = (body as any).extension || "mp3";
    const contentType = (body as any).contentType || "audio/mpeg";
    const folder = (body as any).folder || "others";

    const key = `uploads/${folder}/${randomUUID()}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      ContentType: contentType,
    });

    const uploadUrl = await getSignedUrl(s3, command, { expiresIn: 3600 });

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
