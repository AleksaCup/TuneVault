import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as apigw from "aws-cdk-lib/aws-apigateway";
import * as cognito from "aws-cdk-lib/aws-cognito";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const userPool = new cognito.UserPool(this, "TuneVaultUserPool", {
      userPoolName: "TuneVaultUserPool",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
    });

    //app client
    new cognito.UserPoolClient(this, "TuneVaultClient", {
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
          cognito.OAuthScope.PHONE,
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
    const healthLambda = new lambda.Function(this, "HealthLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "handler.handler",
      code: lambda.Code.fromAsset("lambda/health"),
    });

    // Feed
    const feedLambda = new lambda.Function(this, "FeedLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "handler.handler",
      code: lambda.Code.fromAsset("lambda/feed"),
    });

    // Admin
    const adminLambda = new lambda.Function(this, "AdminLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "handler.handler",
      code: lambda.Code.fromAsset("lambda/admin"),
    });

    // public
    const health = api.root.addResource("health");
    health.addMethod("GET", new apigw.LambdaIntegration(healthLambda));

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
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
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

    // Content table (metapodaci trackova + S3 link)
    const contentTable = new dynamodb.Table(this, "ContentTable", {
      partitionKey: { name: "contentId", type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: cdk.RemovalPolicy.DESTROY,
    });


    const presignLambda = new lambda.Function(this, "PresignUploadLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "handler.handler",
      code: lambda.Code.fromAsset("lambda/content/presign"),
      environment: {
        BUCKET_NAME: contentBucket.bucketName,
      },
    });

    const completeLambda = new lambda.Function(this, "CompleteUploadLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "handler.handler",
      code: lambda.Code.fromAsset("lambda/content/complete"),
      environment: {
        CONTENT_TABLE: contentTable.tableName,
        BUCKET_NAME: contentBucket.bucketName,
      },
    });

    // IAM permissions
    contentBucket.grantPut(presignLambda);
    contentTable.grantWriteData(completeLambda);

    // /content
    const content = api.root.addResource("content");


    // POST /content/presign  (protected)
    const presign = content.addResource("presign");

    presign.addMethod("POST", new apigw.LambdaIntegration(presignLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // POST /content/complete (protected)
    const complete = content.addResource("complete");

    complete.addMethod("POST", new apigw.LambdaIntegration(completeLambda), {
      authorizer: cognitoAuthorizer,
      authorizationType: apigw.AuthorizationType.COGNITO,
    });

    // GET /content -> list (contentTable.grantReadData)
    // GET /content/{id} -> detail
    // GET /content/{id}/stream -> presigned GET
    // DELETE /content/{id} -> delete S3 + DDB
  }
}
