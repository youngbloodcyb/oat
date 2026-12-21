import { Signer } from "@aws-sdk/rds-signer";
import { awsCredentialsProvider } from "@vercel/oidc-aws-credentials-provider";

// Keep IAM available during the cutover. Each new connection needs a fresh token.
export function auroraToken() {
  const { PGHOST, PGUSER, PGPORT, AWS_REGION, AWS_ROLE_ARN } = process.env;
  if (!PGHOST || !PGUSER || !AWS_REGION || !AWS_ROLE_ARN) {
    throw new Error("Set DATABASE_URL or configure Aurora IAM credentials");
  }
  return new Signer({
    hostname: PGHOST,
    port: Number(PGPORT ?? 5432),
    username: PGUSER,
    region: AWS_REGION,
    credentials: awsCredentialsProvider({
      roleArn: AWS_ROLE_ARN,
      clientConfig: { region: AWS_REGION },
    }),
  }).getAuthToken();
}
