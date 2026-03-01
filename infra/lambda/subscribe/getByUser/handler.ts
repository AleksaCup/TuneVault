import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import {DynamoDBDocumentClient, QueryCommand, ScanCommand} from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
    "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
    "Access-Control-Allow-Methods": "OPTIONS,GET",
};

export const handler: APIGatewayProxyHandlerV2 = async (event:any) => {
    try {
        const userId = event.requestContext.authorizer?.jwt?.claims?.sub ||
            event.requestContext.authorizer?.claims?.sub;

        if (!userId) {
            return {
                statusCode: 401,
                headers,
                body: JSON.stringify({ message: "Unauthorized: No user ID found" })
            };
        }


        const res = await ddb.send(
            new QueryCommand({
                TableName: process.env.SUBSCRIPTIONS_TABLE!,
                KeyConditionExpression: "userId = :uid",
                ExpressionAttributeValues: {
                    ":uid": userId
                }
            })
        );

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify({ items: res.Items || [] })
        };
    } catch (err) {
        console.error(err);
        return { statusCode: 500, headers, body: JSON.stringify({ message: "Failed to fetch subscriptions" }) };
    }
};
