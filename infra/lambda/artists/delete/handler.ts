import {APIGatewayProxyHandlerV2} from "aws-lambda";
import {DeleteCommand, DynamoDBDocumentClient, GetCommand} from "@aws-sdk/lib-dynamodb";
import {DynamoDBClient} from "@aws-sdk/client-dynamodb";


const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
    "Access-Control-Allow-Origin": "http://localhost:4200",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
    "Access-Control-Allow-Methods": "OPTIONS,DELETE",
};

function isAdmin(event: any): boolean {
    const authorizer = event?.requestContext?.authorizer;
    const claims = authorizer?.claims || authorizer || {};

    console.log("Full Claims from Event:", JSON.stringify(claims));

    const raw = claims["cognito:groups"];
    if (!raw) return false;

    let groups: string[] = [];
    if (typeof raw === 'string') {
        const cleanRaw = raw.replace(/[\[\]]/g, '');
        groups = cleanRaw.split(',').map(g => g.trim());
    } else if (Array.isArray(raw)) {
        groups = raw;
    }

    console.log("Final detected groups:", groups);
    return groups.includes("Admin");
}


export const handler: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        if (!isAdmin(event)) {
            return { statusCode: 403, headers, body: JSON.stringify({ message: "Forbidden: Admin only" }) };
        }

        const artistId = event.pathParameters?.artistId;
        if (!artistId) {
            return {statusCode: 400, headers, body: JSON.stringify({ message: "Missing artist id" }) };
        }

        const artistRes = await ddb.send(
            new GetCommand({
                TableName: process.env.ARTISTS_TABLE!,
                Key: { artistId },
            })
        );

        if (!artistRes.Item) {
            return {statusCode: 404, headers, body: JSON.stringify({ message: "Artist not found" })  };
        }

        await ddb.send(
            new DeleteCommand({
                TableName: process.env.ARTISTS_TABLE!,
                Key: { artistId },
            })
        );

        return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };

    } catch (err){
        console.error(err);
        return { statusCode: 500, headers, body: JSON.stringify({ message: "Delete failed" }) };

    }

}