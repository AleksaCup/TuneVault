import { SQSHandler, SQSRecord } from "aws-lambda";
import { CognitoIdentityServiceProvider, DynamoDB, SNS } from "aws-sdk";

const ddb = new DynamoDB.DocumentClient();
const cognito = new CognitoIdentityServiceProvider();
const sns = new SNS();

type NewContentEvent = {
  contentId: string;
  trackId: string;
  title: string;
  artistIds: string[];
  genreIds: string[];
  createdAt: string;
};

type EmailNotificationMessage = {
  toEmail: string;
  subject: string;
  text: string;
  trackId: string;
  contentId: string;
};

function parseMessage(record: SQSRecord): NewContentEvent | null {
  try {
    const body = JSON.parse(record.body);

    // SQS payload may be SNS-wrapped.
    const rawMessage = typeof body?.Message === "string" ? body.Message : record.body;
    const parsed = JSON.parse(rawMessage);

    if (!parsed?.contentId || !parsed?.trackId || !parsed?.title) {
      return null;
    }

    return {
      contentId: String(parsed.contentId),
      trackId: String(parsed.trackId),
      title: String(parsed.title),
      artistIds: Array.isArray(parsed.artistIds) ? parsed.artistIds.map(String) : [],
      genreIds: Array.isArray(parsed.genreIds) ? parsed.genreIds.map(String) : [],
      createdAt: String(parsed.createdAt ?? ""),
    };
  } catch (error) {
    console.warn("Failed to parse queue message", error);
    return null;
  }
}

async function querySubscribersBySubscriptionId(
  tableName: string,
  indexName: string,
  subscriptionId: string
): Promise<string[]> {
  const userIds: string[] = [];
  let exclusiveStartKey: DynamoDB.DocumentClient.Key | undefined;

  do {
    const res = await ddb
      .query({
        TableName: tableName,
        IndexName: indexName,
        KeyConditionExpression: "subscriptionId = :sid",
        ExpressionAttributeValues: { ":sid": subscriptionId },
        ProjectionExpression: "userId",
        ExclusiveStartKey: exclusiveStartKey,
      })
      .promise();

    for (const item of res.Items ?? []) {
      if (typeof item.userId === "string" && item.userId) {
        userIds.push(item.userId);
      }
    }

    exclusiveStartKey = res.LastEvaluatedKey;
  } while (exclusiveStartKey);

  return userIds;
}

async function resolveUserEmail(userPoolId: string, userId: string): Promise<string | null> {
  const users = await cognito
    .listUsers({
      UserPoolId: userPoolId,
      Filter: `sub = "${userId.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`,
      Limit: 1,
    })
    .promise();

  const user = users.Users?.[0];
  if (!user) {
    return null;
  }

  const email = user.Attributes?.find((attr) => attr.Name === "email")?.Value;
  if (email) {
    return email;
  }

  return typeof user.Username === "string" ? user.Username : null;
}

async function publishEmailMessage(topicArn: string, message: EmailNotificationMessage): Promise<void> {
  await sns
    .publish({
      TopicArn: topicArn,
      Subject: message.subject,
      Message: JSON.stringify(message),
    })
    .promise();
}

export const handler: SQSHandler = async (event) => {
  const subscriptionsTable = process.env.SUBSCRIPTIONS_TABLE;
  const contentIndexName = process.env.CONTENT_INDEX_NAME ?? "ContentIndex";
  const userPoolId = process.env.USER_POOL_ID;
  const emailNotificationsTopicArn = process.env.EMAIL_NOTIFICATIONS_TOPIC_ARN;

  if (!subscriptionsTable || !userPoolId || !emailNotificationsTopicArn) {
    throw new Error("Missing required environment variables for notifications fanout");
  }

  for (const record of event.Records) {
    const message = parseMessage(record);
    if (!message) {
      continue;
    }

    const subscriptionKeys = new Set<string>();
    for (const artistId of message.artistIds) {
      subscriptionKeys.add(`ARTIST#${artistId}`);
    }
    for (const genreId of message.genreIds) {
      subscriptionKeys.add(`GENRE#${genreId}`);
    }

    if (subscriptionKeys.size === 0) {
      continue;
    }

    const userIds = new Set<string>();
    for (const subscriptionId of subscriptionKeys) {
      const ids = await querySubscribersBySubscriptionId(
        subscriptionsTable,
        contentIndexName,
        subscriptionId
      );
      ids.forEach((id) => userIds.add(id));
    }

    if (userIds.size === 0) {
      continue;
    }

    const artistsText = message.artistIds.length ? message.artistIds.join(", ") : "unknown";
    const genresText = message.genreIds.length ? message.genreIds.join(", ") : "unknown";

    const subject = `New content: ${message.title}`;
    const text = [
      "A new content has been published on TuneVault.",
      `Title: ${message.title}`,
      `Track ID: ${message.trackId}`,
      `Artist ID: ${artistsText}`,
      `Genre ID: ${genresText}`,
      "",
      "Sign up and listen to the new track.",
    ].join("\n");

    const emails = new Set<string>();
    for (const userId of userIds) {
      const email = await resolveUserEmail(userPoolId, userId);
      if (email) {
        emails.add(email);
      }
    }

    await Promise.all(
      Array.from(emails).map((toEmail) =>
        publishEmailMessage(emailNotificationsTopicArn, {
          toEmail,
          subject,
          text,
          trackId: message.trackId,
          contentId: message.contentId,
        })
      )
    );
  }
};
