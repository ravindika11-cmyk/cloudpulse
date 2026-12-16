# From source to deployment

Open `frontend/index.html` directly for the local preview. Classic scripts share a browser scope. Keep their load order intact.

1. `app.js` defines page state and UI helpers.
2. `auth.js` handles Cognito requests, session state and routing.
3. `monitors.js` connects the monitor form to the private API.
4. `dashboard.js` initializes the interface, renders history and starts the app.

## Packaging

`scripts/build.py` resolves paths from the repository root. It inlines linked stylesheets and scripts in document order and compresses the HTML. Keep the existing link and script tag patterns when adding assets.

CloudFormation loads a single Python file through Lambda's inline ZipFile property. The build replaces simple relative imports in `backend/app.py` with the contents of the matching sibling modules. Keep those modules independent and avoid duplicate global names.

The build checks Python syntax and template size before writing `infrastructure/cloudpulse.json`. Use that file for CloudFormation updates. The GitHub Pages branch hosts the separate example site and is independent of this build.

## Verification

The Python tests execute the generated Lambda with simulated AWS services. The Node test loads browser scripts in document order using a simulated DOM and network responses. After deployment, check the sign-in flow, account isolation and scheduled measurements in a browser.
