# beanies.family

An awesome (in my opinion) family finance and life planner. Helps you track your family finances, share them with your life partner(s), stay on top of all your family plans, and everything in between, all without giving up your precious data to some random corporation. It all stays with you.

To learn more about beanies and why it exists, visit [beanies.family/home](https://beanies.family/home).

## Run it locally

You'll need [Node.js](https://nodejs.org/) v20+ and npm.

```bash
git clone https://github.com/gparker97/beanies-family.git
cd beanies-family
npm install
npm run dev
```

Open `http://localhost:5173` in your browser and you're good to go (to store data files locally).

Your data stays on your machine in the browser's IndexedDB or (if you set it up) on your personal cloud provider (i.e. google drive).

## Build for production

```bash
npm run build
npm run preview
```

## Run tests

```bash
npm run test:run        # unit tests (Vitest)
npm run test:e2e        # end-to-end tests (Playwright)
```

For E2E tests, you may need to install Playwright browsers first: `npx playwright install`.

## Self-hosting

beanies.family is open source and self-hostable. A vanilla clone gives you a fully functional offline app with manual `.beanpod` export/import. Some cloud-dependent features (Google Drive sync, magic-link invites, Slack telemetry, analytics) require additional setup — your own Google OAuth client and a few env vars.

See [`docs/SELF_HOSTING.md`](./docs/SELF_HOSTING.md) for the full env-var reference and provisioning steps.

## Cloud version

If you don't want to deal with running it yourself, create a family account at [beanies.family](https://beanies.family). Your data is fully encrypted and stays in your personal storage — we don't have a database with your stuff in it.

## License

beanies.family is open source under AGPL-3.0 with the Commons Clause: you can run it, fork it and self-host it, but you may not sell it. See [LICENSE](./LICENSE) and [TRADEMARK.md](./TRADEMARK.md) for the details.

<img width="192" height="192" alt="beanies.family" src="https://github.com/user-attachments/assets/c6b6fd45-cc71-4feb-9c7d-3fb41c42a4a3" />

*Every bean counts.*
