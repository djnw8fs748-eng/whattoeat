# Recipe Catalogue — Docker image

A recipe browser and weekly meal planner, built with React and the [Atlassian Design System](https://atlassian.design/), packaged as a Docker image that GitHub builds automatically whenever you push a change.

Repo: https://github.com/djnw8fs748-eng/whattoeat

## How the pieces fit together

- **`src/`** — the app itself, written in React + TypeScript using Atlassian's components (`@atlaskit/...`) and design tokens:
  - `src/App.tsx` — holds all the app's state (filters, plan, ratings…) and lays out the page.
  - `src/components/` — one file per part of the screen (recipe card, filter bar, detail panel, meal plan, shopping list…).
  - `src/lib/` — the logic with no visuals: recipe filtering and scaling (`recipes.ts`), the shopping list (`shopping.ts`), and calls to the API (`api.ts`).
  - `src/styles.css` — layout styles. Every colour, space and shadow is an Atlassian token (`var(--ds-…)`), so light and dark mode come for free.
- **`index.html`** — a tiny shell page that the React app draws itself into.
- **`package.json`** — the list of libraries the app uses (React, Vite, Atlassian components). `package-lock.json` pins their exact versions.
- **`vite.config.ts`** — settings for Vite, the tool that turns `src/` into plain files a browser can run (the `dist/` folder).
- **`recipes/`** — the recipe data: one file per category plus `_index.json`. `scripts/build-recipes.mjs` checks it and combines it into `recipes.json` (generated on every build, not stored in git).
- **`Dockerfile`** — builds the app with Node.js, then copies the finished `dist/` folder into a tiny nginx web server image.
- **`.github/workflows/docker-publish.yml`** — tells GitHub to type-check and test the app, then build and publish the images to GitHub's container registry (GHCR) every time you push to `main`. You never run this by hand.
- **`docker-compose.yml`** — what you paste into Portainer to actually run the published image.

## Working on the app on your own computer

You need [Node.js](https://nodejs.org/) 22 or newer.

```sh
npm install        # once, to download the libraries
npm run dev        # starts a live-reloading copy at http://localhost:5173
```

`npm run dev` forwards `/api/...` requests to the Python API on port 8000. To run that too: `cd api && pip install -r requirements.txt && uvicorn main:app --port 8000` (it stores data in `/data/store.json`, so that folder must exist and be writable). Without the API the recipes still browse fine; planning and ratings just won't save.

Other handy commands:

- `npm run typecheck` — checks the TypeScript code for mistakes.
- `npm run build` — produces the finished site in `dist/` (what the Docker image serves).
- Browser tests: `cd tests/e2e && npm install && npx playwright install chromium && npx playwright test` (builds the app first automatically).

## Port details

- **Inside the container**, nginx always listens on port **80** — this comes from the base `nginx:alpine` image and isn't something you configure.
- **On the host**, the container is published on port **9090** (set in `docker-compose.yml` as `published: 9090`, with `target: 80` for the container side).
- To use a different host port, change `published`, e.g. `published: 8100` to serve it on 8100 instead. `target: 80` should stay as-is, since that's what nginx is actually listening on inside the container.
- Once running, the page is reachable at `http://<host-address>:9090` — e.g. `http://docker.dom.local:9090` — or via whatever hostname you set up in Nginx Proxy Manager if you're putting it behind a subdomain.

## One-time setup

**1. The GitHub repo**

Already created: [`djnw8fs748-eng/whattoeat`](https://github.com/djnw8fs748-eng/whattoeat).

**2. Watch it build**

Go to the **Actions** tab on the repo. You'll see "Build and publish Docker image" running. Once it's green, your image is live at:

```
ghcr.io/djnw8fs748-eng/whattoeat:latest
```

**3. If the repo is private**

By default, a package built from a private repo is also private, which means Portainer would need to authenticate to pull it. Easiest fix: go to your GitHub profile → **Packages** → click the `whattoeat` package → **Package settings** → change visibility to **Public**. The image itself contains nothing sensitive (just the built web page), so this is generally fine even if the repo stays private.

## Building the image locally

`docker build .` works on its own: the build copies whatever favicon files exist and skips the rest. CI generates the favicon PNGs and `favicon.ico` from `favicon.svg` first; to include them in a local build too, run this before `docker build`:

```
pip install cairosvg pillow
python3 -c "import cairosvg; from PIL import Image; [cairosvg.svg2png(url='favicon.svg', write_to=n, output_width=w, output_height=w) for w, n in [(180, 'apple-touch-icon.png'), (32, 'favicon-32.png'), (16, 'favicon-16.png')]]; Image.open('favicon-16.png').save('favicon.ico', sizes=[(16, 16), (32, 32)])"
```

## Deploying it

In Portainer: **Stacks → Add stack**, paste in `docker-compose.yml` from this repo, and deploy — the image name is already set to `ghcr.io/djnw8fs748-eng/whattoeat:latest`, no username swap needed.

Then visit `http://docker.dom.local:9090` (or wherever you pointed it) to see the page. Add an Nginx Proxy Manager proxy host if you want it on a subdomain like `whattoeat.domlittler.com` instead — point it at the same host and the 9090 port.

**The app has no login**, so anyone who can reach that address can change or delete your plans. If the subdomain is reachable from the internet, add an **Access List** with a username and password to the proxy host in Nginx Proxy Manager.

## Updating the recipes later

The recipes live in the `recipes/` directory: one JSON file per category (`recipes/pasta.json`, `recipes/curry.json`, etc.) plus `recipes/_index.json`, a flat list of `{title, category, time, file}` entries — one per recipe, in the order they were added (the newest ones get the "New" badge).

`recipes.json` is **generated, not stored in git**: `scripts/build-recipes.mjs` combines the category files into it automatically before every build (`npm run build`, `npm run dev`, the Docker build and CI). It also checks the data first — valid JSON, no duplicate titles, `_index.json` and the category files listing exactly the same recipes, structured ingredients, `servings` present, no mushrooms — and stops the build with a list of problems if anything is wrong, so bad data never reaches the live site. Run `npm run recipes` to check your changes locally.

1. Edit the appropriate `recipes/<category>.json` file (or add a new one for a new category). Each entry follows this shape:

   ```json
   {
     "title": "Recipe Name",
     "category": "Pasta",
     "time": 20,
     "teaser": "One sentence describing the dish.",
     "ingredients": [
       { "qty": 200, "unit": "g", "item": "pasta" },
       { "qty": null, "unit": null, "item": "salt to taste" }
     ],
     "steps": ["First step.", "Second step.", "..."],
     "servings": 2
   }
   ```

   Ingredients must be `{qty, unit, item}` objects, not plain strings — a plain string breaks the shopping list (`src/lib/shopping.ts`). `qty` and `unit` can be `null` for ingredients with no sensible quantity (e.g. "salt to taste"), but `item` is required. `servings` is required and must be an integer — it's the base serving count the ingredient quantities above are written for; the app scales quantities up/down from it, and a missing `servings` produces `NaN` in that scaling.

2. Append one entry per new recipe to the **end** of `recipes/_index.json`, pointing at the `file` you added it to. Never reorder existing entries — the order drives the "New" badge.
3. `git add recipes/... && git commit -m "Update recipes" && git push` (or edit directly on GitHub).
4. GitHub Actions checks the data, builds `recipes.json`, runs the tests and republishes the image automatically (a few minutes). If the recipe check fails, the run goes red and its log lists exactly what to fix; the live site keeps running the previous version.
5. In Portainer, go to the `recipes` stack and hit **Update the stack** (or **Pull and redeploy**) to grab the new image and restart the container with it.

That last step is the only manual part — Portainer won't automatically notice a new image unless you tell it to check, though tools like Watchtower can automate that too if you'd rather not do it by hand.

This split is also what makes a scheduled/automated update job practical: an agent just needs to read/write the relevant `recipes/<category>.json` file and keep `recipes/_index.json` in sync, then push — it never has to touch the app's code in `src/`, and never has to produce `recipes.json` (the build does that).

## Planning features

- **7-day (Mon–Sun) planning.** The Plan tab lets you assign a recipe to any day of the week, not just weekdays — plans are stored per calendar week (keyed by the Monday date) via a small FastAPI backend (`api/main.py`) backed by `/data/store.json`. A **This week / Next week** switch on the Plan tab and in the day picker lets you plan (and shop for) the week ahead; next week's plan becomes this week's on Monday by itself.
- **Servings scaler.** Each planned day carries its own `servings` count; the recipe panel and the shopping list scale ingredient quantities up or down from the recipe's base `servings` to match.
- **Named templates and week history.** You can save the current week's plan as a reusable named template and reload it later (**Save as template** / **Load template**), and you can browse past weeks and copy any of them into this week or next week (**History**). Both live in the same `store.json`, alongside the current/past weekly plans.
