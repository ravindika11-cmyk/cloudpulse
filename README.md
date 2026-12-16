# CloudPulse
Open index.html directly for sample data. No installation required.

## Deploy in AWS
1. Confirm your Free plan and service eligibility. This creates a public HTTPS site and recurring usage. Paid accounts can incur charges. Review the template before deployment.
2. Open CloudFormation in one region such as Singapore. Choose Create stack, With new resources (standard), Choose an existing template, Upload a template file. Select cloudpulse.json only.
3. Name the stack CloudPulse. Keep default options. Review the IAM acknowledgement. The Lambda role can query and write only the new history table. Acknowledge if acceptable and submit.
4. Wait for CREATE_COMPLETE. Open Outputs and copy DashboardURL. If creation fails, inspect Events for the first CREATE_FAILED reason. Do not upgrade your plan just to clear a deployment error.
5. Test the URL in a private window. Append health to see OK and history to see JSON. Wait 5–10 minutes for samples and refresh. Verify the timestamp advances after another interval. Submit the root URL only after verifying it.
6. After judging, delete the stack to stop checks and remove the dashboard and history. Keep the stack running while the judges need access.

## How it works
An EventBridge rule invokes Python Lambda every five minutes. It checks the dashboard and health routes of its own API Gateway HTTP API for HTTP 200 and a nonempty response. DynamoDB stores results with a one-day expiry target. The public dashboard reads the last 36 rounds. No personal data or user-entered URLs are collected. The probe shares infrastructure with the site, so a complete outage may leave gaps. Missing checks do not count as failures. This is a demo, not independent outage detection.

## Edit
Edit app.py or index.html, run py build.py on Windows, then update the existing stack with the regenerated cloudpulse.json.

## Local checks
Run `py -m unittest -v` after building. Tests use simulated HTTP responses and DynamoDB. No credentials are needed.
Open `index.html` by double-clicking for demo mode. Use the AWS URL for real measurements.
