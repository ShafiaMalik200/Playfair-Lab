# Playfair Lab — original frontend + backend

This package contains the exported Playfair Lab frontend with its original visual design, CSS, cipher logic and motion file. The Save to practice / Saved practice data calls are connected to a new Express + MongoDB backend.

## Folder structure

- `frontend/` — original `index.html`, `site.css`, `site.js`, `motion.js`.
- `backend/` — Express API, Mongoose model and route handlers.

The frontend's visual HTML and CSS are preserved. Its JavaScript is updated only to:
- send saved practice records to the API,
- retrieve saved practice history,
- load a saved run into the Lab,
- retain the existing copy-result control.

## 1. Configure MongoDB Atlas

1. Open `backend/`.
2. Copy `.env.example` and rename the copy to `.env`.
3. Open `.env` and replace the `MONGO_URI` placeholder with your MongoDB Atlas connection string.
4. Keep the `FRONTEND_ORIGIN` line as-is for Live Server on port 5500/5501. If Live Server uses another port, add that exact origin to the comma-separated list.
5. Do not share `.env` or your database password.

## 2. Start the backend

Open a VS Code terminal at the project root and run:

```powershell
cd backend
npm install
npm run dev
```

Expected output:

```text
MongoDB connected.
Playfair Lab API listening on port 5000
```

Test the API by opening:

`http://localhost:5000/api/health`

Expected JSON includes `"success": true` and `"database": "connected"`.

## 3. Open the frontend

Keep the backend terminal running. In VS Code Explorer, right-click `frontend/index.html` and choose **Open with Live Server**.

The frontend defaults to:

`http://localhost:5000/api`

## Features

- Save practice runs to MongoDB.
- Load saved practice history.
- Load a saved run back into the Lab.
- Copy a saved result.
- Delete records through the API (the original UI is kept unchanged; no new delete button is added).

There is no application-level total record cap. MongoDB storage is limited by the capacity of your Atlas cluster. The current Saved practice screen requests the latest 1,000 records; older records remain in the database.

## Important deployment note

This version is suitable for local development and controlled demos. It does not include user accounts or per-user ownership: anyone who can reach the API can read the shared practice history and may call the delete endpoint. Before public deployment, add authentication and per-user access control, then set `FRONTEND_ORIGIN` to the exact deployed website origin.
