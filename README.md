# daymark frontend

React + Vite client for the To-Do API.

## Local development

1. Copy `.env.example` to `.env`. The default API URL is `http://localhost:5000`.
2. In `todo-api/.env`, allow the Vite origin:

   ```env
   FRONTEND_ORIGINS=http://localhost:5173
   ```

3. Start the API and its configured PostgreSQL database from `todo-api`.
4. In this directory, run:

   ```sh
   npm install
   npm run dev
   ```

Vite uses port `5173` and will stop rather than silently switching ports, so the configured API origin stays accurate.

The access token is kept in memory. Refresh uses the API's HttpOnly cookie; the client does not store refresh or access tokens in local storage.

Public signup creates a regular `user` account and signs it in. Add rate limiting and any required verification before exposing public registration to the internet.

## Checks

```sh
npm run lint
npm run build
```
