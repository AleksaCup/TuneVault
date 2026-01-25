import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as apigw from "aws-cdk-lib/aws-apigateway";
import * as cognito from "aws-cdk-lib/aws-cognito";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    const userPool = new cognito.UserPool(this, "TuneVaultUserPool", {
      userPoolName: "TuneVaultUserPool",
      selfSignUpEnabled: true,
      signInAliases: { email: true },
    });

    // App client
    new cognito.UserPoolClient(this, "TuneVaultClient", {
      userPool,
      authFlows: {
        userPassword: true,
        userSrp: true,
      },
    });

    const api = new apigw.RestApi(this, "TuneVaultApi", {
      restApiName: "TuneVault API",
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
      handler: "health/health.handler",
      code: lambda.Code.fromAsset("lambda"),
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

    //public
    const health = api.root.addResource("health");
    health.addMethod("GET", new apigw.LambdaIntegration(healthLambda));

    //private
    const feed = api.root.addResource("feed");
    feed.addMethod(
      "GET",
      new apigw.LambdaIntegration(feedLambda),
      {
        authorizer: cognitoAuthorizer,
        authorizationType: apigw.AuthorizationType.COGNITO,
      }
    );

    //admin only
    const admin = api.root.addResource("admin");
    admin.addMethod(
      "GET",
      new apigw.LambdaIntegration(adminLambda),
      {
        authorizer: cognitoAuthorizer,
        authorizationType: apigw.AuthorizationType.COGNITO,
      }
    );
  }
}
