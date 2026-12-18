# SQL Buddy

SQL Buddy is a Chinese-language SQL practice site. Click word blocks to assemble queries, then submit to see clause-by-clause feedback and the results of your SQL on sample data. Great for people starting to learn SQL or reviewing how queries are written.

[Local development](#local-development) · [Deployment and backups](docs/self-hosting.md)

## What a problem looks like

![SQL Buddy exercise flow: read the prompt, click blocks to assemble SQL, and check the answer. Move on when correct, or review detailed feedback, edit, and retry when wrong.](docs/images/sql-buddy-exercise-flow.png)

Take "Find high-salary employees" as an example. Click `SELECT`, `FROM`, `WHERE` and the matching blocks in the token bank to assemble the query. Click "Check answer" to see the sample results. If something is wrong, adjust the marked clause based on the hints and submit again.

![The "Find high-salary employees" exercise page showing the prompt, token bank, assembled SQL, and sample query results](docs/images/sql-buddy-exercise.png)

- **Follow a learning path.** 11 chapters, 54 regular problems, and 11 chapter challenges, from filtering and grouping to joins, subqueries, date reports, and window functions.
- **Practice weak topics.** Free practice filters problems by topic and difficulty. Some problems include reference answers or step-by-step walkthroughs.
- **Redo missed problems.** The mistake notebook recommends due problems. Daily tasks, XP, and streaks are saved with your account.

## Local development

**Node.js 24.x (24.15.0 or later)** is recommended. See [package.json](package.json) for other supported versions.

```sh
git clone https://github.com/heolise/sql-buddy.git
cd sql-buddy
npm ci
npm run dev
```

Keep the dev server running, open another terminal in the same `sql-buddy` directory, and create an admin account:

```sh
npm run admin:create
```

Follow the prompts to set a username and password. Open [http://127.0.0.1:5173](http://127.0.0.1:5173) and sign in with that account to start practicing. Other users can request registration from the login page; once an admin approves them in the review dashboard, they can start practicing.

The SQLite database is created automatically on first run and saved at `data/sql-buddy.sqlite` by default. The frontend uses React and Vite; accounts and progress are managed by Node.js and SQLite. Sample SQL in exercises runs in SQLite inside the browser.

## Development and deployment

```sh
npm test       # frontend and server tests
npm run build  # typecheck and production build
```

See [Deployment and operations](docs/self-hosting.md) for production startup, environment variables, SQLite backups, and browser tests. See [AGENTS.md](AGENTS.md) for directory structure and collaboration rules.

This project is licensed under the [MIT License](https://github.com/heolise/sql-buddy/blob/main/LICENSE).
