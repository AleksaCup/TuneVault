import * as cdk from "aws-cdk-lib";
import { Construct } from "constructs";
import * as lambda from "aws-cdk-lib/aws-lambda";
import * as apigw from "aws-cdk-lib/aws-apigateway";

export class InfraStack extends cdk.Stack {
  constructor(scope: Construct, id: string, props?: cdk.StackProps) {
    super(scope, id, props);

    // Lambda function
    const healthLambda = new lambda.Function(this, "HealthLambda", {
      runtime: lambda.Runtime.NODEJS_18_X,
      handler: "health/health.handler",
      code: lambda.Code.fromAsset("lambda"),
    });

    // API Gateway
    const api = new apigw.RestApi(this, "TuneVaultApi", {
      restApiName: "TuneVault API",
    });

    const health = api.root.addResource("health");
    health.addMethod("GET", new apigw.LambdaIntegration(healthLambda));
  }
}