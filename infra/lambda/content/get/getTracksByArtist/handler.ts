import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, ScanCommand } from "@aws-sdk/lib-dynamodb";

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));

const headers = {
    "Access-Control-Allow-Origin": "http://localhost:4200",
    "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
    "Access-Control-Allow-Methods": "OPTIONS,GET",
};

function normalizeStringList(value: unknown): string[] {
    if (Array.isArray(value)) return value.map(String);
    if (value instanceof Set) return Array.from(value).map(String);
    if (typeof value === "string") return [value];
    return [];
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
    try {
        const artistId = event.pathParameters?.artistId;

        if (!artistId) {
            return {
                statusCode: 400,
                headers,
                body: JSON.stringify({ message: "Missing artistId parameter" }),
            };
        }

        const res = await ddb.send(
            new ScanCommand({
                TableName: process.env.TRACKS_TABLE!,
                FilterExpression: "contains(artistIds, :artistId)",
                ExpressionAttributeValues: {
                    ":artistId": artistId,
                },
            })
        );

        const items = (res.Items ?? []).map((t: any) => ({
            trackId: String(t.trackId),
            contentId: String(t.contentId),
            title: String(t.title ?? "Untitled"),
            artistIds: normalizeStringList(t.artistIds),
            genreIds: normalizeStringList(t.genreIds),
            albumId: t.albumId ? String(t.albumId) : undefined,
            imageUrl: t.imageUrl ? String(t.imageUrl) : undefined,
            createdAt: t.createdAt ? String(t.createdAt) : undefined,
        }));

        return {
            statusCode: 200,
            headers,
            body: JSON.stringify(items)
        };
    } catch (err) {
        console.error(err);
        return {
            statusCode: 500,
            headers,
            body: JSON.stringify({ message: "Failed to fetch tracks for artist" }),
        };
    }
};