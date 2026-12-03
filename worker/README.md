# Reconciliation service

An [OpenRefine reconciliation service](https://reconciliation-api.github.io/specs/0.2/) for OpenSpeaks Archives. It matches names to OSA IDs for items, sessions, collections, word lists, people and languages. It runs as a Cloudflare Worker at `https://archives.theofdn.org/reconcile`, and reads `data/names.json` from the live site. The matching comes from the Registry of Type Design service.

## Use it in OpenRefine

1. Open a column's menu and choose **Reconcile > Start reconciling**.
2. Choose **Add standard service** and enter `https://archives.theofdn.org/reconcile`.
3. Pick a type, or reconcile against no type.

An OSA ID or its ARK in a cell matches too.

## Run it here

```
cd worker
npm install
npx wrangler dev
curl "http://localhost:8787/reconcile?query=Rongpo&type=collection"
```

## Deploy

A push to `worker/` deploys it through `.github/workflows/deploy-worker.yml`. The repo needs the `CLOUDFLARE_API_TOKEN` secret and the `CLOUDFLARE_ACCOUNT_ID` variable.
