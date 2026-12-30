# Job Application Autofill

Chrome / Edge / Brave extension that remembers your CV and previously filled job-application answers, then fills matching empty fields when you click **Fill this page**.

All data stays in the browser. There is no API key and no server.

## Load the extension

1. Open `chrome://extensions` (or `edge://extensions`).
2. Turn on **Developer mode**.
3. Click **Load unpacked**.
4. Select this folder: `browser extension`.
5. Pin **Job Application Autofill**.

## First-time setup

1. Right-click the extension icon and choose **Options**, or click **Open knowledge base** in the popup.
2. Upload your CV PDF, review the extracted profile, and click **Save profile**. You can also type the profile fields yourself.
3. Open a job application and fill any extra questions.
4. On the next application, click **Fill this page**.

The sample form in [`test/sample-application.html`](test/sample-application.html) is useful for a dry run. Serve the folder over HTTP so the content script can run:

```powershell
npx --yes serve -l 8765
```

Then open `http://localhost:8765/test/sample-application.html`.

## What it does

- Stores a profile from your CV: name, email, phone, location, links, summary, skills, experience, education.
- Learns custom answers such as notice period or "Why do you want this role?".
- Matches different labels for the same fact, for example **Given name** and **First name**.
- Fills only empty fields and never submits the form.
- Skips passwords, OTP, payment, and other sensitive fields.

## Limits

Standard HTML forms and many React application pages can be filled. Custom widgets, especially some Workday dropdowns, and resume file uploads are not filled automatically.
