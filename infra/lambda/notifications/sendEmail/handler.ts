import { SQSHandler, SQSRecord } from "aws-lambda";
import { SES } from "aws-sdk";

const ses = new SES();

type EmailNotificationMessage = {
  toEmail?: string;
  subject?: string;
  text?: string;
};

function parseMessage(record: SQSRecord): EmailNotificationMessage | null {
  try {
    const body = JSON.parse(record.body);
    const rawMessage = typeof body?.Message === "string" ? body.Message : record.body;
    const parsed = JSON.parse(rawMessage);

    return {
      toEmail: typeof parsed?.toEmail === "string" ? parsed.toEmail : undefined,
      subject: typeof parsed?.subject === "string" ? parsed.subject : undefined,
      text: typeof parsed?.text === "string" ? parsed.text : undefined,
    };
  } catch (error) {
    console.warn("Failed to parse email notification message", error);
    return null;
  }
}

export const handler: SQSHandler = async (event) => {
  const sourceEmail = process.env.NOTIFICATION_FROM_EMAIL ?? "";

  if (!sourceEmail) {
    console.warn("NOTIFICATION_FROM_EMAIL is empty. Skipping email sending.");
    return;
  }

  for (const record of event.Records) {
    const message = parseMessage(record);
    if (!message?.toEmail) {
      continue;
    }

    try {
      await ses
        .sendEmail({
          Source: sourceEmail,
          Destination: {
            ToAddresses: [message.toEmail],
          },
          Message: {
            Subject: {
              Data: message.subject ?? "TuneVault notification",
              Charset: "UTF-8",
            },
            Body: {
              Text: {
                Data: message.text ?? "You have a new TuneVault notification.",
                Charset: "UTF-8",
              },
            },
          },
        })
        .promise();
    } catch (error) {
      // In SES sandbox this commonly fails for unverified sender/recipient; don't fail the whole batch.
      console.error("Failed to send notification email", { error, to: message.toEmail });
    }
  }
};
