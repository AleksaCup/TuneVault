import {DynamoDBClient} from "@aws-sdk/client-dynamodb";
import {DeleteCommand, GetCommand,DynamoDBDocumentClient, PutCommand, GetCommandOutput} from "@aws-sdk/lib-dynamodb";
import {Handler} from "aws-lambda";


const client = new DynamoDBClient({});
const ddb = DynamoDBDocumentClient.from(client);

const headers = {
    "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization",
};

export const handler: Handler = async (event: any) => {
    try{
        const claims =
          event.requestContext?.authorizer?.claims ??
          event.requestContext?.authorizer?.jwt?.claims ??
          {};
        const userId = claims?.sub;
        if (!userId) {
            return { statusCode: 401, body: JSON.stringify({ message: "Unauthorized" }) };
        }

        const body = JSON.parse(event.body || '{}');
        const { contentId, type } = body;
        const normalizedType = String(type ?? "").trim().toUpperCase();

        if (!contentId || !normalizedType) {
            return { statusCode: 400, body: JSON.stringify({ message: "Missing contentId or type" }) };
        }

        const rawGroups = claims?.["cognito:groups"];
        const groups = Array.isArray(rawGroups)
          ? rawGroups.map((x: unknown) => String(x).trim()).filter(Boolean)
          : typeof rawGroups === "string"
            ? rawGroups.replace(/[\[\]]/g, "").split(",").map((x: string) => x.trim()).filter(Boolean)
            : [];
        const isAdmin = groups.includes("Admin");

        if (isAdmin && normalizedType === "GENRE") {
          return {
            statusCode: 403,
            headers,
            body: JSON.stringify({ message: "Admins cannot subscribe to genres" }),
          };
        }

        const subscriptionId = `${normalizedType}#${contentId}`;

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
            type: normalizedType,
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
