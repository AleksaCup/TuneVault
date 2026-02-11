import { APIGatewayProxyHandler } from 'aws-lambda';

export const handler: APIGatewayProxyHandler = async (event: any) => {
  const claims = event.requestContext.authorizer?.claims;

  const groups: string[] =
    claims?.['cognito:groups']?.split(',') || [];

  if (!groups.includes('Admin')) {
    return {
      statusCode: 403,
      body: JSON.stringify({ message: 'Admins only' }),
    };
  }

  return {
    statusCode: 200,
    body: JSON.stringify({ message: 'Welcome Admin 👑' }),
  };
};
