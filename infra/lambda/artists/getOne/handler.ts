import { DynamoDBDocumentClient, GetCommand } from "@aws-sdk/lib-dynamodb";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { APIGatewayProxyHandlerV2 } from "aws-lambda";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
    "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
    "Access-Control-Allow-Methods": "OPTIONS,GET",
};

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const artistId = event.pathParameters?.artistId;

        if (!artistId) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ message: "Missing artist id" })
            };
        }

        const res = await ddb.send(
            new GetCommand({
                TableName: process.env.ARTISTS_TABLE!,
                Key: { artistId },
            })
        );

        if (!res.Item) {
            return {
                statusCode: 404,
                headers,
                body: JSON.stringify({ message: "Artist not found" })
            };
        }

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify(res.Item)
        };

    } catch (err) {
        console.error(err);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ message: "Failed to fetch artist" })
        };
    }
};