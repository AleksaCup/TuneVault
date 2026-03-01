import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { CognitoIdentityServiceProvider } from "aws-sdk";

const cognito = new CognitoIdentityServiceProvider();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
};

type ConfirmBody = {
  username?: string;
  code?: string;
};

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}") as ConfirmBody;
    const username = String(body.username ?? "").trim();
    const code = String(body.code ?? "").trim();

    if (!username || !code) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing username or confirmation code" }) };
    }

    await cognito
      .confirmSignUp({
        ClientId: process.env.COGNITO_CLIENT_ID!,
        Username: username,
        ConfirmationCode: code,
      })
      .promise();

    return { statusCode: 200, headers, body: JSON.stringify({ success: true }) };
  } catch (err: any) {
    const message =
      err?.message ||
      err?.code ||
      "Confirm sign up failed";

    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ message }),
    };
  }
};
