import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as nodejs from "aws-cdk-lib/aws-lambda-nodejs";
import * as apigw from "aws-cdk-lib/aws-apigateway";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as iam from "aws-cdk-lib/aws-iam";
import * as sns from "aws-cdk-lib/aws-sns";
import * as snsSubscriptions from "aws-cdk-lib/aws-sns-subscriptions";
import * as sqs from "aws-cdk-lib/aws-sqs";
import * as eventSources from "aws-cdk-lib/aws-lambda-event-sources";
import * as path from "path";
import {RemovalPolicy} from "aws-cdk-lib";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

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
        callbackUrls: [
          "http://localhost:4200",
          "http://localhost:4200/login",
        ],
        logoutUrls: [
          "http://localhost:4200",
        ],
      },
    });

    const allowedOrigins = ["http://localhost:4200"];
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
      "Access-Control-Allow-Origin": "'http://localhost:4200'",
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

    // Feed
    const feedLambda = new nodejs.NodejsFunction(this, "FeedLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/feed/handler.ts"),
      handler: "handler",
    });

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

    // private
    const feed = api.root.addResource("feed");
    feed.addMethod("GET", new apigw.LambdaIntegration(feedLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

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
          allowedMethods: [s3.HttpMethods.PUT],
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
      },
    });

    const getTracksByAlbumLambda = new nodejs.NodejsFunction(this, "GetTracksByAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/get/getTracksByAlbum/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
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
      },
    });


    const discoverTracksByArtistLambda = new nodejs.NodejsFunction(this, "DiscoverTracksByArtistLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/discover/getTracksByArtist/handler.ts"),
      handler: "handler",
        environment: { TRACKS_TABLE: tracksTable.tableName },
    });

    // update track
    const updateTrackLambda = new nodejs.NodejsFunction(this, "UpdateTrackLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/content/update/handler.ts"),
      handler: "handler",
      environment: {
        TRACKS_TABLE: tracksTable.tableName,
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
      },
    });

    const createAlbumLambda = new nodejs.NodejsFunction(this, "CreateAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/create/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
      },
    });

    const updateAlbumLambda = new nodejs.NodejsFunction(this, "UpdateAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/update/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
      },
    });

    const deleteAlbumLambda = new nodejs.NodejsFunction(this, "DeleteAlbumLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      entry: path.join(__dirname, "../lambda/albums/delete/handler.ts"),
      handler: "handler",
      environment: {
        ALBUMS_TABLE: albumsTable.tableName,
        TRACKS_TABLE: tracksTable.tableName,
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
    tracksTable.grantReadData(discoverTracksByArtistLambda);

    artistsTable.grantReadData(getArtistsLambda);

    tracksTable.grantWriteData(completeLambda);

    tracksTable.grantReadData(getTracksLambda);
    tracksTable.grantReadData(getTracksByAlbumLambda);

    contentTable.grantReadData(getStreamLambda);
    contentBucket.grantRead(getStreamLambda);

    tracksTable.grantWriteData(updateTrackLambda);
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
    newContentTopic.grantPublish(completeLambda);
    emailNotificationsTopic.grantPublish(notificationsFanoutLambda);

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


    const artists = api.root.addResource("artists");
    artists.addMethod("GET", new apigw.LambdaIntegration(getArtistsLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // stream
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


    // GET /content -> list (contentTable.grantReadData)
    // GET /content/{id} -> detail
    // GET /content/{id}/stream -> presigned GET
    // DELETE /content/{id} -> delete S3 + DDB



    //==========Artists=================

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
      },
    });
    artistsTable.grantReadWriteData(deleteArtistLambda);
    genresTable.grantReadWriteData(deleteArtistLambda);
    artistIdResource.addMethod("DELETE", new apigw.LambdaIntegration(deleteArtistLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

  }
}
