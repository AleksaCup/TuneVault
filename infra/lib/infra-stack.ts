import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as apigw from "aws-cdk-lib/aws-apigateway";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as s3deploy from "aws-cdk-lib/aws-s3-deployment";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as eventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as sfn from "aws-cdk-lib/aws-stepfunctions";
import * as tasks from "aws-cdk-lib/aws-stepfunctions-tasks";
import * as path from "path";
import {RemovalPolicy} from "aws-cdk-lib";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const parseStringArray = (value: unknown, fallback: string[]): string[] => {
      if (Array.isArray(value)) {
        const cleaned = value.map(String).map((v) => v.trim()).filter(Boolean);
        return cleaned.length > 0 ? cleaned : fallback;
      }
      if (typeof value === "string") {
        const cleaned = value
          .split(",")
          .map((v) => v.trim())
          .filter(Boolean);
        return cleaned.length > 0 ? cleaned : fallback;
      }
      return fallback;
    };

    const configuredFrontendOrigins = parseStringArray(
      this.node.tryGetContext("frontendOrigins") ?? process.env.FRONTEND_ORIGINS,
      ["http://localhost:4200"]
    );
    const frontendBuildPath =
      (this.node.tryGetContext("frontendBuildPath") as string | undefined) ??
      path.join(__dirname, "../../frontend/dist/frontend/browser");

    const frontendBucket = new s3.Bucket(this, "TuneVaultFrontendBucket", {
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      enforceSSL: true,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });

    const frontendDistribution = new cloudfront.Distribution(this, "TuneVaultFrontendDistribution", {
      defaultRootObject: "index.html",
      defaultBehavior: {
        origin: new origins.S3Origin(frontendBucket),
        viewerProtocolPolicy: cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
      },
      errorResponses: [
        {
          httpStatus: 403,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
          ttl: cdk.Duration.minutes(0),
        },
        {
          httpStatus: 404,
          responseHttpStatus: 200,
          responsePagePath: "/index.html",
          ttl: cdk.Duration.minutes(0),
        },
      ],
    });

    new s3deploy.BucketDeployment(this, "TuneVaultFrontendDeployment", {
      destinationBucket: frontendBucket,
      distribution: frontendDistribution,
      distributionPaths: ["/*"],
      sources: [s3deploy.Source.asset(frontendBuildPath)],
    });

    const deployedFrontendOrigin = `https://${frontendDistribution.distributionDomainName}`;
    const frontendOrigins = Array.from(new Set([...configuredFrontendOrigins, deployedFrontendOrigin]));
    const primaryFrontendOrigin =
      frontendOrigins.find((origin) => origin !== "http://localhost:4200") ??
      frontendOrigins[0];
    const cognitoCallbackUrls = Array.from(
      new Set(frontendOrigins.flatMap((origin) => [origin, `${origin}/login`]))
    );
    const cognitoLogoutUrls = [...frontendOrigins];

    const userPool = new cognito.UserPool(this, "TuneVaultUserPool", {
      userPoolName: "TuneVaultUserPool",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
    });

    new cognito.CfnUserPoolGroup(this, "TuneVaultAdminGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "Admin",
      precedence: 1,
      description: "Administrators",
    });

    new cognito.CfnUserPoolGroup(this, "TuneVaultUserGroup", {
      userPoolId: userPool.userPoolId,
      groupName: "User",
      precedence: 10,
      description: "Regular users",
    });

    const postConfirmationAssignUserGroupLambda = new nodejs.NodejsFunction(
      this,
      "PostConfirmationAssignUserGroupLambda",
      {
        runtime: lambda.Runtime.NODEJS_18_X,
        entry: path.join(__dirname, "../lambda/auth/postConfirmation/handler.ts"),
        handler: "handler",
        environment: {
          DEFAULT_GROUP_NAME: "User",
        },
      }
    );

    postConfirmationAssignUserGroupLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:AdminAddUserToGroup"],
        resources: ["*"],
      })
    );

    userPool.addTrigger(
      cognito.UserPoolOperation.POST_CONFIRMATION,
      postConfirmationAssignUserGroupLambda
    );

    //app client
    const userPoolClient = new cognito.UserPoolClient(this, "TuneVaultClient", {
      userPool,
      generateSecret: false, // SPA
      authFlows: {
        userSrp: true,
      },
      oAuth: {
        flows: {
          authorizationCodeGrant: true,
        },
        scopes: [
          cognito.OAuthScope.OPENID,
          cognito.OAuthScope.EMAIL,
          cognito.OAuthScope.PROFILE,
        ],
        callbackUrls: cognitoCallbackUrls,
        logoutUrls: cognitoLogoutUrls,
      },
    });

    const allowedOrigins = [...frontendOrigins];
    const notificationFromEmail =
      (this.node.tryGetContext("notificationFromEmail") as string | undefined) ?? "";

    const api = new apigw.RestApi(this, "TuneVaultApi", {
      restApiName: "TuneVault API",
      defaultCorsPreflightOptions: {
        allowOrigins: allowedOrigins,
        allowMethods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
        allowHeaders: [
          'Content-Type',
          'Authorization',
          'X-Amz-Date',
          'X-Amz-Security-Token',
        ],
      },
    });


    // Ensure CORS headers are present even on auth/validation errors
    const gatewayCorsHeaders = {
      "Access-Control-Allow-Origin": `'${primaryFrontendOrigin}'`,
      "Access-Control-Allow-Headers": "'Content-Type,Authorization,X-Amz-Date,X-Amz-Security-Token'",
      "Access-Control-Allow-Methods": "'GET,POST,PUT,DELETE,OPTIONS'",
    };

    api.addGatewayResponse("Default4xxCors", {
      type: apigw.ResponseType.DEFAULT_4XX,
      responseHeaders: gatewayCorsHeaders,
    });

    api.addGatewayResponse("Default5xxCors", {
      type: apigw.ResponseType.DEFAULT_5XX,
      responseHeaders: gatewayCorsHeaders,
    });

    api.addGatewayResponse("UnauthorizedCors", {
      type: apigw.ResponseType.UNAUTHORIZED,
      responseHeaders: gatewayCorsHeaders,
    });

    api.addGatewayResponse("AccessDeniedCors", {
      type: apigw.ResponseType.ACCESS_DENIED,
      responseHeaders: gatewayCorsHeaders,
    });

    const cognitoAuthorizer = new apigw.CognitoUserPoolsAuthorizer(
      this,
      "CognitoAuthorizer",
      {
        cognitoUserPools: [userPool],
      }
    );

    // Health
    const healthLambda = new nodejs.NodejsFunction(this, "HealthLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/health/handler.ts"),
      handler: "handler",
    });

    const signUpLambda = new nodejs.NodejsFunction(this, "SignUpLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/auth/signup/handler.ts"),
      handler: "handler",
      environment: {
        COGNITO_CLIENT_ID: userPoolClient.userPoolClientId,
        USER_POOL_ID: userPool.userPoolId,
      },
    });

    const checkAvailabilityLambda = new nodejs.NodejsFunction(this, "CheckAvailabilityLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/auth/availability/handler.ts"),
      handler: "handler",
      environment: {
        USER_POOL_ID: userPool.userPoolId,
      },
    });

    const confirmSignUpLambda = new nodejs.NodejsFunction(this, "ConfirmSignUpLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/auth/confirm/handler.ts"),
      handler: "handler",
      environment: {
        COGNITO_CLIENT_ID: userPoolClient.userPoolClientId,
      },
    });

    signUpLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:SignUp"],
        resources: ["*"],
      })
    );

    signUpLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:ListUsers"],
        resources: [userPool.userPoolArn],
      })
    );

    checkAvailabilityLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:ListUsers"],
        resources: [userPool.userPoolArn],
      })
    );

    confirmSignUpLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:ConfirmSignUp"],
        resources: ["*"],
      })
    );

    // Admin
    const adminLambda = new nodejs.NodejsFunction(this, "AdminLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/admin/handler.ts"),
      handler: "handler",
    });

    // public
    const health = api.root.addResource("health");
    health.addMethod("GET", new apigw.LambdaIntegration(healthLambda));

    const auth = api.root.addResource("auth");
    const signUp = auth.addResource("signup");
    const confirmSignUp = auth.addResource("confirm");
    const availability = auth.addResource("availability");
    signUp.addMethod("POST", new apigw.LambdaIntegration(signUpLambda));
    confirmSignUp.addMethod("POST", new apigw.LambdaIntegration(confirmSignUpLambda));
    availability.addMethod("POST", new apigw.LambdaIntegration(checkAvailabilityLambda));

    // admin only (za sad samo Cognito auth, role kasnije)
    const admin = api.root.addResource("admin");
    admin.addMethod("GET", new apigw.LambdaIntegration(adminLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });


    //s3
    const contentBucket = new s3.Bucket(this, "TuneVaultContentBucket", {
      bucketName: `tunevault-content-${this.account}-${this.region}`,
      publicReadAccess: true,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ACLS_ONLY,
      // blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,   //da li treba da bude blocked?
      removalPolicy: cdk.RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
      cors: [
        {
          allowedOrigins: allowedOrigins,
          allowedMethods: [s3.HttpMethods.PUT, s3.HttpMethods.GET, s3.HttpMethods.HEAD],
          allowedHeaders: ['*'],
        },
      ],
    });

    // DynamoDB tabele (posebno po entitetu)
    const artistsTable = new dynamodb.Table(this, "ArtistsTable", {
      partitionKey: { name: "artistId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const albumsTable = new dynamodb.Table(this, "AlbumsTable", {
      partitionKey: { name: "albumId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const tracksTable = new dynamodb.Table(this, "TracksTable", {
      partitionKey: { name: "trackId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const genresTable = new dynamodb.Table(this, "GenresTable", {
      partitionKey: { name: "genreId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "itemKey", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });


    // Content table (metapodaci trackova + S3 link)
    const contentTable = new dynamodb.Table(this, "ContentTable", {
      partitionKey: { name: "contentId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const subscriptionsTable = new dynamodb.Table(this, 'SubscriptionsTable', {
      partitionKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'subscriptionId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    const ratingsTable = new dynamodb.Table(this, "RatingsTable", {
      partitionKey: { name: "contentId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const transcriptionsTable = new dynamodb.Table(this, "TranscriptionsTable", {
      partitionKey: { name: "contentId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    
    const listeningHistoryTable = new dynamodb.Table(this, "ListeningHistoryTable", {
      partitionKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "listenedAt", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

    const discoveryContentTable = new dynamodb.Table(this, "DiscoveryContentTable", {
      partitionKey: { name: "discoveryKey", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "sortKey", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });

        // Feed
    const feedLambda = new nodejs.NodejsFunction(this, "FeedLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/feed/handler.ts"),
      handler: "handler",
      environment: {
        SUBSCRIPTIONS_TABLE: subscriptionsTable.tableName,
        RATINGS_TABLE: ratingsTable.tableName,
        LISTENING_HISTORY_TABLE: listeningHistoryTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
        USER_RATINGS_INDEX: "UserRatingsIndex",
        GENRES_TABLE: genresTable.tableName,
      },
    });

    // private
    const feed = api.root.addResource("feed");
    feed.addMethod("GET", new apigw.LambdaIntegration(feedLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    //za pronalazenje svih korisnika koji prate neki content
    subscriptionsTable.addGlobalSecondaryIndex({
      indexName: 'ContentIndex',
      partitionKey: { name: 'subscriptionId', type: dynamodb.AttributeType.STRING },
      sortKey: { name: 'userId', type: dynamodb.AttributeType.STRING },
    });

    const subscribeLambda = new nodejs.NodejsFunction(this, 'SubscribeLambda', {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, '../lambda/subscribe/update/handler.ts'),
      handler: 'handler',
      environment: {
        SUBSCRIPTIONS_TABLE: subscriptionsTable.tableName,
      },
    });


    subscriptionsTable.grantReadWriteData(subscribeLambda);

    const getSubscriptionsLambda = new nodejs.NodejsFunction(this, 'GetSubscriptionsLambda', {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, '../lambda/subscribe/getByUser/handler.ts'),
      handler: 'handler',
      environment: {
        SUBSCRIPTIONS_TABLE: subscriptionsTable.tableName,
      },
    });


    subscriptionsTable.grantReadData(getSubscriptionsLambda);

    const getRatingLambda = new nodejs.NodejsFunction(this, "GetRatingLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/ratings/get/handler.ts"),
      handler: "handler",
      environment: {
        RATINGS_TABLE: ratingsTable.tableName,
      },
    });

    const upsertRatingLambda = new nodejs.NodejsFunction(this, "UpsertRatingLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/ratings/upsert/handler.ts"),
      handler: "handler",
      environment: {
        RATINGS_TABLE: ratingsTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
      },
    });

    const deleteRatingLambda = new nodejs.NodejsFunction(this, "DeleteRatingLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/ratings/delete/handler.ts"),
      handler: "handler",
      environment: {
        RATINGS_TABLE: ratingsTable.tableName,
      },
    });

    const transcriptionRequestsDlq = new sqs.Queue(this, "TranscriptionRequestsDlq", {
      retentionPeriod: cdk.Duration.days(14),
    });

    const transcriptionRequestsQueue = new sqs.Queue(this, "TranscriptionRequestsQueue", {
      visibilityTimeout: cdk.Duration.minutes(2),
      deadLetterQueue: {
        queue: transcriptionRequestsDlq,
        maxReceiveCount: 5,
      },
    });

    const transcriptionStartLambda = new nodejs.NodejsFunction(this, "TranscriptionStartLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/transcription/start/handler.ts"),
      handler: "handler",
    });

    const transcriptionWorkflowPrepareLambda = new nodejs.NodejsFunction(
      this,
      "TranscriptionWorkflowPrepareLambda",
      {
        runtime: lambda.Runtime.NODEJS_18_X,
        entry: path.join(__dirname, "../lambda/transcription/workflowPrepare/handler.ts"),
        handler: "handler",
        environment: {
          TRANSCRIPTIONS_TABLE: transcriptionsTable.tableName,
          CONTENT_TABLE: contentTable.tableName,
          BUCKET_NAME: contentBucket.bucketName,
          MAX_TRANSCRIPTION_ATTEMPTS: "3",
          TRANSCRIPTION_LANGUAGE_CODE: "en-US",
        },
      }
    );

    const transcriptionWorkflowCompleteLambda = new nodejs.NodejsFunction(
      this,
      "TranscriptionWorkflowCompleteLambda",
      {
        runtime: lambda.Runtime.NODEJS_18_X,
        entry: path.join(__dirname, "../lambda/transcription/workflowComplete/handler.ts"),
        handler: "handler",
        environment: {
          TRANSCRIPTIONS_TABLE: transcriptionsTable.tableName,
        },
      }
    );

    const transcriptionWorkflowHandleFailureLambda = new nodejs.NodejsFunction(
      this,
      "TranscriptionWorkflowHandleFailureLambda",
      {
        runtime: lambda.Runtime.NODEJS_18_X,
        entry: path.join(__dirname, "../lambda/transcription/workflowHandleFailure/handler.ts"),
        handler: "handler",
        environment: {
          TRANSCRIPTIONS_TABLE: transcriptionsTable.tableName,
          MAX_TRANSCRIPTION_ATTEMPTS: "3",
        },
      }
    );

    const transcriptionPrepareTask = new tasks.LambdaInvoke(this, "TranscriptionPrepareTask", {
      lambdaFunction: transcriptionWorkflowPrepareLambda,
      payloadResponseOnly: true,
    });

    const startTranscriptionJobTask = new tasks.CallAwsService(this, "StartTranscriptionJobTask", {
      service: "transcribe",
      action: "startTranscriptionJob",
      iamResources: ["*"],
      parameters: {
        TranscriptionJobName: sfn.JsonPath.stringAt("$.jobName"),
        LanguageCode: sfn.JsonPath.stringAt("$.languageCode"),
        Media: {
          MediaFileUri: sfn.JsonPath.stringAt("$.mediaFileUri"),
        },
      },
      resultPath: sfn.JsonPath.DISCARD,
    });

    const waitForTranscriptionTask = new sfn.Wait(this, "WaitForTranscriptionTask", {
      time: sfn.WaitTime.duration(cdk.Duration.seconds(20)),
    });

    const getTranscriptionJobTask = new tasks.CallAwsService(this, "GetTranscriptionJobTask", {
      service: "transcribe",
      action: "getTranscriptionJob",
      iamResources: ["*"],
      parameters: {
        TranscriptionJobName: sfn.JsonPath.stringAt("$.jobName"),
      },
      resultPath: "$.jobResult",
    });

    const transcriptionCompleteTask = new tasks.LambdaInvoke(this, "TranscriptionCompleteTask", {
      lambdaFunction: transcriptionWorkflowCompleteLambda,
      payloadResponseOnly: true,
    });

    const transcriptionHandleFailureTask = new tasks.LambdaInvoke(
      this,
      "TranscriptionHandleFailureTask",
      {
        lambdaFunction: transcriptionWorkflowHandleFailureLambda,
        payloadResponseOnly: true,
      }
    );

    const shouldRestartAfterFailureChoice = new sfn.Choice(
      this,
      "ShouldRestartTranscriptionAfterFailure"
    )
      .when(sfn.Condition.booleanEquals("$.shouldRetry", true), transcriptionPrepareTask)
      .otherwise(new sfn.Succeed(this, "StopAfterFinalFailure"));

    const transcriptionFailureFlow = transcriptionHandleFailureTask.next(
      shouldRestartAfterFailureChoice
    );

    startTranscriptionJobTask.addCatch(transcriptionFailureFlow, {
      resultPath: "$.taskError",
    });

    getTranscriptionJobTask.addCatch(transcriptionFailureFlow, {
      resultPath: "$.taskError",
    });

    const transcriptionStatusChoice = new sfn.Choice(this, "TranscriptionStatusChoice")
      .when(
        sfn.Condition.stringEquals(
          "$.jobResult.TranscriptionJob.TranscriptionJobStatus",
          "COMPLETED"
        ),
        transcriptionCompleteTask
      )
      .when(
        sfn.Condition.stringEquals(
          "$.jobResult.TranscriptionJob.TranscriptionJobStatus",
          "FAILED"
        ),
        transcriptionFailureFlow
      )
      .otherwise(waitForTranscriptionTask);

    const shouldStartTranscriptionChoice = new sfn.Choice(this, "ShouldStartTranscription")
      .when(
        sfn.Condition.booleanEquals("$.shouldProceed", true),
        startTranscriptionJobTask.next(waitForTranscriptionTask)
      )
      .otherwise(new sfn.Succeed(this, "SkipTranscriptionExecution"));

    transcriptionPrepareTask.next(shouldStartTranscriptionChoice);
    waitForTranscriptionTask.next(getTranscriptionJobTask).next(transcriptionStatusChoice);

    const transcriptionStateMachine = new sfn.StateMachine(this, "TranscriptionStateMachine", {
      timeout: cdk.Duration.minutes(30),
      definitionBody: sfn.DefinitionBody.fromChainable(transcriptionPrepareTask),
    });

    transcriptionStartLambda.addEnvironment(
      "TRANSCRIPTION_STATE_MACHINE_ARN",
      transcriptionStateMachine.stateMachineArn
    );

    const getLyricsLambda = new nodejs.NodejsFunction(this, "GetLyricsLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/transcription/getLyrics/handler.ts"),
      handler: "handler",
      environment: {
        TRANSCRIPTIONS_TABLE: transcriptionsTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
        CONTENT_TABLE: contentTable.tableName,
        TRANSCRIPTION_REQUESTS_QUEUE_URL: transcriptionRequestsQueue.queueUrl,
      },
    });

    const newContentTopic = new sns.Topic(this, "NewContentTopic", {
      displayName: "TuneVault new content topic",
    });

    const newContentDlq = new sqs.Queue(this, "NewContentDlq", {
      retentionPeriod: cdk.Duration.days(14),
    });

    const newContentQueue = new sqs.Queue(this, "NewContentQueue", {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: {
        queue: newContentDlq,
        maxReceiveCount: 5,
      },
    });

    newContentTopic.addSubscription(
      new snsSubscriptions.SqsSubscription(newContentQueue)
    );

    const emailNotificationsTopic = new sns.Topic(this, "EmailNotificationsTopic", {
      displayName: "TuneVault email notifications topic",
    });

    const emailNotificationsDlq = new sqs.Queue(this, "EmailNotificationsDlq", {
      retentionPeriod: cdk.Duration.days(14),
    });

    const emailNotificationsQueue = new sqs.Queue(this, "EmailNotificationsQueue", {
      visibilityTimeout: cdk.Duration.seconds(60),
      deadLetterQueue: {
        queue: emailNotificationsDlq,
        maxReceiveCount: 5,
      },
    });

    emailNotificationsTopic.addSubscription(
      new snsSubscriptions.SqsSubscription(emailNotificationsQueue)
    );

    const notificationsFanoutLambda = new nodejs.NodejsFunction(this, "NotificationsFanoutLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/notifications/fanout/handler.ts"),
      handler: "handler",
      environment: {
        SUBSCRIPTIONS_TABLE: subscriptionsTable.tableName,
        CONTENT_INDEX_NAME: "ContentIndex",
        USER_POOL_ID: userPool.userPoolId,
        EMAIL_NOTIFICATIONS_TOPIC_ARN: emailNotificationsTopic.topicArn,
      },
    });

    const sendNotificationEmailLambda = new nodejs.NodejsFunction(this, "SendNotificationEmailLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/notifications/sendEmail/handler.ts"),
      handler: "handler",
      environment: {
        NOTIFICATION_FROM_EMAIL: notificationFromEmail,
      },
    });

    const presignLambda = new nodejs.NodejsFunction(this, "PresignUploadLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/presign/handler.ts"),
      handler: "handler",
      environment: {
        BUCKET_NAME: contentBucket.bucketName,
      },
    });

    const completeLambda = new nodejs.NodejsFunction(this, "CompleteUploadLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/complete/handler.ts"),
      handler: "handler",
      environment: {
        CONTENT_TABLE: contentTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
        BUCKET_NAME: contentBucket.bucketName,
        NEW_CONTENT_TOPIC_ARN: newContentTopic.topicArn,
        TRANSCRIPTIONS_TABLE: transcriptionsTable.tableName,
        TRANSCRIPTION_REQUESTS_QUEUE_URL: transcriptionRequestsQueue.queueUrl,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });


    const getTracksLambda = new nodejs.NodejsFunction(this, "GetTracksLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getTracks/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
      },
    });

    const getAlbumsLambda = new nodejs.NodejsFunction(this, "GetAlbumsLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getAlbums/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
      },
    });

    const getAlbumsByArtistLambda = new nodejs.NodejsFunction(this, "GetAlbumsByArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getAlbumsByArtist/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
      },
    });

    const getTracksByArtistLambda = new nodejs.NodejsFunction(this, "GetTracksByArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getTracksByArtist/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });

    const getTracksByAlbumLambda = new nodejs.NodejsFunction(this, "GetTracksByAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getTracksByAlbum/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
        ALBUM_CREATED_AT_INDEX: "AlbumCreatedAtIndex",
      },
    });

    const getSingleAlbumLambda = new nodejs.NodejsFunction(this, "GetSingleAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/getOne/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
      },
    });



    const getArtistsLambda = new nodejs.NodejsFunction(this, "GetArtistsLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/artists/getAll/handler.ts"),
      handler: "handler",
      environment: {
        ARTISTS_TABLE: artistsTable.tableName,
      },
    });



    const getContentLambda = new nodejs.NodejsFunction(this, "GetContentLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getContent/handler.ts"),
      handler: "handler",
      environment: {
        CONTENT_TABLE: contentTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
      },
    });

    const getStreamLambda = new nodejs.NodejsFunction(this, "GetStreamLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getStream/handler.ts"),
      handler: "handler",
      environment: {
        CONTENT_TABLE: contentTable.tableName,
        BUCKET_NAME: contentBucket.bucketName,
        LISTENING_HISTORY_TABLE: listeningHistoryTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
      },
    });


    const discoverGenresLambda = new nodejs.NodejsFunction(this, "DiscoverGenresLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/discover/getGenres/handler.ts"),
      handler: "handler",
      environment: { GENRES_TABLE: genresTable.tableName },
    });

    const discoverArtistsByGenreLambda = new nodejs.NodejsFunction(this, "DiscoverArtistsByGenreLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/discover/getArtistsByGenre/handler.ts"),
      handler: "handler",
      environment: {
        GENRES_TABLE: genresTable.tableName,
        ARTISTS_TABLE: artistsTable.tableName,
      },
    });

    const discoverAlbumsByGenreLambda = new nodejs.NodejsFunction(this, "DiscoverAlbumsByGenreLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/discover/getAlbumsByGenre/handler.ts"),
      handler: "handler",
      environment: {
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });



    const discoverTracksByArtistLambda = new nodejs.NodejsFunction(this, "DiscoverTracksByArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/discover/getTracksByArtist/handler.ts"),
      handler: "handler",
        environment: { 
            DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
         },
    });

    // update track
    const updateTrackLambda = new nodejs.NodejsFunction(this, "UpdateTrackLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/update/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });

    // delete track
    const deleteTrackLambda = new nodejs.NodejsFunction(this, "DeleteTrackLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/delete/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
        CONTENT_TABLE: contentTable.tableName,
        BUCKET_NAME: contentBucket.bucketName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });

    const createAlbumLambda = new nodejs.NodejsFunction(this, "CreateAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/create/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });

    const updateAlbumLambda = new nodejs.NodejsFunction(this, "UpdateAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/update/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });

    const deleteAlbumLambda = new nodejs.NodejsFunction(this, "DeleteAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/delete/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
        ALBUM_CREATED_AT_INDEX: "AlbumCreatedAtIndex",
      },
    });


    // IAM permissions
    contentBucket.grantPut(presignLambda);
    contentTable.grantWriteData(completeLambda);

    contentTable.grantReadData(getContentLambda);
    albumsTable.grantReadData(getAlbumsLambda);
    albumsTable.grantReadData(getSingleAlbumLambda);

    genresTable.grantReadData(discoverGenresLambda);
    genresTable.grantReadData(discoverArtistsByGenreLambda);
    genresTable.grantReadData(feedLambda);
    artistsTable.grantReadData(discoverArtistsByGenreLambda);

    artistsTable.grantReadData(getArtistsLambda);

    tracksTable.grantWriteData(completeLambda);

    tracksTable.grantReadData(getTracksLambda);
    tracksTable.grantReadData(getTracksByAlbumLambda);
    tracksTable.grantReadData(upsertRatingLambda);

    contentTable.grantReadData(getStreamLambda);
    contentBucket.grantRead(getStreamLambda);

    tracksTable.grantReadWriteData(updateTrackLambda);
    contentTable.grantReadData(getContentLambda);
    tracksTable.grantReadData(getContentLambda);

    tracksTable.grantReadWriteData(deleteTrackLambda);
    contentTable.grantReadWriteData(deleteTrackLambda);
    contentBucket.grantDelete(deleteTrackLambda);
    albumsTable.grantWriteData(createAlbumLambda);
    albumsTable.grantReadWriteData(updateAlbumLambda);
    albumsTable.grantReadWriteData(deleteAlbumLambda);
    tracksTable.grantReadWriteData(deleteAlbumLambda);
    subscriptionsTable.grantReadData(notificationsFanoutLambda);
    ratingsTable.grantReadData(getRatingLambda);
    ratingsTable.grantReadWriteData(upsertRatingLambda);
    ratingsTable.grantReadWriteData(deleteRatingLambda);
    transcriptionsTable.grantReadWriteData(completeLambda);
    transcriptionsTable.grantReadWriteData(transcriptionWorkflowPrepareLambda);
    transcriptionsTable.grantReadWriteData(transcriptionWorkflowCompleteLambda);
    transcriptionsTable.grantReadWriteData(transcriptionWorkflowHandleFailureLambda);
    transcriptionsTable.grantReadWriteData(getLyricsLambda);
    tracksTable.grantReadData(getLyricsLambda);
    contentTable.grantReadData(getLyricsLambda);
    contentTable.grantReadData(transcriptionWorkflowPrepareLambda);
    newContentTopic.grantPublish(completeLambda);
    emailNotificationsTopic.grantPublish(notificationsFanoutLambda);
    transcriptionRequestsQueue.grantSendMessages(completeLambda);
    transcriptionRequestsQueue.grantSendMessages(getLyricsLambda);
    transcriptionStateMachine.grantStartExecution(transcriptionStartLambda);

    // feed
    discoveryContentTable.grantReadData(discoverTracksByArtistLambda);
    discoveryContentTable.grantReadData(getTracksByArtistLambda);
    discoveryContentTable.grantReadData(feedLambda);
    discoveryContentTable.grantReadData(discoverAlbumsByGenreLambda);

    listeningHistoryTable.grantReadWriteData(getStreamLambda);
    listeningHistoryTable.grantReadData(feedLambda);

    ratingsTable.grantReadData(feedLambda);
    subscriptionsTable.grantReadData(feedLambda);

    discoveryContentTable.grantReadWriteData(completeLambda);
    discoveryContentTable.grantReadWriteData(updateTrackLambda);
    discoveryContentTable.grantReadWriteData(deleteTrackLambda);
    discoveryContentTable.grantReadWriteData(createAlbumLambda);
    discoveryContentTable.grantReadWriteData(updateAlbumLambda);
    discoveryContentTable.grantReadWriteData(deleteAlbumLambda);


    notificationsFanoutLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["cognito-idp:ListUsers"],
        resources: [userPool.userPoolArn],
      })
    );

    sendNotificationEmailLambda.addToRolePolicy(
      new iam.PolicyStatement({
        actions: ["ses:SendEmail", "ses:SendRawEmail"],
        resources: ["*"],
      })
    );

    notificationsFanoutLambda.addEventSource(
      new eventSources.SqsEventSource(newContentQueue, { batchSize: 10 })
    );
    sendNotificationEmailLambda.addEventSource(
      new eventSources.SqsEventSource(emailNotificationsQueue, { batchSize: 10 })
    );
    transcriptionStartLambda.addEventSource(
      new eventSources.SqsEventSource(transcriptionRequestsQueue, { batchSize: 1 })
    );

    tracksTable.addGlobalSecondaryIndex({
      indexName: "AlbumCreatedAtIndex",
      partitionKey: { name: "albumId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "createdAt", type: dynamodb.AttributeType.STRING },
    });

    ratingsTable.addGlobalSecondaryIndex({
      indexName: "UserRatingsIndex",
      partitionKey: { name: "userId", type: dynamodb.AttributeType.STRING },
      sortKey: { name: "updatedAt", type: dynamodb.AttributeType.STRING },
    });



    // /content
    const content = api.root.addResource("content");


    // POST /content/presign  (protected)
    const presign = content.addResource("presign");

    presign.addMethod("POST", new apigw.LambdaIntegration(presignLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // GET /content/tracks
    const tracks = content.addResource("tracks");
    tracks.addMethod("GET", new apigw.LambdaIntegration(getTracksLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // GET /content/albums
    const albums = content.addResource("albums");
    albums.addMethod("GET", new apigw.LambdaIntegration(getAlbumsLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // GET /content/{id}
    const contentById = content.addResource("{id}");
    contentById.addMethod("GET", new apigw.LambdaIntegration(getContentLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });


    // POST /content/complete (protected)
    const complete = content.addResource("complete");

    complete.addMethod("POST", new apigw.LambdaIntegration(completeLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // discover
    const discover = api.root.addResource("discover");

    const discoverGenres = discover.addResource("genres");
    discoverGenres.addMethod("GET", new apigw.LambdaIntegration(discoverGenresLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const discoverArtists = discover.addResource("artists");
    discoverArtists.addMethod("GET", new apigw.LambdaIntegration(discoverArtistsByGenreLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const discoverTracks = discover.addResource("tracks");
    discoverTracks.addMethod("GET", new apigw.LambdaIntegration(discoverTracksByArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const discoverAlbums = discover.addResource("albums");
    discoverAlbums.addMethod("GET", new apigw.LambdaIntegration(discoverAlbumsByGenreLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });


    const artists = api.root.addResource("artists");
    artists.addMethod("GET", new apigw.LambdaIntegration(getArtistsLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // stream
    const contentRating = contentById.addResource("rating");
    contentRating.addMethod("GET", new apigw.LambdaIntegration(getRatingLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });
    contentRating.addMethod("PUT", new apigw.LambdaIntegration(upsertRatingLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });
    contentRating.addMethod("DELETE", new apigw.LambdaIntegration(deleteRatingLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const contentLyrics = contentById.addResource("lyrics");
    contentLyrics.addMethod("GET", new apigw.LambdaIntegration(getLyricsLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const contentStream = contentById.addResource("stream");
    contentStream.addMethod("GET", new apigw.LambdaIntegration(getStreamLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // update track
    const adminTracks = admin.addResource("tracks");
    const adminTrackById = adminTracks.addResource("{id}");
    adminTrackById.addMethod("PUT", new apigw.LambdaIntegration(updateTrackLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // delete track
    adminTrackById.addMethod("DELETE", new apigw.LambdaIntegration(deleteTrackLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // update/delete albums
    const adminAlbums = admin.addResource("albums");
    adminAlbums.addMethod("POST", new apigw.LambdaIntegration(createAlbumLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });
    const adminAlbumById = adminAlbums.addResource("{id}");
    adminAlbumById.addMethod("PUT", new apigw.LambdaIntegration(updateAlbumLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });
    adminAlbumById.addMethod("DELETE", new apigw.LambdaIntegration(deleteAlbumLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const subscriptions = api.root.addResource("subscriptions");
    subscriptions.addMethod("POST", new apigw.LambdaIntegration(subscribeLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });
    subscriptions.addMethod("GET", new apigw.LambdaIntegration(getSubscriptionsLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });


    //ARTISTS
    const getSingleArtistLambda = new nodejs.NodejsFunction(this, "GetSingleArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/artists/getOne/handler.ts"),
      handler: "handler",
      environment: {
        ARTISTS_TABLE: artistsTable.tableName,
      },
    });

    artistsTable.grantReadData(getSingleArtistLambda);
    const artistIdPublic = artists.addResource("{artistId}");
    artistIdPublic.addMethod("GET", new apigw.LambdaIntegration(getSingleArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    albumsTable.grantReadData(getAlbumsByArtistLambda);
    tracksTable.grantReadData(getTracksByArtistLambda);


    const albumsRoot = api.root.addResource("albums");
    const albumById = albumsRoot.addResource("{albumId}");
    albumById.addMethod("GET", new apigw.LambdaIntegration(getSingleAlbumLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const albumsArtists = albumsRoot.addResource("artists");
    const albumsByArtistId = albumsArtists.addResource("{artistId}");
    albumsByArtistId.addMethod("GET", new apigw.LambdaIntegration(getAlbumsByArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const tracksRoot = api.root.addResource("tracks");
    const tracksAlbums = tracksRoot.addResource("albums");
    const tracksByAlbumId = tracksAlbums.addResource("{albumId}");
    tracksByAlbumId.addMethod("GET", new apigw.LambdaIntegration(getTracksByAlbumLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const tracksArtists = tracksRoot.addResource("artists");
    const tracksByArtistId = tracksArtists.addResource("{artistId}");
    tracksByArtistId.addMethod("GET", new apigw.LambdaIntegration(getTracksByArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });


    const createArtistLambda = new nodejs.NodejsFunction(this, "CreateArtistLambda", {
      entry: path.join(__dirname, "../lambda/artists/create/handler.ts"),
      environment: {
        ARTISTS_TABLE: artistsTable.tableName,
        GENRES_TABLE: genresTable.tableName,
      },
    });

    artistsTable.grantWriteData(createArtistLambda);
    genresTable.grantWriteData(createArtistLambda);

    const artistsResource = admin.addResource("artists");
    artistsResource.addMethod("POST", new apigw.LambdaIntegration(createArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    const artistIdResource = artistsResource.addResource("{artistId}");

    // update artist
    const updateArtistLambda = new nodejs.NodejsFunction(this, "UpdateArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/artists/update/handler.ts"),
      handler: "handler",
      environment: {
        ARTISTS_TABLE: artistsTable.tableName,
        GENRES_TABLE: genresTable.tableName,
      },
    });
    artistsTable.grantReadWriteData(updateArtistLambda);
    genresTable.grantReadWriteData(updateArtistLambda);
    artistIdResource.addMethod("PUT", new apigw.LambdaIntegration(updateArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // delete artist
    const deleteArtistLambda = new nodejs.NodejsFunction(
        this, "DeleteArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/artists/delete/handler.ts"),
      handler: "handler",
      environment: {
        ARTISTS_TABLE: artistsTable.tableName,
        GENRES_TABLE: genresTable.tableName,
        ALBUMS_TABLE: albumsTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
        CONTENT_TABLE: contentTable.tableName,
        SUBSCRIPTIONS_TABLE: subscriptionsTable.tableName,
        SUBSCRIPTIONS_CONTENT_INDEX: "ContentIndex",
        DISCOVERY_CONTENT_TABLE: discoveryContentTable.tableName,
      },
    });
    artistsTable.grantReadWriteData(deleteArtistLambda);
    genresTable.grantReadWriteData(deleteArtistLambda);
    albumsTable.grantReadWriteData(deleteArtistLambda);
    tracksTable.grantReadWriteData(deleteArtistLambda);
    contentTable.grantReadWriteData(deleteArtistLambda);
    subscriptionsTable.grantReadWriteData(deleteArtistLambda);
    discoveryContentTable.grantReadWriteData(deleteArtistLambda);
    artistIdResource.addMethod("DELETE", new apigw.LambdaIntegration(deleteArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // Central place for Lambda CORS origin configuration.
    for (const node of this.node.findAll()) {
      if (node instanceof lambda.Function) {
        node.addEnvironment("CORS_ALLOW_ORIGIN", primaryFrontendOrigin);
      }
    }

    new cdk.CfnOutput(this, "FrontendBucketName", {
      value: frontendBucket.bucketName,
      description: "S3 bucket hosting Angular static assets",
    });

    new cdk.CfnOutput(this, "FrontendUrl", {
      value: `https://${frontendDistribution.distributionDomainName}`,
      description: "CloudFront URL for frontend application",
    });
  }
}
