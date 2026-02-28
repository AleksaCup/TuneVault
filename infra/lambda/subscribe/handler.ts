import {DynamoDBClient} from "@aws-sdk/client-dynamodb";
import {DeleteCommand, GetCommand,DynamoDBDocumentClient, PutCommand, GetCommandOutput} from "@aws-sdk/lib-dynamodb";
import {Handler} from "aws-lambda";


const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);

const headers = {
    "Access-Control-Allow-Origin": "http://localhost:4200",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

export const handler: Handler = async (event: any) => {
    if (event.requestContext.http?.method === 'OPTIONS') {
        return { statusCode: 200, headers, body: '' };
    }

    try{
        const userId = event.requestContext.authorizer?.claims?.sub;
        if (!userId) {
            return { statusCode: 401, body: JSON.stringify({ message: "Unauthorized" }) };
        }

        const body = JSON.parse(event.body || '{}');
        const { contentId, type } = body;

        if (!contentId || !type) {
            return { statusCode: 400, body: JSON.stringify({ message: "Missing contentId or type" }) };
        }
        const subscriptionId = `${type.toUpperCase()}#${contentId}`;

        const existing: GetCommandOutput = await ddb.send(new GetCommand({
            TableName: process.env.SUBSCRIPTIONS_TABLE!,
            Key: { userId, subscriptionId }
        }));

        if (existing.Item) {
            //Unsuscribe - obrisi ako postoji
            await ddb.send(new DeleteCommand({
                TableName: process.env.SUBSCRIPTIONS_TABLE!,
                Key: { userId, subscriptionId }
            }));
            return {
                statusCode: 200,
                headers,
                body: JSON.stringify({ subscribed: false, message: "Unsubscribed" }) };
        }


        const newSubscription: any = {
            userId: userId,
            subscriptionId: subscriptionId,
            contentId: contentId,
            type: type,
            createdAt: new Date().toISOString()
        };

        await ddb.send(new PutCommand({
            TableName: process.env.SUBSCRIPTIONS_TABLE!,
            Item: newSubscription
        }));

        return {
            statusCode: 201,
            headers,
            body: JSON.stringify({ subscribed: true, message: "Subscribed successfully" }) };
    }catch (error:any){
        console.error("subscribing error:", error);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ message: "Error while subscribing" }),
        };
    }
}