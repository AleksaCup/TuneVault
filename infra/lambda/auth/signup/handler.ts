import { APIGatewayProxyHandlerV2 } from "aws-lambda";
import { CognitoIdentityServiceProvider } from "aws-sdk";

const cognito = new CognitoIdentityServiceProvider();

const headers = {
  "Access-Control-Allow-Origin": process.env.CORS_ALLOW_ORIGIN ?? "http://localhost:4200",
  "Access-Control-Allow-Headers": "Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token",
  "Access-Control-Allow-Methods": "OPTIONS,POST",
};

type SignUpBody = {
  username?: string;
  email?: string;
  firstName?: string;
  lastName?: string;
  birthdate?: string; // YYYY-MM-DD
  password?: string;
};

function isValidBirthdate(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

function escapeFilterValue(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
}

export const handler: APIGatewayProxyHandlerV2 = async (event) => {
  try {
    const body = JSON.parse(event.body || "{}") as SignUpBody;

    const username = String(body.username ?? "").trim();
    const email = String(body.email ?? "").trim();
    const firstName = String(body.firstName ?? "").trim();
    const lastName = String(body.lastName ?? "").trim();
    const birthdate = String(body.birthdate ?? "").trim();
    const password = String(body.password ?? "");

    if (!username || !email || !firstName || !lastName || !birthdate || !password) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "Missing required fields" }) };
    }

    if (!isValidBirthdate(birthdate)) {
      return { statusCode: 400, headers, body: JSON.stringify({ message: "birthdate must be YYYY-MM-DD" }) };
    }

    const userPoolId = process.env.USER_POOL_ID!;
    const emailExistsRes = await cognito
      .listUsers({
        UserPoolId: userPoolId,
        Filter: `email = "${escapeFilterValue(email)}"`,
        Limit: 1,
      })
      .promise();

    if ((emailExistsRes.Users ?? []).length > 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Email already exists." }),
      };
    }

    const usernameExistsRes = await cognito
      .listUsers({
        UserPoolId: userPoolId,
        Filter: `preferred_username = "${escapeFilterValue(username)}"`,
        Limit: 1,
      })
      .promise();

    if ((usernameExistsRes.Users ?? []).length > 0) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ message: "Username already exists." }),
      };
    }

    await cognito
      .signUp({
        ClientId: process.env.COGNITO_CLIENT_ID!,
        // Existing pool requires Cognito username to be email.
        Username: email,
        Password: password,
        UserAttributes: [
          { Name: "email", Value: email },
          { Name: "preferred_username", Value: username },
          { Name: "given_name", Value: firstName },
          { Name: "family_name", Value: lastName },
          { Name: "birthdate", Value: birthdate },
        ],
      })
      .promise();

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ success: true }),
    };
  } catch (err: any) {
    const message =
      err?.message ||
      err?.code ||
      "Sign up failed";

    return {
      statusCode: 400,
      headers,
      body: JSON.stringify({ message }),
    };
  }
};
