import { PostConfirmationTriggerHandler } from "aws-lambda";
import { CognitoIdentityServiceProvider } from "aws-sdk";

const cognito = new CognitoIdentityServiceProvider();

export const handler: PostConfirmationTriggerHandler = async (event) => {
  const userPoolId = event.userPoolId;
  const groupName = process.env.DEFAULT_GROUP_NAME ?? "User";

  if (!userPoolId) {
    throw new Error("Missing userPoolId in trigger event");
  }

  await cognito
    .adminAddUserToGroup({
      UserPoolId: userPoolId,
      Username: event.userName,
      GroupName: groupName,
    })
    .promise();

  return event;
};
