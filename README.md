This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Database seed

Set `MONGODB_URI` to a MongoDB connection string before starting the application.
In development, seed the example data with `POST /api/seed` (for example,
`curl -X POST http://localhost:3000/api/seed`). In production, configure
`SEED_API_KEY` and send it as a bearer token in the `Authorization` header.

The regulatory alerts are explicitly synthetic training records, not real
regulatory notices. Inventory alternatives share example ingredients and
strengths for matching demonstrations; confirm therapeutic equivalence and
product registration independently before any real-world use. The 50-row
Lahore inventory sample is in `public/sample_lahore_pharmacy_stock.csv`.

## Regulatory ingestion

Configure `OLOSTEP_API_KEY`, `GEMINI_API_KEY`, and `NEXT_PUBLIC_APP_URL` to use
the DRAP ingestion pipeline. `GEMINI_MODEL` optionally overrides the default
`gemini-3.5-flash-lite` model. `POST /api/ingest/sync` runs a manual DRAP sync;
`POST /api/monitors/register` registers the recurring Olostep monitor. In
production, both routes require `REGULATORY_INGEST_API_KEY` as a bearer token.
Configure `OLOSTEP_WEBHOOK_SECRET` in production to authenticate monitor
callbacks; the registration route adds it to the callback URL automatically.
Ingestion persists only alerts with a parsed publication date. A missing
`MONGODB_URI` or integration key is reported as an error rather than silently
skipping the run.

## Inventory audit and shortage radar

`POST /api/audit/inventory` accepts JSON (`{ "mode": "STORE_INVENTORY" |
"INCOMING_GRN", "rows": [...] }`), a `text/csv` body with `?mode=...`, or a
multipart CSV upload with `mode` and `file` fields. The CSV headers should
match the pharmacy inventory fields. In production, send the configured
`REGULATORY_INGEST_API_KEY` as a bearer token. Confirmed and probable matches
are persisted as flagged quarantine logs; possible matches are inspection and
expiry watches only.

`GET /api/intelligence/scorecard-and-radar` returns manufacturers ranked by
risk and current recalled-stock shortage opportunities with clean substitute
recommendations; it uses the same production bearer-key requirement.
Substitute ranking uses manufacturer reliability first and retail margin
second; missing manufacturer scores receive a neutral default.

## Marketplace sentinel

`POST /api/sentinel/scan` submits product search pages for active unregistered,
spurious, and critical batch-recall alerts to Olostep and stores classified
observations in `MarketplaceHit`. The route uses the configured
`REGULATORY_INGEST_API_KEY` bearer token in production. For local demos/tests,
`MARKETPLACE_SENTINEL_USE_SAMPLE=true` enables clearly marked deterministic
sample observations when Olostep is rate-limited, unconfigured, or returns no
extractable listings; never enable this for production evidence collection.

Download the DRAP Field-Force & Platform Trust-and-Safety Evidence Pack from
`GET /api/sentinel/evidence-pack` (PDF) or add `?format=json`. Both require the
same production bearer token. Match tiers are screening signals only and do
not establish product authenticity, a violation, or seller intent.

## Recall documents and staff acknowledgment

`POST /api/documents/debit-note` accepts `{ "ids": [...] }`, `{ "storeId":
"..." }`, or both to download a supplier debit note and red quarantine tag.
`GET /api/documents/inspector-certificate` downloads the current operational
recall due-diligence certificate. These document routes require the
`REGULATORY_INGEST_API_KEY` bearer token in production.

`POST /api/alerts/whatsapp` with `{ "id": "<quarantine-record-id>" }` returns a
bilingual counter-staff message and `wa.me` share URL. `POST
/api/quarantine/{id}/acknowledge` accepts `{ "acknowledgedBy": "Staff name" }`
and records the acknowledgment. The current schema does not authenticate staff
identity; the response explicitly marks acknowledgments as unverified. Protect
the public acknowledgment flow with staff authentication before relying on it
as verified evidence.

## Web dashboard

The App Router UI provides inventory/GRN audit, regulatory feed, marketplace
screening, manufacturer risk and shortage radar tabs, plus the mobile staff
acknowledgment flow at `/acknowledge/{quarantineId}`. Dashboard summary data is
loaded from MongoDB through `GET /api/dashboard`; action errors are surfaced
in the interface.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
