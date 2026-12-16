# CloudPulse

CloudPulse checks websites every five minutes and charts how quickly they respond. Visitors can see the health of CloudPulse itself. Signed-in users can track up to two sites they control in a personal dashboard.

**AWS serverless application** · Python 3.13 · HTML, CSS and JavaScript · [MIT license](LICENSE)

## Try it locally

Open [frontend/index.html](frontend/index.html) from a local copy of the repository. Switch between light and dark themes, explore the response time chart, or select **Sign in** or **Register** in the header. The local preview uses sample data and fixed credentials. It makes no AWS account changes.

## How it works

```mermaid
flowchart TD
    Browser["Browser"] -->|Sign in| Auth["Amazon Cognito"]
    Browser -->|HTTP requests| API["API Gateway"]
    API -->|Invoke| Function["AWS Lambda"]
    Timer["Amazon EventBridge"] -->|Every 5 minutes| Function
    Function -->|HTTPS checks| Sites["CloudPulse and verified sites"]
    Function -->|Public check results| History["DynamoDB · History"]
    Function -->|Private monitors and results| Profiles["DynamoDB · Profiles"]
```

API Gateway validates the Cognito access token on `GET /me` and `POST /me`. Lambda uses the verified user ID to load the corresponding profile. Guests see results for `/` and `/health` through `/history`. An empty personal dashboard stays empty until the user adds a monitor.

### Monitor a website

1. Sign in to a deployed CloudPulse instance and select **Add Monitor**.
2. Enter a name and a direct HTTPS directory URL, such as `https://your-name.github.io/project/`. Supported hosts include GitHub Pages, Netlify, Vercel and Cloudflare Pages on their default subdomains. Redirects are rejected.
3. Download the verification file and publish it unchanged beside the site's index page. Select **Verify** and keep the file available for future checks when resuming.
4. After the next scheduled check, refresh the dashboard. Use **Pause**, **Edit** or **Delete** to manage the monitor. Changing the URL requires fresh verification. Deleting a monitor removes its stored samples.

The dashboard shows up to 36 rounds, roughly three hours at the scheduled interval. Availability summarizes recorded checks. For example, 100% after one successful check says nothing about the previous day. Personal charts use complete rounds across active monitors.

## Development

The [architecture notes](docs/architecture/README.md) explain how the build creates a single deployment file. GitHub Actions runs the build and tests on pull requests and pushes to `develop` and `main`. It has read-only repository permissions and does not deploy to AWS.

| File | Purpose |
| --- | --- |
| [frontend/index.html](frontend/index.html) | Dashboard, authentication screens and local preview |
| [frontend/css](frontend/css) and [frontend/js](frontend/js) | Styles, shared state, sign-in, monitor controls and charts |
| [backend/auth.py](backend/auth.py) | Extract the account ID from gateway-verified claims |
| [backend/monitoring.py](backend/monitoring.py) | HTTP checks and verification file requests |
| [backend/app.py](backend/app.py) | API routing, monitor management and scheduled jobs |
| [scripts/build.py](scripts/build.py) | Packages the dashboard and Lambda code into a CloudFormation template |
| [infrastructure/cloudpulse.json](infrastructure/cloudpulse.json) | Generated deployment template |
| [tests/test_app.py](tests/test_app.py) | Unit tests with simulated AWS and HTTP calls |

From the repository root, run the following with Python 3.13 and Node.js 22. On Windows, you can use `py` in place of `python`.

```sh
python scripts/build.py
python -m unittest discover -s tests -v
node tests/dashboard.cjs
```

After editing the dashboard or Lambda source, commit the regenerated template alongside the source changes. The tests cover public history, account separation, verification, monitor management and invalid inputs. Test the deployed sign-in and scheduling flows separately.

## Deploy with AWS CloudFormation

Deployment enables public registration, email verification and recurring AWS usage. Review the template, account quotas and credit balance before deploying.

1. In the chosen AWS region, create a CloudFormation stack and upload `infrastructure/cloudpulse.json`. For an existing stack, choose **Update** and **Replace existing template**.
2. Review the IAM role and proposed resource changes. The Lambda role reads and writes both tables and scans profiles. Acknowledge IAM creation if appropriate and submit.
3. Wait for `CREATE_COMPLETE` or `UPDATE_COMPLETE`. Open **Outputs → DashboardURL** in a private browser window. Check that `/health` returns `OK` and the dashboard timestamp advances after a scheduled round.
4. Register with an email you control and complete verification in the same tab. Add a monitor, check its first result and confirm that a second account cannot see it.

The deployed forms send credentials directly to the regional Cognito API over HTTPS. The app stores the access token in tab session storage. Signing out clears it for that tab. Sign in again when it expires. Password recovery uses an email code.

**Cleanup** — Deleting the stack stops scheduled checks and removes accounts and monitoring data. Save anything you need first. Review the template upload bucket separately.

## Limitations

This prototype scans profiles in batches and shares infrastructure with the public endpoints it monitors. An outage or heavy load can cause missing rounds. A check already in progress may finish after a pause. Email quotas may limit registration. Priorities for a larger deployment include registration limits, abuse controls, alerts and a queue to distribute checks.

