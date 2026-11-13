# Arivage · Stock & Ventes

Accounts:
- **youssef**: supplier (admin). Stock, prices €/DT, sales to resellers or other clients, a read-only follow-up of each reseller, and "Ajouter un revendeur" to create reseller accounts.
- **resellers** (first one: **aziz**): each one's stock is Youssef's sales to him (cost = Youssef's sale price) plus his own purchases from other suppliers. He sets his own sale prices and records his sales. Each reseller sees only his own data.

Needs Node.js 22.9 or newer. Data: Postgres (Google Cloud SQL, in the Firebase project) online; locally, PGlite (a real Postgres inside Node, no install).

## Local

```
npm install
cp .env.example .env      # then set ADMIN_PASSWORD and RESELLER_PASSWORD (10+ characters)
npm run dev               # http://localhost:5173
npm test
```

The passwords in `.env` are only used to create the accounts on the first start.
Change a password later with `npm run set-password -- aziz <new password>`.
Local data lives in `server/data/pg/` (PGlite). The old SQLite file `server/data/stock.db` was copied there with `npm run migrate-sqlite`.

## Online: Cloud Run + Cloud SQL (Firebase project)

One-time setup, with the [gcloud CLI](https://cloud.google.com/sdk/docs/install). The Firebase project must be on the **Blaze** plan.
Replace `PROJECT` (Firebase project ID) and `DBPASS` (letters and digits only, 20+, it goes in a URL).

```
gcloud auth login
gcloud config set project PROJECT
gcloud services enable run.googleapis.com sqladmin.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com

# 1. The database (about 9 $/month), in Belgium, daily backups
gcloud sql instances create arivage-db --database-version=POSTGRES_16 --edition=ENTERPRISE --tier=db-f1-micro --region=europe-west1 --storage-size=10 --backup-start-time=03:00
gcloud sql databases create arivage --instance=arivage-db
gcloud sql users create arivage --instance=arivage-db --password=DBPASS

# 2. Copy the current data into it (once). Terminal 1: the Cloud SQL Auth Proxy (https://cloud.google.com/sql/docs/postgres/sql-proxy)
gcloud auth application-default login
cloud-sql-proxy PROJECT:europe-west1:arivage-db
#    Terminal 2 (PowerShell):
$env:DATABASE_URL="postgresql://arivage:DBPASS@127.0.0.1:5432/arivage"; npm run migrate-sqlite; Remove-Item Env:DATABASE_URL

# 3. The connection string as a secret, readable by Cloud Run (PROJECT_NUMBER: gcloud projects describe PROJECT --format="value(projectNumber)")
"postgresql://arivage:DBPASS@/arivage?host=/cloudsql/PROJECT:europe-west1:arivage-db" | gcloud secrets create DATABASE_URL --data-file=-
gcloud secrets add-iam-policy-binding DATABASE_URL --member=serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com --role=roles/secretmanager.secretAccessor
gcloud projects add-iam-policy-binding PROJECT --member=serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com --role=roles/cloudsql.client
```

Deploy (again after every change). It prints the public HTTPS link to give to the client:

```
gcloud run deploy arivage --source . --region=europe-west1 --allow-unauthenticated --max-instances=1 --add-cloudsql-instances=PROJECT:europe-west1:arivage-db --set-env-vars=NODE_ENV=production --set-secrets=DATABASE_URL=DATABASE_URL:latest
```

- `--max-instances=1`: the login lockout (5 attempts) is kept in memory, per instance.
- The server refuses to start in production without `DATABASE_URL`, so data never lands on Cloud Run's temporary disk.
- `.env`, `server/data/` and `node_modules` are not uploaded (`.gitignore`).
- Google sign-in: add the run.app link to the OAuth client's authorized JavaScript origins, and pass `GOOGLE_CLIENT_ID` in `--set-env-vars`.
- Backups: Cloud SQL keeps 7 daily backups; restore in the console (SQL > arivage-db > Backups).
