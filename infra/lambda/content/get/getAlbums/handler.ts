import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,GET",
};

type AlbumItem = {
  albumId: string;
  title: string;
  artistIds?: string[];
  imageUrl?: string;
  createdAt?: string;
};

export const handler: APIGatewayProxyHandlerV2 = async () => {
  try {
    const res = await ddb.send(
      new ScanCommand({ TableName: process.env.ALBUMS_TABLE! })
    );

    const items = ((res.Items as AlbumItem[] | undefined) ?? []).map((item) => ({
      albumId: item.albumId,
      title: item.title,
      artistIds: item.artistIds ?? [],
      imageUrl: item.imageUrl,
      createdAt: item.createdAt,
    }));

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ items }),
    };
  } catch (error) {
    console.error(error);
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ message: "Failed to fetch albums" }),
    };
  }
};
