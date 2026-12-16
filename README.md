# CloudPulse

A serverless dashboard with public system checks and private, user-managed monitors.
Open index.html directly for a local simulation. Select Sign in or Register in the sidebar, or open index.html#login or index.html#register. The local forms use fixed sample details and never submit credentials.

## Deploy
1. Review cloudpulse.json and your account's service eligibility and credit balance. Deployment enables public registration, email verification and recurring AWS usage. Check costs and quotas before sharing.
2. In CloudFormation (for example, Singapore), create a stack with new resources. Choose an existing template and upload cloudpulse.json. For an existing CloudPulse stack choose Update and replace the template.
3. Review the stack and IAM role. The Lambda role reads and writes both tables and scans profiles. Acknowledge IAM creation if acceptable. Submit and wait for CREATE_COMPLETE or UPDATE_COMPLETE.
4. Open Outputs → DashboardURL in a private window. Check /health and /history. After the first five-minute cycle verify the timestamp advances. Only submit a tested root URL.
5. Register using an email you control and finish verification in the same tab. Sign in again when your access token expires. Cognito handles passwords. Custom forms send credentials directly to the regional Cognito API over HTTPS. Only the access token is kept in tab session storage. Signing out clears this tab. Forgot password uses a reset code sent by email.
6. Under Monitors add a site, download the verification file, publish it unchanged in the selected directory, then click Verify. Keep the file for resume. The next scheduled round should show results. Test pause, resume, edit, and deletion. Verify with a second account that the first account's sites are absent.
7. When finished, delete the stack to stop checks. This also removes accounts and data. Review any template upload bucket separately.

## Limits
Each account supports two HTTPS directories on github.io, netlify.app, pages.dev or vercel.app. Use a direct URL with no redirects. Changing the URL requires fresh proof. Pausing stops subsequent rounds. Removing a site clears its stored samples. A check already in progress may complete. Guests see public system checks. Signed-in users only see their own monitors. Empty, pending and paused dashboards never fall back to public history. Personal charts compare complete rounds across currently active sites.

EventBridge invokes Lambda every five minutes. DynamoDB keeps up to 36 private rounds per account. API Gateway validates access tokens for GET and POST /me. Lambda uses the verified subject to select the profile. No local preview data is uploaded.

This event prototype scans profiles in batches and shares infrastructure with the public health targets. It can miss rounds during an outage or under high load. Before wider use, add abuse controls, registration limits, alerts and a queue for distributing work. AWS email quotas can limit signup.

## Develop
Run `py build.py` after changes to index.html or app.py. Run `py -m unittest -v` to test the generated Lambda with simulated AWS and HTTP calls. Commit the regenerated cloudpulse.json with the sources. The previous monitors.json workflow is retired.
