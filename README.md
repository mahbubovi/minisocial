# MiniSocial (HTML/CSS/JS + Express + MongoDB)

Collections: users, posts, comments, follows.

## Run locally
1. `cd server`, `npm install`, copy `.env.example` to `.env`, fill it, `npm run dev`
2. In a second terminal: `cd client`, `npx serve -l 5174`, open http://localhost:5174

## Deploy on Vercel (two projects, one repo)
1. Backend: Root Directory `server`, preset Other. Add `MONGODB_URI`, `JWT_SECRET`. Allow 0.0.0.0/0 in Atlas Network Access.
2. Frontend: Root Directory `client`, preset Other, no build command. First set `PRODUCTION_API` in `client/config.js` to the backend URL and push.
3. Add `CLIENT_URL` = frontend URL to the backend and redeploy it.
