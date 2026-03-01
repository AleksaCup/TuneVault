import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { CognitoIdentityServiceProvider } from "aws-sdk";

const cognito = new CognitoIdentityServiceProvider();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
};

type AvailabilityBody = {
  username?: string;
  email?: string;
};

function escapeFilterValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}") as AvailabilityBody;
    const username = String(body.username ?? "").trim();
    const email = String(body.email ?? "").trim();

    if (!username || !email) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Missing username or email" }),
      };
    }

    const userPoolId = process.env.USER_POOL_ID;
    if (!userPoolId) {
      throw new Error("USER_POOL_ID is not configured");
    }

    const [emailExistsRes, usernameExistsRes] = await Promise.all([
      cognito
        .listUsers({
          UserPoolId: userPoolId,
          Filter: `email = "${escapeFilterValue(email)}"`,
          Limit: 1,
        })
        .promise(),
      cognito
        .listUsers({
          UserPoolId: userPoolId,
          Filter: `preferred_username = "${escapeFilterValue(username)}"`,
          Limit: 1,
        })
        .promise(),
    ]);

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        emailAvailable: (emailExistsRes.Users ?? []).length === 0,
        usernameAvailable: (usernameExistsRes.Users ?? []).length === 0,
      }),
    };
  } catch (err: unknown) {
    const message =
      err instanceof Error
        ? err.message
        : "Availability check failed";

    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ message }),
    };
  }
};
