import {DynamoDBClient, PutItemCommand} from "@aws-sdk/client-dynamodb";
import {Handler} from "aws-lambda";
import { DynamoDBDocumentClient, PutCommand } from "@aws-sdk/lib-dynamodb";
import {Artist} from "../../models";
import { v4 as uuidv4 } from 'uuid';

const client = new DynamoDBClient({});
const ddbDocClient = DynamoDBDocumentClient.from(client);

const headers = {
    "Access-Control-Allow-Origin": "http://localhost:4200",
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type,Authorization"
};

export const handler: Handler<Artist> = async (event:any) => {
    try {

        //provera da li je korisnik admin?
        // const claims = event.requestContext?.authorizer?.claims;
        // if (!claims || claims['custom:role'] !== 'admin') {
        //     return {
        //         statusCode: 403,
        //         body: JSON.stringify({ message: "Forbidden" })
        //     };
        // }


        const {name, biography, genres} = JSON.parse(event.body);

        if (!name || !biography || !genres || !Array.isArray(genres)) {
            return {
                statusCode: 400,
                body: JSON.stringify({ message: "Missing required data" })
            };
        }

        const newArtist: Artist = {
            artistId: uuidv4(),
            name,
            biography,
            genres,
            createdAt: new Date().toISOString()
        };

        const command = new PutCommand({
            TableName: process.env.ARTISTS_TABLE,
            Item: newArtist
        });
        await ddbDocClient.send(command);

        for (const genre of genres) {
            await ddbDocClient.send(new PutCommand({
                TableName: process.env.GENRES_TABLE,
                Item: {
                    genreId: genre,
                    itemKey: `ARTIST#${newArtist.artistId}`,
                    artistName: name,
                }
            }));

            await ddbDocClient.send(new PutCommand({
                TableName: process.env.GENRES_TABLE,
                Item: {
                    genreId: "ALL_GENRES",
                    itemKey: genres,
                },
            }));
        }

        return {
            statusCode: 201,
            headers: headers, // OVO JE KLJUČNO
            body: JSON.stringify({
                message: "Artist created successfully",
                artistId: newArtist.artistId
            })
        };
    } catch (error) {
        return {
            statusCode: 500,
            headers: headers, // I U ERRORU MORA DA BUDE
            body: JSON.stringify({ message: "Error" })
        };
    }
}